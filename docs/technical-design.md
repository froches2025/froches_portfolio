# Froches Portfolio v2: Technical design

Nov 12, 2026 · @Favour Michael

How slice 1a (public v2, 15 Nov) and 1b (admin) are built, implementing the approved PRD. Slice 2 parts are sketched where they shape the schema.

## 1. Repository layout and conventions

One Next.js repo (froches2025/froches\_portfolio), rebuilt from scratch on a long-lived v2 branch, with every dependency pinned to an exact version. Starting point: main at b79f85b, the merged hotfix.

### Layout

```
.github/workflows/      ci.yml (every PR), keepalive.yml (schedule)
docs/                   prd.md, technical-design.md, adr/, design/ (screens), design/source/
supabase/               config.toml, migrations/, seed.sql, tests/ (RLS and policy tests)
src/app/(public)/       home, projects, projects/[slug], about, privacy, guestbook (slice 2); its layout adds the public shell
src/app/(admin)/admin/  sign-in, denied, home, projects, content, resume, inbox (slice 2); its own layout, no public shell
src/app/auth/           sign-in (POST) and callback route handlers (slice 1b)
src/app/api/            resume redirect, distance, keep-alive, revalidate hooks
src/lib/auth/           admin rule, activity cookie, proxy gate, requireAdmin() (slice 1b)
src/components/ui/      shadcn/ui primitives
src/components/motion/  motion presets that honour reduce-motion and low-power mode
src/components/public/  site sections (hero, project card, slideshow, timeline)
src/components/admin/   forms, image manager, reorder list
src/lib/supabase/       server.ts, browser.ts, service.ts (server-only)
src/lib/content/        typed queries for public data, cache tags
src/lib/validation/     zod schemas shared by forms and server actions
src/lib/env.ts          validated environment variables
tests/unit/  tests/e2e/ Vitest and Playwright
```

### Branches and commits

- main = production, protected: merge only by squash PR with green CI.
- v2 = integration branch until the 1a launch, protected the same way. Step branches start from v2 until launch, from main after.
- Branch names: feat/, fix/, chore/, docs/, test/ plus a short slug, for example feat/case-study-slideshow.
- Conventional Commits with FR numbers, for example `feat(projects): add case study slideshow (FR-2.4)`. Checked by commitlint in a git hook and in CI.
- One step = one branch = one PR. Docs change in the same PR as the code.

### Code standards

- TypeScript strict mode, no `any` without a comment saying why.
- ESLint flat config with eslint-config-next, Prettier with the Tailwind class sorter. `npm run lint`, `typecheck`, `test`, `test:e2e`, `build` must all pass locally before a PR.
- Server-only modules import `server-only` so secrets cannot leak into browser code.
- Exact versions in package.json (no ^ or \~), committed lockfile, `npm ci` in CI.

### Pinned versions (checked on npm, 12 Nov 2026)

| Package | Version | Note |
| --- | --- | --- |
| Node.js | 24.x LTS | Pinned in .nvmrc, package.json engines and Vercel settings. Vercel offers 26.x (default) and 24.x |
| next, eslint-config-next | 16.4.6 | v1 used 16.3.2 |
| react, react-dom | 19.3.1 |  |
| typescript | 6.0.3 | NOT 7.0.2: typescript-eslint 8.72.2 supports TypeScript below 6.1 only |
| tailwindcss, @tailwindcss/postcss | 4.3.5 |  |
| shadcn (CLI), radix-ui | 4.23.0, 1.8.1 |  |
| motion | 14.13.0 | Same library as framer-motion, under its current package name |
| @supabase/supabase-js, @supabase/ssr | 2.119.0, 0.12.7 | supabase-js needs Node 22 or later |
| supabase (CLI) | 3.1.0 | Dev dependency, for migrations and tests |
| zod | 4.6.7 | New: validation |
| embla-carousel-react | 8.6.0 | New: slideshow |
| cmdk | 1.1.1 | Command palette, as in v1 |
| @vercel/analytics | 2.0.1 | New |
| vitest, @vitejs/plugin-react, vite, jsdom | 5.1.0, 6.3.0, 8.3.8, 31.0.0 | New: unit and component tests |
| @testing-library/react, @testing-library/dom | 16.3.3, 10.4.2 | New. dom is a required peer of react (added 13 Nov) |
| @playwright/test, @axe-core/playwright | 1.65.0, 4.14.0 | New: end-to-end and accessibility tests |
| @lhci/cli | 0.16.1 | New: Lighthouse in CI |
| eslint, prettier, prettier-plugin-tailwindcss | 9.39.5, 3.10.1, 0.8.1 | NOT eslint 10: plugins bundled by eslint-config-next 16.4.6 accept ESLint 9 only (ADR 0001, 13 Nov) |
| husky, lint-staged, @commitlint/cli, @commitlint/config-conventional | 9.1.7, 17.6.0, 21.2.4, 21.2.4 | New: git hooks |
| @types/node, @types/react, @types/react-dom | 24.19.2, 19.3.0, 19.3.0 | Type definitions (added 13 Nov) |
| class-variance-authority, clsx, tailwind-merge, tw-animate-css, lucide-react | 0.7.1, 2.1.1, 3.7.0, 1.4.0, 1.72.0 | Used by shadcn/ui, as in v1 (added 13 Nov). shadcn 4.23.0's init offers a new `cn` package instead of clsx and tailwind-merge; not adopted |

Step 3 added motion 14.13.0 and cmdk 1.1.1. Step 2 added @supabase/supabase-js 2.119.0, @supabase/ssr 0.12.7, supabase (CLI) 3.1.0 and @vitest/coverage-v8 5.1.0 (approved 13 Nov). `server-only` is not installed: Next.js 16 handles that import itself. Slice 1b adds browser-image-compression 2.0.2. Slice 2 adds resend 6.38.0, @marsidev/react-turnstile 1.6.3 and @vercel/speed-insights 2.1.0. Versions are re-checked when each slice starts.

## 2. Data model

Postgres on Supabase with row-level security on every table and a default of deny. Visitors read published content only; Favour's account, checked by `is_admin()`, writes content; visitor submissions are inserted only by server code after the bot check. All times are stored in UTC and shown in Africa/Kigali time (UTC+2) in the admin panel.

### Shared rules

- Every table has RLS enabled. A test lists all tables in the public schema at run time and fails if any has RLS off or lacks a policy (no hard-coded table list).
- `is_admin()`: a SQL function that is true only when the signed-in user's GitHub identity ID equals Favour's numeric GitHub user ID, stored in a private settings table set by migration. The app checks the same ID on the server (ADMIN\_GITHUB\_ID).
- No content table references auth.users, so deleting or recreating the admin account never fails on foreign keys.
- `id uuid default gen_random_uuid()`, `created_at` and `updated_at timestamptz default now()` on every table, with a trigger keeping `updated_at` current. Not repeated below.
- Text limits are enforced twice: zod in the app and CHECK constraints in the database.

### profile (one row, slice 1a)

| Column | Type | Rules |
| --- | --- | --- |
| singleton | boolean | Primary key, always true, so only one row can exist |
| full\_name | text | Required, max 80 |
| headline | text | Required, max 120 |
| location | text | Optional, max 80 |
| pitch | text | Required, max 240: the hero pitch (added 17 Nov) |
| availability | text | Optional, max 160: the line about roles Favour is open to (added 17 Nov) |
| bio\_md | text | Required, Markdown, max 4,000 |
| email | text | Required, valid email |
| github\_url, linkedin\_url, x\_url | text | Optional, https only |
| resume\_path | text | Storage path of the current resume PDF |
| resume\_updated\_at | timestamptz | Set when the resume changes |
| headshot\_path | text | Optional storage path |

### projects (slice 1a)

| Column | Type | Rules |
| --- | --- | --- |
| slug | text | Required, unique, lowercase words joined by hyphens |
| title | text | Required, max 80 |
| one\_liner | text | Required, max 200 (raised from 160 on 15 Nov so the AidReady and LifeTrack one-liners fit unchanged). Used for page descriptions |
| tagline | text | Required, max 80: the short line on cards and under the case-study title (added 17 Nov) |
| highlight | text | Optional, max 120: the accent line on cards (added 17 Nov) |
| built\_at | text | Optional, max 80: shown as "Built at" on the case study (added 17 Nov) |
| year | smallint | Required, 2015 to 2100 |
| status | text | live, in\_development or archived |
| live\_url, repo\_url | text | Optional, https only |
| live\_label, repo\_label | text | Optional, max 40: link text such as "Visit Help Finder"; "Visit site" and "View code" when empty (added 17 Nov) |
| stack | text\[\] | Up to 12 tags, each max 30. Real technologies only (decided 17 Nov) |
| problem\_md, role\_md, approach\_md, challenges\_md, outcome\_md | text | Optional Markdown case study sections, each max 4,000. Empty ones are hidden (FR-2.3) |
| is\_published | boolean | Default false |
| published\_at | timestamptz | Set on first publish |
| is\_featured | boolean | Default false |
| sort\_order | integer | Required, unique: the manual order |
| featured\_order | integer | Required when featured, empty otherwise; unique among featured; at most 4 featured projects, enforced by a trigger |

### project\_images (slice 1a)

| Column | Type | Rules |
| --- | --- | --- |
| project\_id | uuid | References projects, deleted with its project |
| storage\_path | text | Required, unique |
| alt | text | Required, 1 to 200 |
| caption | text | Optional, max 200 |
| width, height | integer | Required, for layout without shift |
| sort\_order | integer | Unique per project; the first image is the cover |

Deleting a project: the server action removes the image files from storage first, then the row. Rows cascade.

### experience, education, roles, skills (slice 1a)

| Table | Columns | Rules |
| --- | --- | --- |
| experience | role, organisation, org\_url, location, engagement (for example Contract), start\_month date, end\_month date, bullets text\[\], certificate\_path, sort\_order | end\_month empty means present; up to 8 bullets, each max 300 |
| education | programme, institution, location, period\_label, detail, certificate\_path, sort\_order | period\_label is free text because the resume uses "Completed" and "2029 (expected)" |
| roles | title, organisation, start\_month date, end\_month date, detail, sort\_order | Leadership and community roles |
| skills | group\_name, items text\[\], sort\_order | For example Languages: Python, TypeScript |

### about\_facts (slice 1a, added 15 Nov)

The fact cards on About (FR-3.3). The distance card is not a row: its content is worked out per visitor in code.

| Column | Type | Rules |
| --- | --- | --- |
| title | text | Required, max 80 |
| body\_md | text | Required, Markdown, max 600 |
| link\_url | text | Optional. https, or a path on this site starting with one `/`. `//host` and `/\host` are refused because browsers open them as another site |
| link\_label | text | Max 40; required exactly when link\_url is set |
| doodle | text | Optional: trophy, bolt, checklist, yarn, pepper, pot or mic (the phone card illustrations) |
| size | text | normal, wide or tall, default normal (desktop card size) |
| sort\_order | integer | Required, unique |

### Implementation notes (step 2)

- `private.settings` holds `admin_github_id` (239020475, from `gh api users/froches2025 --jq .id`). The `private` schema is not exposed through the Data API, and the table has RLS on with no policies.
- `is_admin()` reads `auth.identities` (provider `github`, matching provider\_id), never `user_metadata`, which users can edit themselves.
- Every `sort_order` uniqueness (and `featured_order` among featured rows) is a deferrable constraint, so a reorder can swap positions in one transaction.
- Every update policy checks `is_admin()` in both `using` and `with check`.

### Admin project operations (step 8, migration `20261203000001_admin_projects.sql`)

- Rule `projects_featured_needs_published`: a draft can never be featured. Unpublishing a featured project takes it off home first.
- Trigger `projects_sort_order_default`: a new project without a position goes last.
- Functions for everything that must be atomic. Each is `security invoker`, so RLS and `is_admin()` still apply. Each also refuses non-admins itself ("Admin only"), and only signed-in users may call it (execute revoked from `anon`). All are called through the signed-in admin's own client, never a service key:

| Function | Does |
| --- | --- |
| `move_project(id, up)` | Swaps `sort_order` with the neighbour; nothing at either end |
| `move_featured_project(id, up)` | The same for `featured_order`, among featured projects |
| `set_project_featured(id, featured)` | On: last place on home, drafts refused, a 5th refused. Off: closes the gap so the order stays 1..n |
| `delete_project(id)` | Closes the featured gap, deletes the row (images cascade), returns the image file paths |
| `save_project_images(project_id, images jsonb)` | Saves the whole image list in one transaction: deletes missing rows, updates listed ones (a new path means a replaced file), inserts new ones, rewrites `sort_order` 1..n. A new path must be under `<project id>/` and exist in the bucket. Returns the paths no longer used. Since 8 Dec 2026 (migration `20261208000001_fix_project_images.sql`): an item sent without its id but with an existing image's path updates that row, and a path the saved list still uses is never returned as unused |

pgTAP: `supabase/tests/08_admin_projects.test.sql` (each function as admin, non-admin and visitor; moves, featuring, gaps, image saves, refused paths, the new rule).

### Slice 2 tables (created later, listed so slice 1 leaves room)

| Table | Columns | Rules |
| --- | --- | --- |
| contact\_messages | name, email, message, status | name max 100, message max 5,000; status unread, read or archived |
| guestbook\_entries | message, name, role, country\_code, status, moderated\_at | message 1 to 500 required; name and role max 60; country\_code is a 2-letter ISO code; status pending, approved or rejected |
| event\_counts | event\_type, project\_id, day, count | event\_type resume\_download, contact\_sent, guestbook\_posted or project\_link\_click; one row per type, project and day; incremented by a SQL function |
| rate\_limits | key\_hash, action, window\_start, count | key\_hash is a salted one-way hash of the IP; rows older than 24 hours are purged daily |

### Access rules

| Table | Visitors can read | Admin can | Server code (service key) |
| --- | --- | --- | --- |
| profile, experience, education, roles, skills, about\_facts | All rows | Read, write | Nothing |
| projects | Published rows | Read, write all | Nothing |
| project\_images | Rows of published projects | Read, write all | Nothing |
| contact\_messages | None | Read, update, delete | Insert after bot check |
| guestbook\_entries | Approved rows | Read, update, delete | Insert after bot check |
| event\_counts | None | Read | Increment |
| rate\_limits | None | None | Read, write |

| Storage bucket | Visitors | Admin |
| --- | --- | --- |
| project-images | Read | Upload, replace, delete; images only (JPEG, PNG, WebP), 10 MB |
| documents | Read | Upload, replace, delete; PDF, JPEG, PNG or WebP up to 5 MB: the resume, the headshot and certificate images (FR-3.4) |

Buckets are public, so visitors read files through public URLs; no storage policy grants visitors anything, so the file list cannot be enumerated. Buckets and their policies are created by migration, so production gets them through `supabase db push`.

The slice 1a seed (`supabase/seed.sql`) fills profile, projects, experience, education, roles, skills and about\_facts from Favour's v1 data files (synced to the resume on 12 Nov 2026), the About designs and her corrections of 15 Nov 2026. Nothing without a source goes into the seed; fields with no source stay empty.

## 3. Routes, server actions and endpoints

Public pages are pre-rendered and cached by tag; admin saves refresh only the tags they touch. There is no separate REST API: writes go through Next.js server actions, plus four small route handlers. Every admin action re-checks the session and `is_admin` on the server and validates input with zod before writing.

### Public pages (pre-rendered, no database call per visit)

Next.js Cache Components render the pages at build time. Every query is a `'use cache'` function with `cacheLife("max")` and a cache tag (`src/lib/content/queries.ts`), and every row is parsed by zod (`src/lib/validation/content.ts`) before a component sees it. A query error fails the build. `cacheLife("max")` lets a page refresh itself in the background after 30 days; when that refresh fails, the old page keeps being served.

| Route | Cache tags | FRs | Slice |
| --- | --- | --- | --- |
| / | profile, projects | FR-1.1, 1.2, 1.3, 1.5, 9.1, 10.1 | 1a |
| /projects | projects | FR-2.1 | 1a |
| /projects/\[slug\] | projects, project:\[slug\] | FR-2.3 to 2.6. Every published slug is prerendered (`generateStaticParams`, `ensureStatic = "navigation"`). Unknown and draft slugs never reach the page: `src/proxy.ts` (matchers `/projects/:slug` and `/projects/:slug/:rest*`, so the share image under a case study is covered too) checks a build-time allowlist and rewrites them to the prerendered 404 with status 404, so they cause no database call even when Supabase is paused. The allowlist is `src/generated/project-slugs.json`, written before each build by `scripts/write-project-slugs.mjs` (git-ignored; the build fails if the query fails or returns no slugs) | 1a |
| /about | profile, about | FR-3.1 to 3.4. Phone and desktop show the same 11 fact cards, the distance card and Leadership (PRD over designs 07 and 14, confirmed 17 Nov) | 1a |
| /privacy | profile (for the contact email) | NFR-6. Linked from the footer and listed in the sitemap. The copy states only what the code does (approved 23 Nov). Any change to what the site collects, starting with slice 2's contact form, guestbook and counts, updates this page in the same PR | 1a |
| /sitemap.xml | projects | FR-10.2. `/`, `/projects`, `/about`, `/privacy` and each published case study, as absolute URLs on `NEXT_PUBLIC_SITE_URL` | 1a |
| /robots.txt | none (static) | FR-10.2. Allows `/`, disallows `/admin`, names the sitemap. The same on every deployment; previews are kept out of search by their header (below) | 1a |
| /opengraph-image | profile | FR-10.3. The site share image, 1200x630 PNG drawn with `next/og` in the Contour lines style (`src/lib/og/render.tsx`, Schibsted Grotesk TTFs committed under `src/lib/og/fonts/` with their OFL licence). Used by every page without its own | 1a |
| /projects/\[slug\]/share.png | projects, project:\[slug\] | FR-10.3. One share image per published case study, prerendered per slug (`generateStaticParams`). A route handler rather than an `opengraph-image` file: per-image alt text there needs `generateImageMetadata`, whose extra id segment stopped the build prerendering the images (checked 23 Nov). The page names the image and its alt in `generateMetadata`. Unknown slugs get the proxy's 404 | 1a |
| /guestbook | guestbook | FR-8.5 | 2 |

Metadata (FR-10.1): the root layout sets the title template "%s · Favour Michael" and `metadataBase` from `NEXT_PUBLIC_SITE_URL`. Every page builds its title, description, canonical, Open Graph and Twitter card with `pageMetadata()` (`src/lib/seo/metadata.ts`). It always names the share image, because a page that sets `openGraph` does not inherit the root image file. Home carries a schema.org Person in JSON-LD, built only from the profile row (`src/lib/seo/person.ts`).

Only production is indexed: when Vercel builds a preview or development deployment (`VERCEL_ENV` is `preview` or `development`), `next.config.ts` sends `X-Robots-Tag: noindex, nofollow` on every path (`src/lib/seo/indexing.ts`). Production, local and CI builds send no robots header; CI's Lighthouse SEO audit would fail on noindex.

`scripts/check-prerendered.mjs` runs after every CI build. It fails unless the prerender manifest lists every public page, the sitemap, robots, the site share image, and each published case study with its share image.

### Route handlers

| Route | Does | Auth | FRs | Slice |
| --- | --- | --- | --- | --- |
| GET /resume | 307 to the current resume in the documents bucket, or 404 while none is uploaded (resume buttons are hidden then). Prerendered from the cached profile, so no database call per visit. Slice 2 adds a download count | Public | FR-4.1, 4.2, 9.2 | 1a |
| GET /api/distance | Rounded distance from Kigali (nearest 10 km) from Vercel's `x-vercel-ip-latitude` and `x-vercel-ip-longitude` headers; `{ km: null }` without them. `Cache-Control: private, no-store`; stores and logs nothing. The card has three states: far (50 km or more: distance and privacy line), near (under 50: "practically neighbours" and privacy line) and unknown (null: first sentence only). All three are stacked in one grid cell so the card never changes size | Public | FR-3.3 | 1a |
| POST /auth/sign-in | Starts GitHub sign-in with PKCE and answers 303 to Supabase's authorize URL. The return address is built from `NEXT_PUBLIC_SITE_URL`, never the Host header. Posted by a plain form, so it works without JavaScript | Public | FR-5.1 | 1b |
| GET /auth/callback | Exchanges the code for a session (passing `sb_flow_id` when present), then: Favour's account gets the activity cookie and 303 to /admin; any other account is signed out at once and sent to /admin/denied; no code or a failed exchange goes back to /admin/sign-in; `error_code=signup_disabled` goes to /admin/denied. Takes no `next` parameter, so it cannot redirect elsewhere | Public | FR-5.1 | 1b |
| POST /api/events | Counts project link clicks sent with sendBeacon; rate-limited | Public | FR-9.2 | 2 |
| GET /api/cron/keepalive | Runs a tiny query and purges old rate-limit rows. Called by GitHub Actions with a secret bearer token | CRON\_SECRET | NFR-4, NFR-5 | 1a (keep-alive), 2 (purge) |

### Redirects (next.config)

Host redirects (www and portfolio.froches.tech) are Vercel domain settings, not code; see section 6, Domains.

| From | To | Type |
| --- | --- | --- |
| /resume-favour-michael.pdf | /resume | Permanent, keeps the v1 link alive (FR-4.2). The PDF moved out of `public/` to `docs/content/resume/`, so the redirect always applies |

### Admin pages (dynamic, never cached, noindex)

The admin lives in its own route group with its own layout (no public header, footer or command palette): a centred column, at most 560 px wide on wide screens. The admin layout awaits `connection()` before it renders and sets `instant = false`, so no admin route has a static shell: each is rendered per request (ƒ in the build output). Until step 8 the routes were partially prerendered, and Vercel served their shell from its cache with `Cache-Control: public, max-age=0, must-revalidate` while `next start` sent no-store, which is why local tests missed it (found 3 Dec 2026). **Found 10 Dec 2026:** that was not enough. Cache Components still lists every admin route as partially prerendered (an empty shell, `initialRevalidateSeconds` 30 days), and Vercel stored the whole signed-in response: `/admin/projects` returned `x-vercel-cache: HIT` with age 491, then 549, and the same `Date` header. The signed-in admin therefore runs in Next's draft mode (`src/lib/auth/draft-mode.ts`). Next gives every prerendered route the build's bypass token, and Vercel skips its cache for a request whose `__prerender_bypass` cookie matches it (vercel.com/docs/draft-mode; Next's `02-guides/draft-mode.md`); draft mode also skips every `'use cache'` entry and sends `private, no-store`. The callback turns it on after Favour's account is confirmed; sign-out turns it off; the proxy deletes the cookie whenever it signs a session out (expiry, another account). The cookie ends when the browser closes and its token changes with every build, including the redeploy after a new slug is published, so `DraftModeKeeper` in the admin layout checks `draftMode().isEnabled` and the signed activity cookie (no network call) and, if needed, renders `DraftModeRefresh`: it calls the `enableDraftMode` server action (which runs `requireAdmin()`) and refreshes the page, at most once per page load, giving up quietly if the browser refuses the cookie. Side effect, accepted by Favour: while signed in, public pages render fresh from the database for her browser. A second side effect, found while testing (11 Dec 2026): with `partialPrefetching`, Next prerenders prefetches at runtime in a cache-warming pass and a final pass, and in draft mode `'use cache'` results are not kept between them. For a signed-in browser it therefore logs `Unexpected cache miss after cache warming phase` (a `console.warn`) for admin routes and for any public page it prefetches, and leaves that part of the prefetch as a dynamic hole that the navigation fetches. Pages work; visitors never carry the cookie, so they are not affected. Vercel's docs do not name partial prerendering routes for the bypass, so the post-deploy check below is the proof. `next.config.ts` also sends `Cache-Control: private, no-cache, no-store, max-age=0, must-revalidate` on `/admin`, `/admin/*` and `/auth/*` (`adminHeaders()` in `src/lib/seo/indexing.ts`), and `scripts/check-prerendered.mjs` fails if any admin or auth route in the prerender manifest has a shell. Pages still read the request (the session through `requireAdmin()`, or the `PerRequest` marker) inside their own `<Suspense>`, so moving between admin pages stays instant. They are kept out of search three ways: robots.txt disallows `/admin`, `next.config.ts` sends `X-Robots-Tag: noindex, nofollow` on the same paths on every deployment, and the admin layout sets a robots noindex meta tag. With `ADMIN_ENABLED` off (previews), the proxy answers every admin and `/auth` path with the 404 page.

| Route | Purpose | FRs | Slice |
| --- | --- | --- | --- |
| /admin/sign-in | Sign in with GitHub (design AdminSignIn) | FR-5.1 | 1b (step 7) |
| /admin/denied | Any other account: signed out, nothing changed (design AdminDenied) | FR-5.1 | 1b (step 7) |
| /admin | Home (design AdminHome): greeting, Work section with Projects ("N published, N drafts", step 8), View site, Sign out. The About page and Resume sections arrive in step 9. Slice 2 adds counts | FR-5.3, 6.3, 9.3 | 1b |
| /admin/projects | Design AdminProjects: the "Order to edit" switch (All projects sets the Projects page order; Featured on home sets the home order of starred projects), stars on published projects only, move up and down, drafts drawn dashed, New project. Each change is saved at once | FR-6.1, 6.3 | 1b (step 8) |
| /admin/projects/new, /admin/projects/\[id\] | Design AdminProjectEdit: visibility, card fields with counters, links (including Code link text, `repo_label`, added 3 Dec 2026), case study sections, images row, delete. Sticky bar with Preview and Save changes | FR-6.1, 6.4, 6.8 | 1b (step 8) |
| /admin/projects/\[id\]/images | Design AdminImages: the whole list saved at once (upload flow below) | FR-6.2 | 1b (step 8) |
| /admin/projects/\[id\]/preview, /admin/projects/new/preview | The editor's unsaved form rendered by the same `CaseStudy` component as the public page, inside the public shell at its public width (preview below) | FR-6.1 | 1b (step 8) |
| /admin/content | Profile, experience, education, roles, skills | FR-6.5 | 1b |
| /admin/resume | Upload a new resume PDF | FR-6.6 | 1b |
| /admin/inbox, /admin/guestbook | Messages and moderation queue | FR-7.4, 8.3 | 2 |

### Server actions

| Action | Writes | Refreshes tags | FRs | Slice |
| --- | --- | --- | --- | --- |
| signOut | Ends this device's session (`scope: "local"`), expires the Supabase and activity cookies, redirects to /admin/sign-in | none | FR-5.3 | 1b (step 7) |
| saveProject (publish and unpublish are part of it) | projects | projects, project:\[slug\] and the old slug, only when the project is or was published | FR-6.1, 6.4, 2.5 | 1b (step 8) |
| moveProject, moveFeaturedProject, setProjectFeatured | through the DB functions above | projects | FR-6.3, 1.2 | 1b (step 8) |
| deleteProject | `delete_project`, then its files from Storage | projects, project:\[slug\] when it was published | FR-6.1 | 1b (step 8) |
| createImageUpload, saveProjectImages, discardUploads | signed upload URL; `save_project_images` and freed files; unsaved uploads | projects, project:\[slug\] when published (saveProjectImages) | FR-6.2 | 1b (step 8) |
| saveProfile, saveExperience, saveEducation, saveRoles, saveSkills | Those tables | profile, about | FR-6.5 | 1b |
| createResumeUploadUrl, saveResume | documents bucket, profile.resume\_path | profile | FR-6.6 | 1b |

Every action (step 8) calls `requireAdmin()` first, validates with zod (`src/lib/validation/admin.ts`, limits mirroring the CHECK constraints, copy approved 3 Dec 2026), writes through the signed-in user's client, and returns `{ ok, message }` or `{ ok: false, error, fieldErrors }` instead of throwing. A taken web address is a field error.

**Refreshing the public site (FR-6.4).** `refreshPublicPages()` (`src/lib/admin/refresh.ts`) calls `updateTag` on `projects` and each affected `project:<slug>`. That covers the case study, its `<title>` and Open Graph tags, and its share image, all read through those tags. It then refreshes the same tags again five seconds later, in `after()`, once the response has been sent. The wait runs inside `after()`, never as a bare timer: on Vercel a function may stop once it has responded, and only `after()` work (`waitUntil`) is kept alive. It shares the function's duration limit, which on Hobby with Fluid compute (on by default) is 300 s ([Vercel: function duration](https://vercel.com/docs/functions/configuring-functions/duration), read 3 Dec 2026). The second pass uses `revalidateTag(tag, { expire: 0 })`, because `updateTag` is for Server Actions only.

The second refresh fixes a race found in e2e on 3 Dec 2026. A page render that began just before a save could finish writing its cache entry after `updateTag`, stamped newer than the expiry, and that old copy then stayed. Only renders that began before the save can hold old data, and they have finished by then.

Measured locally: changes appear within about 0.1 to 6 seconds. The e2e tests hold the site to 60 seconds.

**Deploy hook.** A first publish, an unpublish, a published project's new slug or deleting a published project changes the set of published slugs. `triggerDeploy()` (`src/lib/admin/deploy-hook.ts`) then calls the Vercel deploy hook, so the slug allowlist and prerendered pages are rebuilt. The toast says the page updates in 2 to 3 minutes.

If a call fails (an error status, no answer within 10 s, or a network error), it is tried once more after 1.5 s; only if both fail does the toast say to save again (added 8 Dec 2026, after a first publish failed once in production). A failed hook never undoes the save. Each attempt is logged as `deploy hook started (...)` or `deploy hook failed (...)`, with the attempt number, duration, status, up to 300 characters of the response or the error and its cause. The hook URL is scrubbed from every logged line.
| signOut | Session | none | FR-5.3 | 1b |
| submitContact | contact\_messages, emails, event\_counts | none | FR-7.1 to 7.3, 9.2 | 2 |
| submitGuestbookEntry | guestbook\_entries, alert email, event\_counts | none | FR-8.1, 8.2, 8.4 | 2 |
| moderateEntry, updateMessage | guestbook\_entries, contact\_messages | guestbook | FR-8.3, 7.4 | 2 |

Image and resume uploads go straight from the browser to Supabase Storage through a short-lived signed upload URL that the server action creates. This avoids pushing 10 MB files through a Vercel function, which has a much smaller request-body limit.

## 4. Screens and main actions

Five public screens ship in 1a and six admin screens in 1b. Every screen is designed phone-first at 360 px, then desktop. The visual design phase draws each one; this section fixes what each must contain and do.

### Public (slice 1a)

| Screen | Contains | Main actions | Empty, loading and error states |
| --- | --- | --- | --- |
| Home | Name, headline, one-line pitch; up to 4 featured project cards; short About teaser; footer links | View projects, View resume, Contact (email link until slice 2), open a featured project | No featured projects: the section is hidden |
| Projects | All published projects in manual order: cover, title, one-liner, year, stack tags, status | Open a case study | Zero published: a short note and the resume button |
| Case study | Title, one-liner, status, year, stack, live and repo links, slideshow, the case study sections that have content, previous and next project | Swipe or arrow through images; with two or more, they advance every 5 seconds with a Pause/Play button (FR-2.4, rules in `src/lib/motion/autoplay.ts`; the gallery ignores the reduced-motion preference until it has hydrated, because the server renders full motion and React keeps server attributes that differ at hydration); open live site or repo, go to next project | Missing image: neutral placeholder with the alt text; missing section: hidden |
| About | Bio, experience timeline, education, leadership roles, skills, optional headshot | View resume, email, social links | No headshot: layout without it |
| 404 | Friendly message, links home and to projects | Navigate back | n/a |

Across all public screens: desktop side navigation that highlights the section in view; compact menu on phones; command palette on Ctrl+K or Cmd+K with go-to-page and download-resume commands; going back restores scroll position (FR-1.4); skip-to-content link; dark and light themes following the device setting, with no toggle in slice 1a.

Shell, as built in step 3:

- Phone (below 1024 px): a header with the name and a 44 px "Open menu and search" button on every page.
- Desktop, home (design 13): two columns. The left column is sticky and holds the hero, the section nav (About, Selected work, Experience; the section in view is marked with `aria-current` and the long marigold line), the actions, the social links and the Ctrl K hint. The column is as tall as its content and sticky only inside the two-column grid, so it stops before the footer. Windows shorter than 900 px (for example 1366x768, or 1536x768 at Windows' 125% scaling) close up the gaps between the hero blocks and hide the Ctrl K hint so the whole column fits on screen; the top padding and the name keep their full size. On desktop home the footer hides its own social links, since the column already shows them.
- Desktop, every other page (design 14): a top header with the name, Projects, About, Resume and a Ctrl K button.
- Links (`SiteLink`, `src/components/public/site-link.tsx`): links to other sites (project live and code links, socials, certificates, the source link) open in a new tab with `rel="noopener noreferrer"`, the external icon and hidden text "(opens in a new tab)". Site pages, in-page anchors and mailto stay in the same tab. In the command palette, external items open in a new tab too.
- Command palette (designs 11 and 12): one dialog opened by the phone menu button, the desktop hint and Ctrl K or Cmd K. A full-screen sheet on phones, a centred dialog on desktop. Search is focused on open, results filter as you type with a screen-reader count, Escape closes it and focus returns to whichever control opened it.
- Motion: one CSS page entrance (content is in the server HTML and visible without JavaScript); contour lines drift with the scroll; CSS micro-interactions use transform and opacity only. All of it stops under `prefers-reduced-motion` or in low-power mode (Save-Data, 2 GB of memory or less, or 2 CPU cores or fewer), with identical content.
- Icons: a contour mark in marigold on deep green, as `icon.svg` and a 180 px `apple-icon` generated at build with `next/og`.

### Admin (slice 1b)

| Screen | Contains | Main actions |
| --- | --- | --- |
| Sign in | GitHub button; denied message for other accounts | Sign in |
| Dashboard | Drafts waiting, featured lineup, last resume update | Jump to a draft, reorder featured |
| Projects list | Every project with draft or published badge and featured star | New project, reorder with up and down buttons on every screen size, toggle featured |
| Project editor | Visibility, Card, Links, Case study, Images and Delete sections; sticky bar. When the form matches what is saved, Save changes (and Save on the images screen) is `aria-disabled`, so it stays focusable, and the status line reads "No changes to save" (11 Dec 2026) | Save changes, Preview, publish or unpublish, delete with the approved confirm dialog ("Delete AidReady?"), not the typed confirmation planned earlier (the approved design wins, 3 Dec 2026) |
| Content | Tabs for Profile, Experience, Education, Roles, Skills | Edit, add, reorder and remove entries |
| Resume | Current file name and date, upload box | Upload a new PDF, open the current one |

Every admin form shows inline validation (focus goes to the first problem), a saving state, and a toast that says when the public page will refresh. Leaving with unsaved changes asks first (FR-6.8, `src/components/admin/unsaved-guard.tsx`):
- **In-app links:** `GuardedLink` cancels the navigation with `onNavigate` and asks.
- **The back button:** an editor screen keeps one extra history entry for its own URL, so Back first lands on the same page. With unsaved changes the guard restores the entry and asks; without them it steps back again at once, so one press still leaves. A capture `popstate` listener cannot be used: Chromium runs Next.js's popstate listener first (measured 3 Dec 2026).
- **Reload and closing the tab:** the browser's own `beforeunload` prompt.

**Image upload flow (FR-6.2):**
1. The browser shrinks each image with browser-image-compression 2.0.2: longest side 2400 px, about 1 MB, file type kept. The library's web worker is off, because in worker mode it loads a copy of itself from cdn.jsdelivr.net, and the admin sends nothing to third parties.
2. Width and height are read from the shrunk file.
3. `createImageUpload` (after `requireAdmin()`) checks the type (jpeg, png, webp) and size (10 MB). It returns a signed upload URL for `project-images/<project id>/<uuid>.<ext>`, made with the admin's own client.
4. The browser uploads with an XHR PUT straight to Storage, never through a Vercel function, so the design's progress bar is real. The bucket's limits stay the final check.
5. Save sends the whole list to `saveProjectImages`, which calls `save_project_images` and then removes replaced and deleted files. On success the screen goes back to the project editor with "Images saved." (approved 5 Dec 2026). The screen is keyed by the saved list, so it always starts from the server's images with their ids.

**Bug fixed on 8 Dec 2026.** Staying on the images screen after a save, then saving again, sent the saved images without their ids. The database function then returned their own paths as unused, and the action deleted the files that the rows still pointed at (found in production: the Froches Pepper Sauce gallery). The function and the screen are both fixed. The same migration deletes image rows whose file is missing from Storage, so the gallery can be uploaded again.
6. Files uploaded but not saved are removed by `discardUploads` when Favour saves (replaced again before saving) or leaves without saving.
7. Locally and in CI, Supabase Storage is on 127.0.0.1, which `next/image` refuses by default (SSRF protection). `next.config.ts` therefore sets `images.dangerouslyAllowLocalIP` only when the Storage host is loopback; production's public Storage host keeps the default (false). The e2e test checks that a published gallery image loads on the public case study (`naturalWidth > 0`, and the optimised copy is a 200 image), not only that it saved.

**Preview (decided 3 Dec 2026):**
- The editor sends its unsaved form over a `BroadcastChannel` (`admin-preview:<id>`) to the preview tab, in the browser only. It is never sent to the server or stored, and it is gone when the tabs close.
- The preview route calls `requireAdmin()`, is rendered per request (no-store) and noindex. It loads only the saved project, as a fallback.
- When the editor closes or navigates away, the preview shows the saved version with a note. A never-saved project's preview says to save it once.
- Previous and next links follow the published order, with a draft placed where it will appear.

## 5. Background jobs

There are no long-running workers. Three short flows run in the background, and none of them makes a visitor wait.

&#91;embedded content: Background jobs · 3 flows, 4 steps each\]

- **Publish and refresh:** the server action refreshes only the cache tags it touched. Next.js rebuilds the page on the next visit and keeps serving the old copy until the new one is ready.
- **New project (slice 1b, decided 17 Nov):** unknown case-study slugs are answered from a build-time allowlist (section 3), so a newly published project's URL would be a 404 until the next build. Any change to the set of published slugs (a first publish, an unpublish, a published project's new slug, deleting a published project) therefore calls a Vercel deploy hook, which rebuilds the site and refreshes the allowlist; other edits refresh by cache tag without a redeploy (built in step 8). The deploy hook URL is a secret: it lives only in Vercel's environment variables (`VERCEL_DEPLOY_HOOK_URL`, server-only), never in the repo, GitHub or the browser.
- **Keep-alive:** a GitHub Actions schedule calls the keep-alive route once a day at 04:17 UTC (proposed), well inside Supabase's one-week pause window. A failed run emails Favour through GitHub's normal notifications.
- **Visitor message (slice 2):** the message is saved before any email is sent, so a Resend outage or the 100-a-day limit never loses a message. Email failures are logged and shown in the admin inbox.

## 6. Auth, environments and environment variables

There is one production Supabase project and no cloud dev project. It runs in East US (North Virginia), us-east-1, at https://vkkygdflseadsodyqdbz.supabase.co. Supabase Free allows two active projects across every organisation you own, and LifeTrack already uses one. Local work and CI run Supabase in Docker through the Supabase CLI.

### Environments

| Environment | Runs on | Database | Admin |
| --- | --- | --- | --- |
| Local | Favour's laptop, WSL, Node 24 | Local Supabase in Docker, seeded | On, through a separate dev GitHub OAuth app |
| CI | GitHub Actions | Local Supabase in Docker on the runner, created fresh on every run | Tested with a seeded admin identity |
| Preview | Vercel preview deployment for each PR | Production project, read through RLS (public data only) | Off (ADMIN\_ENABLED=false), so a preview can never write to production |
| Production | main, served at froches.tech | Production project | On |

### Domains (Vercel, set at launch)

| Domain | Setting |
| --- | --- |
| froches.tech | Primary domain, assigned to Production (the main branch) (FR-11.1) |
| www.froches.tech | Redirects to froches.tech: 308, path kept |
| portfolio.froches.tech | Redirects to froches.tech: 308, path kept, so links already sent keep working (FR-11.2) |

These redirects live in Vercel's domain settings, not in next.config (decided 23 Nov), so they apply before the app runs. Checked after launch with `curl -sI https://portfolio.froches.tech/about` and `curl -sI https://www.froches.tech/about`, which must both return 308 with `Location: https://froches.tech/about`.

### Sign-in flow (slice 1b, step 7)

1. Favour taps Sign in with GitHub on /admin/sign-in. The button posts a form to `POST /auth/sign-in`, which starts Supabase Auth's GitHub flow with PKCE (the code verifier goes in an httpOnly cookie) and sends the browser to GitHub.
2. GitHub returns to Supabase, then to `GET /auth/callback`, which exchanges the code and sets the session cookies through @supabase/ssr.
3. The callback reads the user from the Auth server (`getUser()`) and applies the admin rule: a `github` identity whose provider ID (GoTrue's identity `id`, `auth.identities.provider_id`) equals `ADMIN_GITHUB_ID`. That is the same rule as `is_admin()`. Username, email and `user_metadata` are never consulted (`src/lib/auth/admin.ts`). Any other account is signed out at once and shown /admin/denied. Favour gets a fresh last-activity cookie and lands on /admin.
4. The proxy runs on `/admin`, `/admin/*` and `/auth/*` only, so public pages stay static and never run it (NFR-4). On `/auth/*` it only checks `ADMIN_ENABLED`; on admin paths it refreshes the session and applies the gate below (`src/lib/auth/admin-gate.ts`, `src/lib/auth/proxy-session.ts`).
5. Every admin page and server action calls `requireAdmin()` (`src/lib/auth/require-admin.ts`, server-only). It returns 404 with the admin off, sends no session to sign-in, a non-admin to denied, and a missing, forged or expired activity cookie to sign-in. The proxy check is not relied on, because a matcher change can silently drop it. The database repeats the admin rule through `is_admin()`.
6. Inactivity limit (FR-5.3): Supabase's session time-box and inactivity timeout are Pro-plan features, so the app signs Favour out after 7 days without an admin request. Supabase refresh tokens do not expire on their own, so this cookie is what ends a session.
7. After Favour's first successful production sign-in, "Allow new users to sign up" is turned off in Supabase (required, decided 2 Dec 2026). Other GitHub accounts then cannot even create an auth user; Supabase returns `error_code=signup_disabled`, which the callback sends to /admin/denied.

Proxy gate on admin paths:

| Situation | Result |
| --- | --- |
| `ADMIN_ENABLED` off (previews) | Rewrite to the prerendered 404, status 404 (also for `/auth/*`) |
| No session, on /admin or any admin page except sign-in and denied | 307 to /admin/sign-in |
| Session, not Favour | Sign out, clear the cookies, 307 to /admin/denied (or render it when already there) |
| Favour, activity cookie missing, forged or 7 days old or more | Sign out, clear the cookies, 307 to /admin/sign-in (or render it when already there) |
| Favour, active | Write a fresh activity cookie; sign-in and denied redirect to /admin |

Signing out (the Sign out button, a non-admin or an expired session) uses `scope: "local"`, so it ends only that device's session. The app also expires every `sb-` cookie itself, because `signOut()` leaves them in place when the Auth server call fails.

Cookies (only someone who signs in gets any; visitors get none, as the privacy page says):

| Cookie | Set by | Attributes | Holds |
| --- | --- | --- | --- |
| `sb-<ref>-auth-token` (split into `.0`, `.1` when long) and the PKCE verifier cookies | @supabase/ssr, through `cookieOptions` in every server client | httpOnly, path `/`, SameSite=Lax, Secure when `NEXT_PUBLIC_SITE_URL` is https. The library defaults to httpOnly off for browser clients; nothing reads the session in the browser (decided 2 Dec 2026) | Supabase session |
| `admin_activity` | Callback and proxy | httpOnly, path `/admin` (never sent with public requests), SameSite=Lax, Secure when the site URL is https, Max-Age 7 days | `<unix ms>.<HMAC-SHA256, base64url>` signed with `ADMIN_SESSION_SECRET`; checked with a timing-safe compare (`src/lib/auth/activity.ts`) |

Secure follows the site URL rather than each request: production is always https, while local and CI e2e runs serve http://localhost, where WebKit drops Secure cookies.

### Environment variables

Validated at build and start by `src/lib/env.ts`. `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` must start with `sb_publishable_`, so a secret key can never be pasted into a public variable. A missing or malformed value fails the build. Secrets live only in Vercel, GitHub secrets and a git-ignored .env.local; .env.example lists every name with no values.

| Name | Secret | Used by | Purpose | Slice |
| --- | --- | --- | --- | --- |
| NEXT\_PUBLIC\_SITE\_URL | No | App | Base for canonicals, share-image URLs, the sitemap and JSON-LD: https://froches.tech for Production (set at launch); previews use their own URL and are noindex | 1a |
| VERCEL\_ENV | No | next.config.ts | Set by Vercel on every deployment (`production`, `preview` or `development`); absent locally and in CI. Preview and development builds send noindex. Validated as optional | 1a |
| NEXT\_PUBLIC\_SUPABASE\_URL | No | App | Supabase project URL | 1a |
| NEXT\_PUBLIC\_SUPABASE\_PUBLISHABLE\_KEY | No | App | Public key; RLS limits it to published data | 1a |
| CRON\_SECRET | Yes | Keep-alive route, GitHub Actions | Bearer token for /api/cron/keepalive, at least 32 characters. Server-only: read through `src/lib/server-env.ts`, validated at build by next.config.ts | 1a |
| ADMIN\_ENABLED | No | App, proxy | `true` in local and production; `false` or unset in previews. Unset means off, so a deployment that forgets it has no admin. When `true`, the next two are required | 1b |
| ADMIN\_GITHUB\_ID | No | App, proxy | Favour's numeric GitHub user ID (239020475), digits only. The database copy lives in `private.settings`, set by migration; both must match | 1b |
| ADMIN\_SESSION\_SECRET | Yes | App, proxy | Signs the last-activity cookie, at least 32 characters (`openssl rand -hex 32`). Production in Vercel (sensitive); CI makes a new one per job | 1b |
| VERCEL\_DEPLOY\_HOOK\_URL | Yes | Server-only code | Rebuilds the site when the set of published slugs changes (section 3, server actions). Must be a `https://api.vercel.com/v1/integrations/deploy/…` URL. Required in production (`VERCEL_ENV=production`), so a production build without it fails; optional locally and in CI, where the rebuild is skipped and logged. Vercel Production only, sensitive | 1b |
| SUPABASE\_SECRET\_KEY | Yes | Local upload script (step 4), then server-only code | Step 4: uploads the resume and certificates from Favour's machine, read only from a git-ignored local file, never set in Vercel or CI. Slice 2: inserts visitor submissions and counts after the bot check | 1a (local only), 2 |
| RATE\_LIMIT\_SALT | Yes | Server-only code | Salt for the one-way IP hash | 2 |
| RESEND\_API\_KEY | Yes | Server-only code | Sends email | 2 |
| EMAIL\_FROM | No | Server-only code | Sender address on froches.tech (exact address chosen in slice 2) | 2 |
| CONTACT\_TO\_EMAIL | No | Server-only code | f.michael@alustudent.com | 2 |
| NEXT\_PUBLIC\_TURNSTILE\_SITE\_KEY | No | App | Turnstile widget | 2 |
| TURNSTILE\_SECRET\_KEY | Yes | Server-only code | Verifies Turnstile tokens | 2 |

GitHub Actions secrets: KEEPALIVE\_URL and CRON\_SECRET. The GitHub OAuth client ID and secret are stored in Supabase's auth provider settings, never in the repo.

### Admin sign-in setup (Favour runs these; decided 2 Dec 2026)

There are two GitHub OAuth apps, because GitHub allows one callback URL per app:

| App | Homepage | Authorization callback URL | Keys live in |
| --- | --- | --- | --- |
| Production | https://froches.tech | https://vkkygdflseadsodyqdbz.supabase.co/auth/v1/callback | Supabase dashboard, Authentication, Sign In / Providers, GitHub |
| Dev | http://localhost:3000 | http://127.0.0.1:54321/auth/v1/callback | Git-ignored `supabase/.env` (`SUPABASE_AUTH_EXTERNAL_GITHUB_CLIENT_ID`, `SUPABASE_AUTH_EXTERNAL_GITHUB_SECRET`), read by `[auth.external.github]` in `supabase/config.toml` |

Production Supabase, Authentication, URL Configuration: Site URL `https://froches.tech`; Redirect URLs exactly `https://froches.tech/auth/callback` and nothing else. Local sign-in uses the dev app and local Supabase, whose `config.toml` allows `http://localhost:3000/auth/callback` and `http://127.0.0.1:3000/auth/callback`. Previews need no redirect URL because their admin is off. The Email provider is turned off in production, so no one can create a password account. After Favour's first successful sign-in, "Allow new users to sign up" is turned off (required). Vercel Production gets `ADMIN_ENABLED=true`, `ADMIN_GITHUB_ID=239020475` and `ADMIN_SESSION_SECRET`; Preview gets `ADMIN_ENABLED=false` or nothing.

### Admin projects setup (Favour runs these; step 8)

1. Vercel, Project, Settings, Git, Deploy Hooks: create a hook named `admin-publish` for branch `main` and copy its URL.
2. Vercel environment variables: `VERCEL_DEPLOY_HOOK_URL` = that URL, Production only, sensitive. Set it before merging; the production build requires it.
3. After merging: `npx supabase db push --dry-run` (it lists `20261203000001_admin_projects.sql`), then `npx supabase db push`. No seed.
4. After the deploy, check that every admin response is no-store and noindex, and never served from Vercel's cache:

```bash
curl -sI https://froches.tech/admin/sign-in | grep -iE '^(HTTP|cache-control|x-robots-tag|x-vercel-cache)'
curl -sI https://froches.tech/admin/denied  | grep -iE '^(HTTP|cache-control|x-robots-tag|x-vercel-cache)'
curl -sI https://froches.tech/admin         | grep -iE '^(HTTP|cache-control|x-robots-tag|location)'
```

Each must show `cache-control: private, no-cache, no-store, max-age=0, must-revalidate` and `x-robots-tag: noindex, nofollow`. `x-vercel-cache` must be absent or `MISS`, never `HIT`. `/admin` answers 307 to `/admin/sign-in` when signed out.

Then, signed in (draft mode, 11 Dec 2026): in the browser's developer tools, Network, reload `/admin/projects` twice, a minute apart. Its response must show `x-vercel-cache` absent or `MISS` (or `BYPASS`), never `HIT`, and the `Date` header must change between the two loads. With curl, copy the request's `cookie` header from the developer tools:

```bash
curl -sI -H "cookie: <copied cookie header>" https://froches.tech/admin/projects | grep -iE '^(HTTP|date|cache-control|x-vercel-cache|age)'
```

If it still shows `HIT` while signed in, stop: draft mode does not bypass Vercel's cache for these routes, and the next fix needs a new decision.

5. On the phone:
   - make a test draft and check its URL is 404
   - publish it; after 2 to 3 minutes (the rebuild) its page opens
   - unpublish and delete it

### Production setup (Favour runs these; Claude Code runs no remote command)

```bash
npx supabase login                                     # once, opens the browser
npx supabase link --project-ref vkkygdflseadsodyqdbz   # asks for the database password
npx supabase db push --dry-run                         # lists the 4 migrations it will apply
npx supabase db push --include-seed                    # applies the migrations, then supabase/seed.sql
node scripts/upload-assets.mjs --dry-run
node scripts/upload-assets.mjs
```

Then redeploy on Vercel. Run `--include-seed` once only: the seed uses plain inserts, so a second run stops on unique keys rather than duplicating rows. The pgTAP suite is not run against production (its helpers would create a `tests` schema there).

`scripts/upload-assets.mjs` uploads `docs/content/resume/resume-favour-michael.pdf` to `documents/resume/favour-michael.pdf` and the ALX and HNG certificates to `documents/certificates/`. It then sets `profile.resume_path` and the two `certificate_path` values. It reads `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SECRET_KEY` from the git-ignored `.env.production.local` and never prints the key. It is safe to re-run: unchanged files (same SHA-256) are skipped, and `resume_updated_at` only moves when the PDF changes.

## 7. Testing scope and CI pipeline

Every PR to v2 or main must pass five gates: code checks, unit and component tests, database security tests, end-to-end tests with accessibility checks, and Lighthouse budgets. A failing test is explained as either the test being wrong or the code being wrong, with proof, before anything is changed.

### What is tested

| Layer | Tool | Covers | Slice |
| --- | --- | --- | --- |
| Unit | Vitest | zod schemas, slug and ordering helpers, env validation, Kigali date formatting, redirect map, motion-preference logic; page metadata, Person JSON-LD (escaping), the noindex rule for each `VERCEL_ENV`, robots and sitemap output, the proxy on share-image paths | 1a |
| Component | Vitest, Testing Library, jsdom | Slideshow (arrow keys, buttons, swipe, alt text; autoplay every 5 seconds, Pause/Play, hover and focus pause, touch, swipe and arrows stop, off screen, hidden tab, reduced motion, one image), Save disabled with "No changes to save" on the editor and images screens, the draft-mode keeper (once per page load, quiet failure), nav section highlight, command palette, hidden empty case-study sections, project card states | 1a |
| Database | Supabase CLI with pgTAP (bundled with the CLI) | RLS on every table found at run time; visitors cannot read drafts or write anything; a signed-in non-admin cannot write; admin can; at most 4 featured; check constraints | 1a, extended in 1b and 2 |
| End-to-end | Playwright, desktop Chromium and a mobile WebKit profile | Home to case study and back keeps scroll position; resume and old resume URL redirect; draft slug gives 404; command palette; full run with reduce-motion on; SEO (`tests/e2e/seo.spec.ts`): on every public page the title, description, canonical, one Open Graph image that returns a PNG, a matching Twitter card, home JSON-LD, robots.txt and sitemap.xml contents, no `X-Robots-Tag` on a non-Vercel build, an unknown slug's share image is 404, and the footer's privacy link | 1a |
| Accessibility | @axe-core/playwright on every public page | No serious or critical violations | 1a |
| Performance | Lighthouse CI, mobile preset, on /, /projects and one case study | Performance 90+, accessibility, best practices and SEO 100 | 1a |
| Admin journeys | Playwright against local Supabase with e2e test accounts (local and CI only) | Step 7 (`tests/e2e/admin.spec.ts`): signed out goes to sign-in with a 307; another GitHub account and an email account are signed out and shown the denied page; sign-out; 7-day expiry; a signed-in admin skips sign-in; `no-store` and `noindex` on every admin response; the app writes the session cookies httpOnly; public pages set no cookie even for a signed-in admin; on Chromium, a signed-in admin gets the draft-mode cookie by itself and sign-out removes it (WebKit refuses Next's Secure cookie on http://localhost); axe on sign-in, denied and home in light and dark. Step 8, read-only on both browsers: axe on the projects list, editor, images and preview in both themes; the back-button guard. Step 8, writing (`tests/e2e/admin-content.spec.ts`, Playwright project `admin-content`, run after the public projects, one test at a time, at 360 px and desktop):
- a new draft stays 404 and off `/projects`
- required-field errors and focus
- publishing lists it on `/projects` while its own page waits for the rebuild
- reorder, on the list and on `/projects`
- a 5th featured project is refused
- images: the alt-text error, upload, reorder, replace (the old file is gone), delete; Save shows "No changes to save" until something changes
- a published gallery: two uploaded images load on the public case study, autoplay moves on and Pause holds it, and under reduced motion it does not start
- public pages are fetched as a visitor without the admin's cookies, since draft mode would skip the cache and hide a broken refresh by cache tag
- unsaved changes: link, back button and closing the tab
- preview of unsaved changes, then the saved version
- delete removes the project and its files
- editing a published project refreshes its page, `<title>`, `og:title` and share image within 60 seconds

Axe runs on every screen in both themes. Step 9: resume upload | 1b |
| Admin unit tests | Vitest, with the real @supabase/ssr client against a stubbed Auth server | `isAdminUser`, the activity cookie (signing, tampering, the 7-day edge, clock skew), every row of the proxy gate, `requireAdmin()` (admin, another GitHub user, an email user, no session, expired, admin off), the sign-in and callback routes (PKCE, httpOnly cookies, non-admin sign-out, `signup_disabled`, no open redirect), sign-out, the admin env rules; draft mode: the callback turns it on for Favour only, sign-out turns it off, the proxy clears its cookie on expiry, `enableDraftMode` calls `requireAdmin()` first | 1b |

CI cannot complete a real GitHub OAuth sign-in. Before each e2e run, `tests/e2e/global-setup.ts` loads `tests/e2e/fixtures/admin-users.sql` into local Supabase with `psql`, refusing any host but 127.0.0.1 or localhost. The fixture holds three password accounts: Favour's test twin with the GitHub identity 239020475, another GitHub account and an email-only account. It is not a migration and not in `seed.sql`, so `db push --include-seed` never sends it to production. Each test signs in afresh with `signInWithPassword` through @supabase/ssr on an in-memory cookie jar, then gives the browser exactly those cookies plus a signed activity cookie (`tests/e2e/admin-session.ts`). No test-only code ships in the app. The real GitHub round trip is covered by the unit tests and a manual sign-in with the dev OAuth app. Local `config.toml` raises `sign_in_sign_ups` to 300 per five minutes so these sign-ins never hit the rate limit.

Coverage target: 80% of lines in src/lib, enforced by Vitest's coverage threshold from step 2. Visual design is checked by people, not by snapshot tests.

### CI pipeline (.github/workflows/ci.yml)

Runs on pull requests to v2 and main and on pushes to them. Each job is named after its check, so branch protection lists these names:

| Job | Needs | Runs |
| --- | --- | --- |
| `lint` |  | ESLint, Prettier format check, then `npm audit --omit=dev --audit-level=high`: a high or critical issue in a runtime dependency fails CI, while dev-only findings (for example in @lhci/cli) are reported but do not block |
| `typecheck` |  | `next typegen`, then `tsc --noEmit` |
| `commitlint` |  | Pull requests only: every commit in the PR, then the PR title. The title becomes the commit on v2 and main because PRs are squash-merged. It is passed to commitlint through an environment variable, never inlined in the script, so a crafted title cannot inject shell commands |
| `unit` |  | Vitest unit and component tests with coverage; fails below 80% of lines in src/lib |
| `build` |  | Starts local Supabase (Postgres, Auth, Storage, Kong, PostgREST), uses its publishable key, then `npm run build`: the prebuild writes the slug allowlist and the pages prerender from the seeded database. Then `scripts/check-prerendered.mjs` fails the job unless every public page, the sitemap, robots and every share image (one per published slug) was prerendered. Uploads `.next/` (without its cache) as an artifact; `include-hidden-files` is set because upload-artifact skips hidden folders by default |
| `e2e` | `build` | Downloads the build into `.next/`, then Playwright with axe on desktop Chromium and mobile WebKit, on every page in light and dark, with and without reduced motion. Since step 7 the job starts local Supabase (without Studio and the other unused services), checks that its publishable key is the one the build inlined, sets the admin variables with a new session secret, and runs the admin journeys through `global-setup`. Public pages still come from the build output: the unknown-slug and SEO tests prove those 404s, pages and share images are served from the build, not the database |
| `lighthouse` | `build` | Downloads the build into `.next/`, starts `next start`, sends one warm-up request to each audited URL, then Lighthouse CI on `/`, `/projects/aidready` and `/about`, mobile preset, 5 runs each (with 3, two slow runner warm-ups could sink the median; see PR #6). Performance 90+ on the median run (`median-run`); accessibility, best practices and SEO 100 on every run (`pessimistic`, the worst run). Each run's scores go to the job log and summary, and the reports are uploaded on every run |
| `database` |  | `supabase start` with only Postgres, Auth and Storage (their schemas are under test): applies every migration and loads the seed, then `supabase test db` runs the pgTAP files in `supabase/tests/` |

1. Every job installs Node from .nvmrc and runs `npm ci` with the npm cache (shared composite action `.github/actions/setup`).
2. Public values are set for the whole workflow (`NEXT_PUBLIC_SITE_URL` http://localhost:3000, a local Supabase URL and a placeholder publishable key; none is secret). The setup action writes a random `CRON_SECRET` per run, so no secret value sits in the repo.
3. On failure, the Playwright report and Lighthouse results are uploaded as artifacts.
4. From step 2, the build runs against the local Supabase.

Branch protection on v2 and main requires every job to pass and the branch to be up to date. Vercel builds its own preview for each PR in parallel.

### Keep-alive workflow (.github/workflows/keepalive.yml)

Runs daily at 04:17 UTC (proposed) and on manual trigger. It calls KEEPALIVE\_URL with CRON\_SECRET and fails loudly on anything but HTTP 200.

## 8. Decisions checklist

All sixteen decisions were approved by Favour on 13 Nov 2026. Items marked New add a library or service that v1 did not use.

### Platform and versions

- [x] Node 24 LTS, not Vercel's default 26: 24 has had a year longer for libraries to support it. Vercel offers both ([source](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)).
- [x] TypeScript 6.0.3, not 7.0.2: the linter's TypeScript plugin (typescript-eslint 8.72.2) supports versions below 6.1 only (checked on npm, 12 Nov).
- [x] Use the `motion` package (the current name of Framer Motion, same library and API).
- [x] The repo stays public. It is part of the portfolio, and secrets never enter it.

### New libraries

- [x] New for slice 1a: zod, embla-carousel-react, @vercel/analytics, vitest with @vitejs/plugin-react, jsdom and Testing Library, Playwright with axe, Lighthouse CI, husky, lint-staged, commitlint.
- [x] New for slice 1b: browser-image-compression 2.0.2 (with its one dependency, uzip 0.20201231.0; MIT), which shrinks images in the browser before upload because Supabase image transformations are unavailable on the Free plan ([source](https://supabase.com/docs/guides/platform/org-based-billing)). Its web worker is off, so nothing loads from a CDN.
- [x] New for slice 2: resend, @marsidev/react-turnstile, @vercel/speed-insights.

### Services and environments

- [x] New service: one production Supabase project. Supabase Free allows two active projects across all your organisations ([source](https://supabase.com/docs/guides/platform/billing-faq)). Favour confirmed a free slot is available.
- [x] No cloud dev database: local work and CI use Supabase in Docker. Favour confirmed Docker works in her WSL.
- [x] Vercel previews read production public data through RLS, and admin is switched off on previews.
- [x] New services in slice 2: a free Cloudflare account (Turnstile) and a free Resend account.
- [x] Favour creates the Supabase project, Vercel variables, GitHub secrets and branch protection herself, following steps in the handoff. Claude Code never changes remote settings without asking.

### Behaviour

- [x] 7-day admin inactivity sign-out is built in the app, because Supabase's session time-box and inactivity timeout are Pro-plan features ([source](https://supabase.com/docs/guides/auth/sessions)).
- [x] Keep-alive runs daily at 04:17 UTC (06:17 in Kigali).
- [x] Test coverage target: 80% of lines in src/lib.
- [x] Uploads go straight to Supabase Storage through signed upload URLs, not through Vercel functions.

### Sources

- [Vercel: Supported Node.js versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)
- [Supabase: Billing FAQ (free project limit)](https://supabase.com/docs/guides/platform/billing-faq)
- [Supabase: About billing (image transformations on Free)](https://supabase.com/docs/guides/platform/org-based-billing)
- [Supabase: User sessions](https://supabase.com/docs/guides/auth/sessions)
- npm registry, package versions and peer ranges, checked 12 Nov 2026
