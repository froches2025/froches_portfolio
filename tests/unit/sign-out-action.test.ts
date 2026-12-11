// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: string[] = [];
const cookieStore = {
  getAll: vi.fn(() => [
    { name: "sb-127-auth-token", value: "session" },
    { name: "sb-127-auth-token-code-verifier", value: "verifier" },
    { name: "other", value: "kept" },
  ]),
  set: vi.fn(),
};
const signOut = vi.fn(async () => ({ error: null }));

vi.mock("@/lib/auth/require-admin", () => ({
  requireAdmin: vi.fn(async () => {
    calls.push("requireAdmin");
  }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabase: async () => ({ auth: { signOut } }),
}));
const draft = { enable: vi.fn(), disable: vi.fn() };
vi.mock("next/headers", () => ({
  cookies: async () => cookieStore,
  draftMode: async () => draft,
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));

const { signOut: signOutAction, enableDraftMode } =
  await import("@/app/(admin)/admin/actions");

beforeEach(() => {
  calls.length = 0;
  vi.clearAllMocks();
});

describe("sign out (FR-5.3)", () => {
  it("checks the admin first, then ends this device's session", async () => {
    await expect(signOutAction()).rejects.toThrow("redirect:/admin/sign-in");
    expect(calls).toEqual(["requireAdmin"]);
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("turns off draft mode, ending the cache bypass", async () => {
    await expect(signOutAction()).rejects.toThrow();
    expect(draft.disable).toHaveBeenCalledOnce();
  });

  it("expires the Supabase cookies and the activity cookie", async () => {
    await expect(signOutAction()).rejects.toThrow();
    const expired = cookieStore.set.mock.calls.map(([name, value, options]) => [
      name,
      value,
      options.maxAge,
      options.path,
    ]);
    expect(expired).toEqual([
      ["sb-127-auth-token", "", 0, "/"],
      ["sb-127-auth-token-code-verifier", "", 0, "/"],
      ["admin_activity", "", 0, "/admin"],
    ]);
  });
});

describe("enableDraftMode", () => {
  it("checks the admin before turning on draft mode", async () => {
    draft.enable.mockImplementation(() => calls.push("enable"));
    await enableDraftMode();
    expect(calls).toEqual(["requireAdmin", "enable"]);
  });
});
