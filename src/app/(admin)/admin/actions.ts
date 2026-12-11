"use server";

import { cookies, draftMode } from "next/headers";
import { redirect } from "next/navigation";
import {
  ACTIVITY_COOKIE,
  activityCookieOptions,
  authCookieOptions,
  isSupabaseAuthCookie,
} from "@/lib/auth/cookies";
import { SIGN_IN_PATH } from "@/lib/auth/paths";
import { requireAdmin } from "@/lib/auth/require-admin";
import { createServerSupabase } from "@/lib/supabase/server";

// FR-5.3. Signs out this device only, so signing out on the phone leaves the
// laptop signed in.
export async function signOut() {
  await requireAdmin();
  const supabase = await createServerSupabase();
  await supabase.auth.signOut({ scope: "local" });

  // signOut() keeps the cookies when the Auth server call fails; clear them anyway.
  const cookieStore = await cookies();
  for (const { name } of cookieStore.getAll()) {
    if (isSupabaseAuthCookie(name)) {
      cookieStore.set(name, "", { ...authCookieOptions(), maxAge: 0 });
    }
  }
  cookieStore.set(ACTIVITY_COOKIE, "", {
    ...activityCookieOptions(),
    maxAge: 0,
  });
  // Ends the cache bypass with the session (src/lib/auth/draft-mode.ts).
  (await draftMode()).disable();
  redirect(SIGN_IN_PATH);
}

// Called by DraftModeKeeper when a signed-in admin's bypass cookie is missing
// or out of date: after a browser restart, or after any deploy, since each
// build has a new bypass token.
export async function enableDraftMode() {
  await requireAdmin();
  (await draftMode()).enable();
}
