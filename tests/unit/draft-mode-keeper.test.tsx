import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signActivity } from "@/lib/auth/activity";
import { SECRET } from "./helpers/auth";

const refresh = vi.fn();
const enableDraftMode = vi.fn();
const draft = { isEnabled: false };
let activityCookie: string | undefined;

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/app/(admin)/admin/actions", () => ({ enableDraftMode }));
vi.mock("next/headers", () => ({
  draftMode: async () => draft,
  cookies: async () => ({
    get: () => (activityCookie ? { value: activityCookie } : undefined),
  }),
}));

// The "once per page load" flag lives in the module, so each test loads a
// fresh copy, as a full page load would.
async function loadRefresh() {
  vi.resetModules();
  return (await import("@/components/admin/draft-mode-refresh"))
    .DraftModeRefresh;
}

beforeEach(() => {
  vi.clearAllMocks();
  draft.isEnabled = false;
  activityCookie = signActivity(Date.now(), SECRET);
});
afterEach(cleanup);

describe("DraftModeRefresh", () => {
  it("turns draft mode on, then refreshes the page once", async () => {
    enableDraftMode.mockResolvedValue(undefined);
    const DraftModeRefresh = await loadRefresh();
    render(<DraftModeRefresh />);
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(enableDraftMode).toHaveBeenCalledOnce();
  });

  it("refreshes at most once per page load, even if it renders again", async () => {
    enableDraftMode.mockResolvedValue(undefined);
    const DraftModeRefresh = await loadRefresh();
    const first = render(<DraftModeRefresh />);
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    // After the refresh the server renders it again when the browser refused
    // the cookie; a remount must not start a loop.
    first.unmount();
    render(<DraftModeRefresh />);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(enableDraftMode).toHaveBeenCalledOnce();
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("gives up quietly when turning draft mode on fails", async () => {
    enableDraftMode.mockRejectedValue(new Error("refused"));
    const DraftModeRefresh = await loadRefresh();
    render(<DraftModeRefresh />);
    await waitFor(() => expect(enableDraftMode).toHaveBeenCalledOnce());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("DraftModeKeeper", () => {
  async function keeper() {
    vi.resetModules();
    const { DraftModeKeeper } =
      await import("@/components/admin/draft-mode-keeper");
    return DraftModeKeeper();
  }

  it("renders nothing when draft mode is already on", async () => {
    draft.isEnabled = true;
    expect(await keeper()).toBeNull();
  });

  it("renders nothing without a fresh activity cookie (signed out)", async () => {
    activityCookie = undefined;
    expect(await keeper()).toBeNull();
    activityCookie = signActivity(Date.now() - 8 * 86_400_000, SECRET);
    expect(await keeper()).toBeNull();
  });

  it("renders the refresh for an active admin without draft mode", async () => {
    expect(await keeper()).not.toBeNull();
  });
});
