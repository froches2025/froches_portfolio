import "server-only";
import type { User } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { serverEnv } from "@/lib/server-env";
import { createServerSupabase } from "@/lib/supabase/server";
import { isActivityFresh, readActivity } from "./activity";
import { isAdminUser } from "./admin";
import { ACTIVITY_COOKIE } from "./cookies";
import { DENIED_PATH, SIGN_IN_PATH } from "./paths";

// FR-5.2: every admin page and every server action calls this first. The
// proxy runs the same checks, but a matcher change can silently drop proxy
// coverage, so the server never relies on it. The database repeats the admin
// rule through public.is_admin().
export async function requireAdmin(): Promise<User> {
  if (!serverEnv.ADMIN_ENABLED) notFound();

  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(SIGN_IN_PATH);
  // Server Components cannot clear cookies; the proxy signs this account out
  // when the denied page loads.
  if (!isAdminUser(user, serverEnv.ADMIN_GITHUB_ID)) redirect(DENIED_PATH);

  const cookieStore = await cookies();
  const activity = readActivity(
    cookieStore.get(ACTIVITY_COOKIE)?.value,
    serverEnv.ADMIN_SESSION_SECRET,
  );
  if (activity === null || !isActivityFresh(activity, Date.now())) {
    redirect(SIGN_IN_PATH);
  }
  return user;
}
