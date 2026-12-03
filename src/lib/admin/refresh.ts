import "server-only";
import { revalidateTag, updateTag } from "next/cache";
import { after } from "next/server";
import { TAGS } from "@/lib/content/tags";

// How long after a save the tags are refreshed a second time.
export const SECOND_REFRESH_MS = 5_000;

// Refreshes the public pages that show projects (FR-6.4: within 60 seconds).
//
// updateTag expires the tags at once. A page render that started just before
// the save can still finish writing its cache entry a moment later, stamped
// newer than the expiry, and that old copy then stayed (seen in e2e under
// load, 3 Dec 2026). So the same tags are refreshed again a few seconds
// later, after the response has been sent; only renders that began before
// the save can hold old data, and they have finished by then.
export function refreshPublicPages(...slugs: (string | null | undefined)[]) {
  const projectTags = new Set(
    slugs.filter((slug): slug is string => Boolean(slug)).map(TAGS.project),
  );
  const tags = [TAGS.projects, ...projectTags];

  for (const tag of tags) updateTag(tag);

  // The wait and the second refresh run inside after(), never as a bare
  // setTimeout: on Vercel the function may stop once it has responded, and
  // only work scheduled with after() (waitUntil) is kept alive. It shares the
  // function's duration limit; Hobby with Fluid compute (on by default) allows
  // 300 s (vercel.com/docs/functions/configuring-functions/duration, read
  // 3 Dec 2026), far above these 5 s. updateTag is for Server Actions only
  // (updateTag.md), so the second pass uses revalidateTag with { expire: 0 },
  // which revalidateTag.md gives for when updateTag cannot be used.
  after(async () => {
    await new Promise((resolve) => setTimeout(resolve, SECOND_REFRESH_MS));
    for (const tag of tags) revalidateTag(tag, { expire: 0 });
  });
}
