-- Saving an image list again must never delete files still in use (bug found
-- in production on 5 Dec 2026: a second save without ids deleted every file).
begin;
select plan(11);

insert into public.projects (slug, title, tagline, one_liner, year, status)
values ('test-images', 'Images', 'Tagline.', 'One-liner.', 2026, 'live');
create temporary table ids as select id from public.projects where slug = 'test-images';
grant select on ids to authenticated;

insert into storage.objects (bucket_id, name)
select 'project-images', (select id from ids)::text || '/' || f
from unnest(array['a.png', 'b.png', 'c.png']) as f;

select tests.authenticate_as(tests.create_user('239020475'));

create temporary table list (images jsonb);
grant all on list to authenticated;
insert into list values (jsonb_build_array(
  jsonb_build_object('storage_path', (select id from ids)::text || '/a.png', 'alt', 'A', 'width', 1, 'height', 1),
  jsonb_build_object('storage_path', (select id from ids)::text || '/b.png', 'alt', 'B', 'width', 1, 'height', 1)
));

select is(public.save_project_images((select id from ids), (select images from list)), '{}'::text[],
  'a first save of two new images frees nothing');
create temporary table first_ids as
  select id, storage_path from public.project_images where project_id = (select id from ids);
grant select on first_ids to authenticated;

-- The bug: the same list again, still without ids.
select is(public.save_project_images((select id from ids), (select images from list)), '{}'::text[],
  'saving the same list again without ids frees nothing');
select is((select count(*)::integer from public.project_images where project_id = (select id from ids)), 2,
  'there are still exactly two rows');
select set_eq($$select id from public.project_images where project_id = (select id from ids)$$,
  $$select id from first_ids$$, 'the rows are the same ones, updated in place');

-- Again with ids, in a new order and with a new alt text.
select is(public.save_project_images((select id from ids), jsonb_build_array(
  jsonb_build_object('id', (select id from first_ids where storage_path like '%/b.png'),
    'storage_path', (select id from ids)::text || '/b.png', 'alt', 'B again', 'width', 1, 'height', 1),
  jsonb_build_object('id', (select id from first_ids where storage_path like '%/a.png'),
    'storage_path', (select id from ids)::text || '/a.png', 'alt', 'A', 'width', 1, 'height', 1)
)), '{}'::text[], 'reordering with ids frees nothing');
select results_eq(
  $$select alt from public.project_images where project_id = (select id from ids) order by sort_order$$,
  $$values ('B again'::text), ('A'::text)$$, 'the new order and alt text are saved');

-- Mixed: one sent with its id, one without, one new.
select is(public.save_project_images((select id from ids), jsonb_build_array(
  jsonb_build_object('id', (select id from first_ids where storage_path like '%/a.png'),
    'storage_path', (select id from ids)::text || '/a.png', 'alt', 'A', 'width', 1, 'height', 1),
  jsonb_build_object('storage_path', (select id from ids)::text || '/b.png', 'alt', 'B', 'width', 1, 'height', 1),
  jsonb_build_object('storage_path', (select id from ids)::text || '/c.png', 'alt', 'C', 'width', 1, 'height', 1)
)), '{}'::text[], 'adding a third image while resending the others frees nothing');

-- Replacing and deleting still free exactly the right files. They come back
-- in hash order, so they are sorted before comparing.
select is((select array_agg(path order by path) from unnest(public.save_project_images((select id from ids), jsonb_build_array(
  jsonb_build_object('id', (select id from first_ids where storage_path like '%/a.png'),
    'storage_path', (select id from ids)::text || '/c.png', 'alt', 'A now C', 'width', 1, 'height', 1)
))) as path), array[(select id from ids)::text || '/a.png', (select id from ids)::text || '/b.png'],
  'replacing a with c (already listed) and dropping b frees a and b, never c');
select is((select array_agg(storage_path) from public.project_images where project_id = (select id from ids)),
  array[(select id from ids)::text || '/c.png'], 'one row remains, pointing at c');

-- The same path twice in one list is one image, and is never freed.
select is(public.save_project_images((select id from ids), jsonb_build_array(
  jsonb_build_object('storage_path', (select id from ids)::text || '/c.png', 'alt', 'C', 'width', 1, 'height', 1)
)), '{}'::text[], 'resending the last image without its id frees nothing');
select is((select count(*)::integer from public.project_images where project_id = (select id from ids)), 1,
  'and still one row');

select * from finish();
rollback;
