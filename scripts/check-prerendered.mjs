#!/usr/bin/env node
// Post-build check (NFR-4, FR-10): the public routes that must never render
// at request time are in the build's prerender manifest. That covers every
// published case study and its share image, from the same slug allowlist the
// proxy uses. A route missing here would render, and query Supabase, on its
// first visit instead. Run after `next build`.

import { readFileSync } from "node:fs";

const manifest = JSON.parse(
  readFileSync(".next/prerender-manifest.json", "utf8"),
);
const slugs = JSON.parse(
  readFileSync("src/generated/project-slugs.json", "utf8"),
);

const expected = [
  "/",
  "/projects",
  "/about",
  "/privacy",
  "/resume",
  "/opengraph-image",
  "/sitemap.xml",
  "/robots.txt",
  ...slugs.flatMap((slug) => [
    `/projects/${slug}`,
    `/projects/${slug}/share.png`,
  ]),
];

const prerendered = new Set(Object.keys(manifest.routes));
const missing = expected.filter((route) => !prerendered.has(route));

// FR-5.2: the admin and its sign-in routes must never have a static shell,
// or a CDN can cache it (Vercel did, with "public, max-age=0"). Cache
// Components still lists them, but with an empty response that is rendered
// per request; anything else fails. Dynamic routes (/admin/projects/[id])
// are checked too, since their fallback shell could be cached the same way.
const adminShells = [
  ...Object.entries(manifest.routes),
  ...Object.entries(manifest.dynamicRoutes ?? {}),
]
  .filter(([route]) => /^\/(admin|auth)(\/|$)/.test(route))
  .filter(([, entry]) => entry.response !== "empty" || entry.htmlSize > 0)
  .map(
    ([route, entry]) => `${route} (${entry.response}, ${entry.htmlSize} bytes)`,
  );
if (adminShells.length > 0) {
  console.error(
    `check-prerendered: admin routes must not have a prerendered shell:\n  ${adminShells.join("\n  ")}`,
  );
  process.exit(1);
}

if (missing.length > 0) {
  console.error(
    `check-prerendered: not prerendered at build:\n  ${missing.join("\n  ")}`,
  );
  process.exit(1);
}
console.log(
  `check-prerendered: no admin shell; all ${expected.length} routes prerendered (${slugs.length} case studies with share images).`,
);
