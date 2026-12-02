import "server-only";
import { serverEnv } from "@/lib/server-env";

export type DeployResult = "started" | "skipped" | "failed";

// FR-6.4. New case-study pages are prerendered and the proxy's slug allowlist
// is written at build, so a change to the set of published slugs needs a
// rebuild; tag refreshes cover every other edit. Never throws: a failed hook
// must not undo a save that already happened.
export async function triggerDeploy(
  reason: string,
  hookUrl: string | undefined = serverEnv.VERCEL_DEPLOY_HOOK_URL,
): Promise<DeployResult> {
  if (!hookUrl) {
    console.info(`deploy hook skipped (not configured): ${reason}`);
    return "skipped";
  }
  try {
    const response = await fetch(hookUrl, {
      method: "POST",
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      console.error(`deploy hook failed (${response.status}): ${reason}`);
      return "failed";
    }
    return "started";
  } catch (error) {
    // The URL is a secret, so it is never logged.
    console.error(`deploy hook failed (${(error as Error).name}): ${reason}`);
    return "failed";
  }
}

export type PublishedState = { slug: string; published: boolean };

// The rebuild is needed exactly when the set of published slugs changes:
// a first publish, an unpublish, a published project's new slug, or
// deleting a published project (before = published, after = null).
export function needsDeploy(
  before: PublishedState | null,
  after: PublishedState | null,
): boolean {
  const wasLive = before?.published ? before.slug : null;
  const isLive = after?.published ? after.slug : null;
  return wasLive !== isLive;
}
