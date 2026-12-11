import { cookies, draftMode } from "next/headers";
import { isActivityFresh, readActivity } from "@/lib/auth/activity";
import { ACTIVITY_COOKIE } from "@/lib/auth/cookies";
import { serverEnv } from "@/lib/server-env";
import { DraftModeRefresh } from "./draft-mode-refresh";

// It checks only the signed activity cookie, which costs no network call;
// the server action behind DraftModeRefresh runs the full requireAdmin().
async function signedInWithoutBypass(): Promise<boolean> {
  if ((await draftMode()).isEnabled) return false;
  const activity = readActivity(
    (await cookies()).get(ACTIVITY_COOKIE)?.value,
    serverEnv.ADMIN_SESSION_SECRET,
  );
  return activity !== null && isActivityFresh(activity, Date.now());
}

// Turns the cache bypass back on for a signed-in admin whose draft-mode
// cookie is missing or from an older build (src/lib/auth/draft-mode.ts).
export async function DraftModeKeeper() {
  return (await signedInWithoutBypass()) ? <DraftModeRefresh /> : null;
}
