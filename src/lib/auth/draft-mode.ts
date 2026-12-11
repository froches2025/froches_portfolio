import type { NextResponse } from "next/server";

// Why the admin runs in Next's draft mode (found 10 Dec 2026): Cache
// Components lists every admin route as partially prerendered, and Vercel
// stored whole signed-in responses for them despite our no-store header
// (x-vercel-cache: HIT, age 491). A request whose __prerender_bypass cookie
// matches the build's bypass token skips Vercel's cache and every
// 'use cache' entry. The token changes with every build, and the cookie
// ends when the browser closes, so DraftModeKeeper turns it back on.
export const BYPASS_COOKIE = "__prerender_bypass";

// Deleting needs only the name and path. Secure and SameSite follow what Next
// sets in draft-mode-provider.js, so the browser accepts the overwrite.
export function clearBypassCookie(response: NextResponse) {
  const secure = process.env.NODE_ENV !== "development";
  response.cookies.set(BYPASS_COOKIE, "", {
    path: "/",
    httpOnly: true,
    secure,
    sameSite: secure ? "none" : "lax",
    maxAge: 0,
  });
}
