import { NextResponse, type NextRequest } from "next/server";
import publishedSlugs from "@/generated/project-slugs.json";
import { adminProxy } from "@/lib/auth/proxy-session";
import { serverEnv } from "@/lib/server-env";

const KNOWN = new Set<string>(publishedSlugs);

// A path no route matches, so Next.js serves the prerendered 404 page.
const NOT_FOUND_PATH = "/_project-not-found";

function notFound(request: NextRequest) {
  return NextResponse.rewrite(new URL(NOT_FOUND_PATH, request.url), {
    status: 404,
  });
}

// Unknown case-study slugs get the prerendered 404 here, before any rendering,
// so random URLs never reach Supabase even when the database is paused
// (NFR-4, FR-2.5). The allowlist is written at build by
// scripts/write-project-slugs.mjs; publishing a new project in slice 1b
// triggers a redeploy that refreshes it.
function projectProxy(request: NextRequest) {
  const slug = request.nextUrl.pathname.split("/")[2] ?? "";
  if (KNOWN.has(slug)) return NextResponse.next();
  return notFound(request);
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname.startsWith("/projects/")) return projectProxy(request);

  // /admin and /auth. With admin off (previews), they do not exist (FR-5.2).
  if (!serverEnv.ADMIN_ENABLED) return notFound(request);
  // /auth route handlers manage the session themselves.
  if (pathname.startsWith("/auth/")) return NextResponse.next();
  return adminProxy(request, {
    githubId: serverEnv.ADMIN_GITHUB_ID,
    sessionSecret: serverEnv.ADMIN_SESSION_SECRET,
  });
}

export const config = {
  // Case studies (and their share images), the admin and its sign-in routes.
  // Public pages never run the proxy, so they stay static (NFR-4).
  matcher: [
    "/projects/:slug",
    "/projects/:slug/:rest*",
    "/admin",
    "/admin/:path*",
    "/auth/:path*",
  ],
};
