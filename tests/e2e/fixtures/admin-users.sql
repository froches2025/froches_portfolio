-- e2e test accounts for the admin sign-in tests (FR-5.1). Local and CI only:
-- tests/e2e/global-setup.ts applies this to the local database before each
-- run, and refuses any other host. It is not a migration or part of
-- seed.sql, so `supabase db push --include-seed` never sends it to production.
--
-- GitHub sign-in cannot run in CI, so each account has a password, and the
-- admin also carries the GitHub identity whose provider_id matches
-- ADMIN_GITHUB_ID and private.settings (239020475).

begin;

-- Projects an earlier, interrupted run of admin-content.spec.ts left behind
-- (their slugs start with "e2e-"); image rows go with them.
delete from public.projects where slug like 'e2e-%';
-- An image the public-gallery check adds to a seeded project, if that run
-- was interrupted before it removed it again.
delete from public.project_images where alt like 'Public gallery check %';

delete from auth.users where email like '%@e2e.test';
-- A real local GitHub sign-in (README, "Admin sign-in locally") holds the same
-- identity, and Supabase allows each GitHub ID once. Remove that local user
-- too; the next local sign-in recreates it.
delete from auth.users
where id in (
  select user_id from auth.identities
  where provider = 'github' and provider_id in ('239020475', '100000001')
);

create temporary table e2e_accounts (
  id uuid,
  email text,
  github_id text
) on commit drop;

insert into e2e_accounts values
  ('00000000-0000-4000-8000-0000000000e1', 'admin@e2e.test', '239020475'),
  ('00000000-0000-4000-8000-0000000000e2', 'other-github@e2e.test', '100000001'),
  ('00000000-0000-4000-8000-0000000000e3', 'email-only@e2e.test', null);

-- GoTrue reads the token columns as strings, so they must be '' rather than null.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  email_change_token_current, phone_change, phone_change_token, reauthentication_token
)
select
  '00000000-0000-0000-0000-000000000000', a.id, 'authenticated', 'authenticated',
  a.email, extensions.crypt('e2e-local-password', extensions.gen_salt('bf')), now(),
  jsonb_build_object(
    'provider', 'email',
    'providers', case when a.github_id is null then '["email"]'::jsonb else '["email", "github"]'::jsonb end
  ),
  '{}'::jsonb, now(), now(),
  '', '', '', '', '', '', '', ''
from e2e_accounts as a;

insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select a.id::text, a.id,
  jsonb_build_object('sub', a.id::text, 'email', a.email, 'email_verified', true),
  'email', now(), now(), now()
from e2e_accounts as a;

insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select a.github_id, a.id,
  jsonb_build_object('sub', a.github_id, 'provider_id', a.github_id),
  'github', now(), now(), now()
from e2e_accounts as a
where a.github_id is not null;

commit;
