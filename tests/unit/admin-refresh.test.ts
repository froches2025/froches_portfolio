// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

// FR-6.4: tags are refreshed at once, and again a few seconds after the
// response, so a page render that began before the save cannot leave an old
// copy in the cache.

const updateTag = vi.hoisted(() => vi.fn());
const revalidateTag = vi.hoisted(() => vi.fn());
const after = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ updateTag, revalidateTag }));
vi.mock("next/server", () => ({ after }));

const { refreshPublicPages, SECOND_REFRESH_MS } =
  await import("@/lib/admin/refresh");

afterEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe("refreshPublicPages", () => {
  it("expires the projects tag and each slug's tag at once", () => {
    refreshPublicPages("new-name", "old-name", "new-name", null, undefined);
    expect(updateTag.mock.calls.map(([tag]) => tag)).toEqual([
      "projects",
      "project:new-name",
      "project:old-name",
    ]);
  });

  it("refreshes the same tags again after the response", async () => {
    vi.useFakeTimers();
    refreshPublicPages("aidready");
    expect(after).toHaveBeenCalledTimes(1);
    expect(revalidateTag).not.toHaveBeenCalled();

    const pending = after.mock.calls[0][0]();
    await vi.advanceTimersByTimeAsync(SECOND_REFRESH_MS - 1);
    expect(revalidateTag).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(revalidateTag.mock.calls).toEqual([
      ["projects", { expire: 0 }],
      ["project:aidready", { expire: 0 }],
    ]);
  });

  it("schedules the wait through after(), not a bare timer", () => {
    vi.useFakeTimers();
    refreshPublicPages("aidready");
    // Nothing is waiting until after() runs the callback once the response
    // is sent; on Vercel a timer outside after() could never fire.
    expect(vi.getTimerCount()).toBe(0);
    expect(after).toHaveBeenCalledWith(expect.any(Function));
    void after.mock.calls[0][0]();
    expect(vi.getTimerCount()).toBe(1);
  });

  it("uses revalidateTag, never updateTag, in the second pass", async () => {
    vi.useFakeTimers();
    refreshPublicPages("aidready");
    updateTag.mockClear();
    const pending = after.mock.calls[0][0]();
    await vi.advanceTimersByTimeAsync(SECOND_REFRESH_MS);
    await pending;
    expect(updateTag).not.toHaveBeenCalled();
    expect(revalidateTag).toHaveBeenCalledTimes(2);
  });

  it("refreshes only the projects tag for list changes", () => {
    refreshPublicPages();
    expect(updateTag.mock.calls).toEqual([["projects"]]);
  });
});
