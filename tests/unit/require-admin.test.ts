// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signActivity } from "@/lib/auth/activity";
import {
  SECRET,
  adminUser,
  emailUser,
  otherGithubUser,
  type FakeUser,
} from "./helpers/auth";

const state = vi.hoisted(() => ({
  user: null as unknown,
  activity: undefined as string | undefined,
}));
const serverEnv = vi.hoisted(() => ({
  ADMIN_ENABLED: true,
  ADMIN_GITHUB_ID: "239020475",
  ADMIN_SESSION_SECRET: "test-admin-session-secret-0123456789abcdef",
}));

vi.mock("@/lib/server-env", () => ({ serverEnv }));
const connection = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("next/server", () => ({ connection }));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabase: async () => ({
    auth: { getUser: async () => ({ data: { user: state.user } }) },
  }),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "admin_activity" && state.activity
        ? { name, value: state.activity }
        : undefined,
  }),
}));
// next/navigation's redirect and notFound throw; these stand-ins do the same
// so the code after them never runs.
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
  notFound: () => {
    throw new Error("notFound");
  },
}));

const { requireAdmin } = await import("@/lib/auth/require-admin");

function signedIn(user: FakeUser | null, activityAgoMs: number | null = 0) {
  state.user = user;
  state.activity =
    activityAgoMs === null
      ? undefined
      : signActivity(Date.now() - activityAgoMs, SECRET);
}

beforeEach(() => {
  serverEnv.ADMIN_ENABLED = true;
});
afterEach(() => {
  state.user = null;
  state.activity = undefined;
});

describe("requireAdmin (FR-5.1, FR-5.2, FR-5.3)", () => {
  it("returns the admin's user", async () => {
    const user = adminUser();
    signedIn(user);
    await expect(requireAdmin()).resolves.toBe(user);
  });

  it("always renders per request", async () => {
    signedIn(adminUser());
    await requireAdmin();
    expect(connection).toHaveBeenCalled();
  });

  it("sends another GitHub user to the denied page", async () => {
    signedIn(otherGithubUser());
    await expect(requireAdmin()).rejects.toThrow("redirect:/admin/denied");
  });

  it("sends an email user to the denied page", async () => {
    signedIn(emailUser());
    await expect(requireAdmin()).rejects.toThrow("redirect:/admin/denied");
  });

  it("sends a visitor with no session to sign-in", async () => {
    signedIn(null);
    await expect(requireAdmin()).rejects.toThrow("redirect:/admin/sign-in");
  });

  it("sends the admin to sign-in after 7 days without activity", async () => {
    signedIn(adminUser(), 7 * 86_400_000);
    await expect(requireAdmin()).rejects.toThrow("redirect:/admin/sign-in");
  });

  it("sends the admin to sign-in when the activity cookie is missing", async () => {
    signedIn(adminUser(), null);
    await expect(requireAdmin()).rejects.toThrow("redirect:/admin/sign-in");
  });

  it("sends the admin to sign-in when the activity cookie is forged", async () => {
    signedIn(adminUser());
    state.activity = signActivity(
      Date.now(),
      "a-different-secret-0123456789abcdef01",
    );
    await expect(requireAdmin()).rejects.toThrow("redirect:/admin/sign-in");
  });

  it("does not exist when the admin is off (previews)", async () => {
    serverEnv.ADMIN_ENABLED = false;
    signedIn(adminUser());
    await expect(requireAdmin()).rejects.toThrow("notFound");
  });
});
