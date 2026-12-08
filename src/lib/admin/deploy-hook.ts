import "server-only";
import { serverEnv } from "@/lib/server-env";

export type DeployResult = "started" | "skipped" | "failed";

// How many times the hook is called before the save reports that the
// rebuild could not start, and how long to wait between attempts.
export const DEPLOY_ATTEMPTS = 2;
export const RETRY_DELAY_MS = 1_500;
const ATTEMPT_TIMEOUT_MS = 10_000;

// The hook URL is a secret (anyone holding it can start deployments), so it
// is removed from anything logged, in any form it could appear in.
export function scrubHookUrl(text: string, hookUrl: string): string {
  const secretPart = hookUrl.split("/integrations/deploy/")[1] ?? "";
  let scrubbed = text;
  for (const secret of [hookUrl, encodeURIComponent(hookUrl), secretPart]) {
    if (secret) scrubbed = scrubbed.split(secret).join("[deploy hook]");
  }
  return scrubbed;
}

type Attempt =
  | { ok: true; status: number; body: string }
  | { ok: false; status?: number; body?: string; error?: string };

async function callHook(hookUrl: string): Promise<Attempt> {
  try {
    const response = await fetch(hookUrl, {
      method: "POST",
      cache: "no-store",
      signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
    });
    const body = (await response.text().catch(() => "")).slice(0, 300);
    return response.ok
      ? { ok: true, status: response.status, body }
      : { ok: false, status: response.status, body };
  } catch (error) {
    const err = error as Error & {
      cause?: { code?: string; message?: string };
    };
    const cause = err.cause
      ? ` (cause: ${err.cause.code ?? err.cause.message ?? "unknown"})`
      : "";
    return { ok: false, error: `${err.name}: ${err.message}${cause}` };
  }
}

// FR-6.4. New case-study pages are prerendered and the proxy's slug allowlist
// is written at build, so a change to the set of published slugs needs a
// rebuild; tag refreshes cover every other edit. Never throws: a failed hook
// must not undo a save that already happened. A first call failed once in
// production (3 Dec 2026), so a failed call is tried once more before giving
// up, and every attempt is logged with its status, timing and response.
export async function triggerDeploy(
  reason: string,
  hookUrl: string | undefined = serverEnv.VERCEL_DEPLOY_HOOK_URL,
  wait: (ms: number) => Promise<void> = (ms) =>
    new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<DeployResult> {
  if (!hookUrl) {
    console.info(`deploy hook skipped (not configured): ${reason}`);
    return "skipped";
  }
  for (let attempt = 1; attempt <= DEPLOY_ATTEMPTS; attempt++) {
    const started = Date.now();
    const result = await callHook(hookUrl);
    const detail = [
      `attempt ${attempt} of ${DEPLOY_ATTEMPTS}`,
      `${Date.now() - started} ms`,
      result.status !== undefined ? `status ${result.status}` : null,
      !result.ok && result.error ? result.error : null,
      result.body ? `response ${JSON.stringify(result.body)}` : null,
    ]
      .filter(Boolean)
      .join(", ");
    const line = scrubHookUrl(`${detail}: ${reason}`, hookUrl);
    if (result.ok) {
      console.info(`deploy hook started (${line})`);
      return "started";
    }
    console.error(`deploy hook failed (${line})`);
    if (attempt < DEPLOY_ATTEMPTS) await wait(RETRY_DELAY_MS);
  }
  return "failed";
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
