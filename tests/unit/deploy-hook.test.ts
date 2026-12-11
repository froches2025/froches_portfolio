// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  needsDeploy,
  scrubHookUrl,
  triggerDeploy,
} from "@/lib/admin/deploy-hook";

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
  const noWait = vi.fn(async () => {});
  const logged = () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    return () => JSON.stringify([...info.mock.calls, ...error.mock.calls]);
  };

  it("skips without a hook URL", async () => {
    logged();
    const fetchStub = vi.fn();
    vi.stubGlobal("fetch", fetchStub);
    expect(await triggerDeploy("save x", undefined, noWait)).toBe("skipped");
    expect(fetchStub).not.toHaveBeenCalled();
  });

  it("posts to the hook once when it answers", async () => {
    const logs = logged();
    const fetchStub = vi.fn(
      async () => new Response('{"job":{"id":"j1"}}', { status: 201 }),
    );
    vi.stubGlobal("fetch", fetchStub);
    expect(await triggerDeploy("save x", HOOK, noWait)).toBe("started");
    expect(fetchStub).toHaveBeenCalledTimes(1);
    expect(fetchStub).toHaveBeenCalledWith(
      HOOK,
      expect.objectContaining({ method: "POST" }),
    );
    expect(noWait).not.toHaveBeenCalled();
    expect(logs()).toContain("attempt 1 of 2");
  });

  it.each([
    ["an error status", async () => new Response("busy", { status: 503 })],
    [
      "a timeout",
      async () =>
        Promise.reject(
          new DOMException(
            "The operation was aborted due to timeout",
            "TimeoutError",
          ),
        ),
    ],
    [
      "a network failure",
      async () =>
        Promise.reject(
          Object.assign(new TypeError("fetch failed"), {
            cause: { code: "ECONNRESET" },
          }),
        ),
    ],
  ])("retries once after %s and succeeds", async (_, firstAnswer) => {
    logged();
    const fetchStub = vi
      .fn()
      .mockImplementationOnce(firstAnswer)
      .mockImplementationOnce(async () => new Response("{}", { status: 201 }));
    vi.stubGlobal("fetch", fetchStub);
    expect(await triggerDeploy("save x", HOOK, noWait)).toBe("started");
    expect(fetchStub).toHaveBeenCalledTimes(2);
    expect(noWait).toHaveBeenCalledWith(1_500);
  });

  it("gives up after two failed attempts", async () => {
    const logs = logged();
    const fetchStub = vi.fn(
      async () => new Response("Internal error", { status: 500 }),
    );
    vi.stubGlobal("fetch", fetchStub);
    expect(await triggerDeploy("save x", HOOK, noWait)).toBe("failed");
    expect(fetchStub).toHaveBeenCalledTimes(2);
    const text = logs();
    expect(text).toContain("attempt 2 of 2");
    expect(text).toContain("status 500");
    expect(text).toContain('response \\"Internal error\\"');
  });

  it("logs the error and its cause for a network failure", async () => {
    const logs = logged();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Promise.reject(
          Object.assign(new TypeError("fetch failed"), {
            cause: { code: "UND_ERR_CONNECT_TIMEOUT" },
          }),
        ),
      ),
    );
    await triggerDeploy("save x", HOOK, noWait);
    expect(logs()).toContain(
      "TypeError: fetch failed (cause: UND_ERR_CONNECT_TIMEOUT)",
    );
  });

  it("never logs the hook URL, even when the response or error repeats it", async () => {
    const logs = logged();
    const encoded = encodeURIComponent(HOOK);
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockImplementationOnce(
          async () =>
            new Response(`bad hook ${HOOK} ${encoded}`, { status: 404 }),
        )
        .mockImplementationOnce(async () =>
          Promise.reject(new TypeError(`failed to reach ${HOOK}`)),
        ),
    );
    await triggerDeploy("save x", HOOK, noWait);
    const text = logs();
    expect(text).not.toContain("prj_secret");
    expect(text).not.toContain("abc123");
    expect(text).toContain("[deploy hook]");
  });
});

describe("scrubHookUrl", () => {
  it("removes the whole URL, its encoded form and the secret path", () => {
    expect(
      scrubHookUrl(
        `a ${HOOK} b ${encodeURIComponent(HOOK)} c prj_secret/abc123`,
        HOOK,
      ),
    ).toBe("a [deploy hook] b [deploy hook] c [deploy hook]");
  });
});
