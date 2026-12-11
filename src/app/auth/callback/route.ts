import { draftMode } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { signActivity } from "@/lib/auth/activity";
import { isAdminUser } from "@/lib/auth/admin";
import { ACTIVITY_COOKIE, activityCookieOptions } from "@/lib/auth/cookies";
import { ADMIN_HOME_PATH, DENIED_PATH, SIGN_IN_PATH } from "@/lib/auth/paths";
import { serverEnv } from "@/lib/server-env";
import { createRequestSupabase } from "@/lib/supabase/request";

// FR-5.1. GitHub returns here through Supabase. Favour's account gets a
// session and a fresh last-activity cookie; any other account is signed out
// at once and shown the denied page. There is no "next" parameter, so this
// route cannot be used to redirect anywhere else.
export async function GET(request: NextRequest) {
  const to = (path: string) =>
    NextResponse.redirect(new URL(path, request.url), 303);
  const params = request.nextUrl.searchParams;

  // With new sign-ups turned off in Supabase, other GitHub accounts are
  // refused before a user is created.
  if (params.get("error_code") === "signup_disabled") return to(DENIED_PATH);

  const code = params.get("code");
  if (!code) return to(SIGN_IN_PATH);

  const { supabase, clearSession, applyTo } = createRequestSupabase(request);
  // The flow ID picks this sign-in's PKCE verifier when several are pending
  // (for example two tabs).
  const flowId = params.get("sb_flow_id");
  const { error } = await supabase.auth.exchangeCodeForSession(
    code,
    flowId ? { flowId } : undefined,
  );
  if (error) return applyTo(to(SIGN_IN_PATH));

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!isAdminUser(user, serverEnv.ADMIN_GITHUB_ID)) {
    await supabase.auth.signOut({ scope: "local" });
    clearSession();
    return applyTo(to(DENIED_PATH));
  }

  // Draft mode keeps Vercel from caching signed-in admin pages (see
  // src/lib/auth/draft-mode.ts). Next adds its cookie to this response.
  (await draftMode()).enable();
  const response = applyTo(to(ADMIN_HOME_PATH));
  if (serverEnv.ADMIN_SESSION_SECRET) {
    response.cookies.set(
      ACTIVITY_COOKIE,
      signActivity(Date.now(), serverEnv.ADMIN_SESSION_SECRET),
      activityCookieOptions(),
    );
  }
  return response;
}
