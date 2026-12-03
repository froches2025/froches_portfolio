// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { needsDeploy, triggerDeploy } from "@/lib/admin/deploy-hook";

const HOOK = "https://api.vercel.com/v1/integrations/deploy/prj_secret/abc123";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("needsDeploy (FR-6.4)", () => {
  const draft = (slug = "a") => ({ slug, published: false });
  const live = (slug = "a") => ({ slug, published: true });

  it.each([
    ["a new draft", null, draft(), false],
    ["a draft edit", draft(), draft(), false],
    ["a draft renamed", draft("a"), draft("b"), false],
    ["a published edit", live(), live(), false],
    ["a first publish", draft(), live(), true],
    ["a new project published at once", null, live(), true],
    ["an unpublish", live(), draft(), true],
    ["a published project renamed", live("a"), live("b"), true],
    ["deleting a published project", live(), null, true],
    ["deleting a draft", draft(), null, false],
  ])("%s: %s", (_, before, after, expected) => {
    expect(needsDeploy(before, after)).toBe(expected);
  });
});

describe("triggerDeploy", () => {
  it("skips without a hook URL", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const fetchStub = vi.fn();
    vi.stubGlobal("fetch", fetchStub);
    expect(await triggerDeploy("save x", undefined)).toBe("skipped");
    expect(fetchStub).not.toHaveBeenCalled();
  });

  it("posts to the hook", async () => {
    const fetchStub = vi.fn(async () => new Response("{}", { status: 201 }));
    vi.stubGlobal("fetch", fetchStub);
    expect(await triggerDeploy("save x", HOOK)).toBe("started");
    expect(fetchStub).toHaveBeenCalledWith(
      HOOK,
      expect.objectContaining({ method: "POST" }),
    );
  });

  it.each([
    ["an error status", async () => new Response("no", { status: 500 })],
    [
      "a network failure",
      async () => Promise.reject(new TypeError("fetch failed")),
    ],
  ])("reports %s without logging the secret URL", async (_, response) => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(response));
    expect(await triggerDeploy("save x", HOOK)).toBe("failed");
    expect(JSON.stringify(logged.mock.calls)).not.toContain("prj_secret");
  });
});
