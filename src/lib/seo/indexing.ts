// Only production is indexed. Vercel sets VERCEL_ENV at build for every
// deployment, and next.config's headers() is read at build, so each preview
// carries its own rule. Local and CI builds have no VERCEL_ENV and stay
// indexable, because Lighthouse's SEO audit fails on noindex.
export type VercelEnv = "production" | "preview" | "development";

export function isIndexable(vercelEnv: VercelEnv | undefined): boolean {
  return vercelEnv !== "preview" && vercelEnv !== "development";
}

export function robotsHeaders(vercelEnv: VercelEnv | undefined) {
  if (isIndexable(vercelEnv)) return [];
  return [
    {
      source: "/:path*",
      headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
    },
  ];
}

// FR-5.2. The admin and its sign-in routes are never indexed and never
// cached, on every deployment. Vercel served the admin's prerendered shell
// with "public, max-age=0, must-revalidate", so the header is stated here
// rather than left to how each route happens to render.
export const ADMIN_PATHS = ["/admin", "/admin/:path*", "/auth/:path*"] as const;
export const NO_STORE =
  "private, no-cache, no-store, max-age=0, must-revalidate";

export function adminHeaders() {
  return ADMIN_PATHS.map((source) => ({
    source,
    headers: [
      { key: "Cache-Control", value: NO_STORE },
      { key: "X-Robots-Tag", value: "noindex, nofollow" },
    ],
  }));
}
