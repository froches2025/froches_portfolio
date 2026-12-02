import type { User } from "@supabase/supabase-js";

// FR-5.1. The same rule as public.is_admin(): a GitHub identity whose
// provider ID (GoTrue's identity `id`, auth.identities.provider_id) equals
// Favour's numeric GitHub user ID. Usernames and emails can change hands, and
// user_metadata is editable by the user, so none of them is ever consulted.
export function isAdminUser(
  user: Pick<User, "identities"> | null | undefined,
  adminGithubId: string | undefined,
): boolean {
  if (!user || !adminGithubId) return false;
  return (user.identities ?? []).some(
    (identity) =>
      identity.provider === "github" && identity.id === adminGithubId,
  );
}
