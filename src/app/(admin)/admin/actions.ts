"use server";

import { cookies } from "next/headers";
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
  redirect(SIGN_IN_PATH);
}
