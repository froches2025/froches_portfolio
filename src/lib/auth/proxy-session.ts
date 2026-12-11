import { NextResponse, type NextRequest } from "next/server";
import { createRequestSupabase } from "@/lib/supabase/request";
import { isActivityFresh, readActivity, signActivity } from "./activity";
import { isAdminUser } from "./admin";
import { decideAdminRequest } from "./admin-gate";
import { ACTIVITY_COOKIE, activityCookieOptions } from "./cookies";
import { BYPASS_COOKIE, clearBypassCookie } from "./draft-mode";

export type AdminConfig = {
  githubId: string | undefined;
  sessionSecret: string | undefined;
};

// Runs for /admin requests only (src/proxy.ts matcher). Refreshes the
// Supabase session, signs out anyone who is not Favour, enforces the 7-day
// inactivity limit and refreshes the last-activity cookie (FR-5.1, FR-5.3).
// Pages and server actions repeat the check through requireAdmin().
export async function adminProxy(
  request: NextRequest,
  config: AdminConfig,
  now: number = Date.now(),
): Promise<NextResponse> {
  const { supabase, clearSession, applyTo } = createRequestSupabase(request);
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const activity = readActivity(
    request.cookies.get(ACTIVITY_COOKIE)?.value,
    config.sessionSecret,
  );
  const decision = decideAdminRequest({
    path: request.nextUrl.pathname,
    hasUser: Boolean(user),
    isAdmin: isAdminUser(user, config.githubId),
    activityFresh: activity !== null && isActivityFresh(activity, now),
  });

  let activityValue: string | null = null;
  if (decision.signOut) {
    await supabase.auth.signOut({ scope: "local" });
    clearSession();
    request.cookies.delete(ACTIVITY_COOKIE);
  } else if (decision.touch && config.sessionSecret) {
    activityValue = signActivity(now, config.sessionSecret);
    request.cookies.set(ACTIVITY_COOKIE, activityValue);
  }

  const response = decision.redirectTo
    ? NextResponse.redirect(new URL(decision.redirectTo, request.url), 307)
    : NextResponse.next({ request });
  applyTo(response);

  if (decision.signOut) {
    response.cookies.set(ACTIVITY_COOKIE, "", {
      ...activityCookieOptions(),
      maxAge: 0,
    });
    // Ends the admin's cache bypass with the session (expiry, another account).
    if (request.cookies.has(BYPASS_COOKIE)) clearBypassCookie(response);
  } else if (activityValue) {
    response.cookies.set(
      ACTIVITY_COOKIE,
      activityValue,
      activityCookieOptions(),
    );
  }
  return response;
}
