// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  ACTIVITY_MAX_AGE_MS,
  isActivityFresh,
  readActivity,
  signActivity,
} from "@/lib/auth/activity";
import {
  activityCookieOptions,
  authCookieOptions,
  isSecureSite,
} from "@/lib/auth/cookies";
import { SECRET } from "./helpers/auth";

const NOW = Date.UTC(2026, 11, 2, 10, 0, 0);

describe("activity cookie value (FR-5.3)", () => {
  it("reads back the time it was signed with", () => {
    expect(readActivity(signActivity(NOW, SECRET), SECRET)).toBe(NOW);
  });

  it("rejects a value signed with another secret", () => {
    const value = signActivity(NOW, "another-secret-0123456789abcdef0123456");
    expect(readActivity(value, SECRET)).toBeNull();
  });

  it("rejects a timestamp moved forward under the old signature", () => {
    const [, signature] = signActivity(NOW, SECRET).split(".");
    expect(readActivity(`${NOW + 86_400_000}.${signature}`, SECRET)).toBeNull();
  });

  it("rejects a tampered signature", () => {
    const value = signActivity(NOW, SECRET);
    const last = value.at(-1) === "A" ? "B" : "A";
    expect(readActivity(value.slice(0, -1) + last, SECRET)).toBeNull();
  });

  it.each([
    undefined,
    "",
    "not-a-cookie",
    String(NOW),
    `${NOW}.`,
    `abc.${"a".repeat(43)}`,
    `${NOW}.${"a".repeat(42)}`,
    `${NOW}.${"a".repeat(44)}`,
  ])("rejects the malformed value %j", (value) => {
    expect(readActivity(value, SECRET)).toBeNull();
  });

  it("rejects everything when no secret is configured", () => {
    expect(readActivity(signActivity(NOW, SECRET), undefined)).toBeNull();
  });
});

describe("7-day inactivity limit (FR-5.3)", () => {
  it("is fresh just now and up to 1 ms before 7 days", () => {
    expect(isActivityFresh(NOW, NOW)).toBe(true);
    expect(isActivityFresh(NOW - (ACTIVITY_MAX_AGE_MS - 1), NOW)).toBe(true);
  });

  it("expires at exactly 7 days and after", () => {
    expect(ACTIVITY_MAX_AGE_MS).toBe(7 * 24 * 60 * 60 * 1000);
    expect(isActivityFresh(NOW - ACTIVITY_MAX_AGE_MS, NOW)).toBe(false);
    expect(isActivityFresh(NOW - 8 * 86_400_000, NOW)).toBe(false);
  });

  it("tolerates a minute of clock skew but rejects a time further ahead", () => {
    expect(isActivityFresh(NOW + 60_000, NOW)).toBe(true);
    expect(isActivityFresh(NOW + 60_001, NOW)).toBe(false);
  });
});

describe("cookie attributes", () => {
  it("is Secure only when the site URL is https", () => {
    expect(isSecureSite("https://froches.tech")).toBe(true);
    expect(isSecureSite("http://localhost:3000")).toBe(false);
    // vitest runs with NEXT_PUBLIC_SITE_URL=http://localhost:3000.
    expect(isSecureSite()).toBe(false);
  });

  it("keeps the activity cookie httpOnly, Lax, under /admin, for 7 days", () => {
    expect(activityCookieOptions(true)).toEqual({
      path: "/admin",
      sameSite: "lax",
      httpOnly: true,
      secure: true,
      maxAge: 604_800,
    });
    expect(activityCookieOptions(false).secure).toBe(false);
  });

  it("keeps the Supabase auth cookies httpOnly, Lax, on /", () => {
    expect(authCookieOptions(true)).toEqual({
      path: "/",
      sameSite: "lax",
      httpOnly: true,
      secure: true,
    });
    expect(authCookieOptions(false).secure).toBe(false);
  });
});
