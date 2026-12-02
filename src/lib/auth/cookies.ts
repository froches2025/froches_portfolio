import { env } from "@/lib/env";
import { ACTIVITY_COOKIE, ACTIVITY_MAX_AGE_SECONDS } from "./activity";

export { ACTIVITY_COOKIE };

// Secure follows the site URL rather than each request: production is
// https://froches.tech, while local and CI e2e runs serve http://localhost,
// where WebKit drops Secure cookies.
export function isSecureSite(siteUrl: string = env.NEXT_PUBLIC_SITE_URL) {
  return new URL(siteUrl).protocol === "https:";
}

// Supabase session and PKCE verifier cookies. @supabase/ssr defaults to
// httpOnly: false so a browser client can read them; nothing in the admin
// reads the session in the browser, so scripts never see the tokens.
export function authCookieOptions(secure: boolean = isSecureSite()) {
  return {
    path: "/",
    sameSite: "lax" as const,
    httpOnly: true,
    secure,
  };
}

// The last-activity cookie (FR-5.3). Scoped to /admin so public requests
// never carry it; it also expires on its own after 7 days.
export function activityCookieOptions(secure: boolean = isSecureSite()) {
  return {
    path: "/admin",
    sameSite: "lax" as const,
    httpOnly: true,
    secure,
    maxAge: ACTIVITY_MAX_AGE_SECONDS,
  };
}

export function isSupabaseAuthCookie(name: string) {
  return name.startsWith("sb-");
}
