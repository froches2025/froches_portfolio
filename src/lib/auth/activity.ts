import { createHmac, timingSafeEqual } from "node:crypto";

// FR-5.3: Supabase's inactivity timeout is a Pro-plan feature, so the app
// signs Favour out after 7 days without an admin request. The cookie holds
// "<unix ms>.<HMAC>", signed so it cannot be forged or pushed forward.
// No env import here: the e2e setup signs test cookies with this module.
export const ACTIVITY_COOKIE = "admin_activity";
export const ACTIVITY_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;
export const ACTIVITY_MAX_AGE_MS = ACTIVITY_MAX_AGE_SECONDS * 1000;

// Tolerates small clock differences between server instances; anything
// further ahead was not written by this app.
const FUTURE_SKEW_MS = 60_000;

function mac(timestamp: string, secret: string): Buffer {
  return createHmac("sha256", secret).update(timestamp).digest();
}

export function signActivity(timestampMs: number, secret: string): string {
  const timestamp = String(Math.floor(timestampMs));
  return `${timestamp}.${mac(timestamp, secret).toString("base64url")}`;
}

// Returns the signed timestamp, or null when the value is missing, malformed
// or signed with another secret.
export function readActivity(
  value: string | undefined,
  secret: string | undefined,
): number | null {
  if (!value || !secret) return null;
  const match = /^(\d{1,15})\.([A-Za-z0-9_-]{43})$/.exec(value);
  if (!match) return null;
  const [, timestamp, signature] = match;
  const given = Buffer.from(signature, "base64url");
  const expected = mac(timestamp, secret);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return null;
  }
  return Number(timestamp);
}

export function isActivityFresh(timestampMs: number, nowMs: number): boolean {
  if (timestampMs > nowMs + FUTURE_SKEW_MS) return false;
  return nowMs - timestampMs < ACTIVITY_MAX_AGE_MS;
}
