import { createServerClient } from "@supabase/ssr";
import type { NextRequest, NextResponse } from "next/server";
import { authCookieOptions, isSupabaseAuthCookie } from "@/lib/auth/cookies";
import { env } from "@/lib/env";

type CookieOptions = Parameters<NextResponse["cookies"]["set"]>[2];

// Session-aware client for the proxy and the /auth route handlers. Cookie
// writes are collected and applied to whichever response is finally returned
// (render, redirect or rewrite), so a session refresh is never lost when the
// response changes. Writes are mirrored onto the request so the page rendered
// after the proxy sees the same session.
export function createRequestSupabase(request: NextRequest) {
  const pending = new Map<string, { value: string; options: CookieOptions }>();
  const headers = new Map<string, string>();

  const supabase = createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookieOptions: authCookieOptions(),
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, cacheHeaders) {
          for (const { name, value, options } of cookiesToSet) {
            request.cookies.set(name, value);
            pending.set(name, { value, options });
          }
          for (const [key, value] of Object.entries(cacheHeaders ?? {})) {
            headers.set(key, value);
          }
        },
      },
    },
  );

  // Expires every Supabase cookie the browser sent. signOut() leaves the
  // cookies in place when the Auth server call fails, and a non-admin must
  // never keep a session.
  function clearSession() {
    for (const { name } of request.cookies.getAll()) {
      if (!isSupabaseAuthCookie(name)) continue;
      request.cookies.delete(name);
      pending.set(name, {
        value: "",
        options: { ...authCookieOptions(), maxAge: 0 },
      });
    }
  }

  function applyTo<T extends NextResponse>(response: T): T {
    for (const [name, { value, options }] of pending) {
      response.cookies.set(name, value, options);
    }
    for (const [key, value] of headers) response.headers.set(key, value);
    return response;
  }

  return { supabase, clearSession, applyTo };
}
