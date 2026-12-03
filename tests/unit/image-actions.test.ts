// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TOAST } from "@/lib/admin/messages";
import { fakeSupabase, type Handlers } from "./helpers/fake-supabase";

// Image actions (FR-6.2): signed upload URLs only after requireAdmin() and
// only for jpeg, png and webp up to 10 MB, the whole list saved in one call,
// and unused files removed from Storage.

const state = vi.hoisted(() => ({
  fake: null as ReturnType<
    typeof import("./helpers/fake-supabase").fakeSupabase
  > | null,
}));
const requireAdmin = vi.hoisted(() => vi.fn(async () => ({ id: "admin" })));
const updateTag = vi.hoisted(() => vi.fn());

vi.mock("@/lib/auth/require-admin", () => ({ requireAdmin }));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabase: async () => state.fake!.client,
}));
vi.mock("next/cache", () => ({ updateTag, revalidateTag: vi.fn() }));
// The second, delayed refresh is covered by tests/unit/admin-refresh.test.ts.
vi.mock("next/server", () => ({ after: vi.fn() }));

const actions =
  await import("@/app/(admin)/admin/projects/[id]/images/actions");

const ID = "6f1c0b9e-1c2d-4e3f-9a0b-1c2d3e4f5a6b";
const IMAGE_ID = "0e7a3c55-2b8f-4c41-9d10-5f6a7b8c9d0e";

function use(handlers: Handlers) {
  state.fake = fakeSupabase(handlers);
  return state.fake;
}

const project = (row: unknown): Handlers => ({
  table: (call) => (call.table === "projects" ? { data: row } : { data: [] }),
});

beforeEach(() => {
  vi.clearAllMocks();
  requireAdmin.mockResolvedValue({ id: "admin" });
});

describe("createImageUpload", () => {
  it("makes a signed upload URL under the project's folder", async () => {
    const fake = use(project({ id: ID }));
    const result = await actions.createImageUpload(ID, {
      type: "image/png",
      size: 1000,
    });
    expect(result).toMatchObject({ ok: true });
    expect(fake.signed).toHaveLength(1);
    const [bucket, path] = fake.signed[0];
    expect(bucket).toBe("project-images");
    expect(path).toMatch(new RegExp(`^${ID}/[0-9a-f-]{36}\\.png$`));
    expect(requireAdmin).toHaveBeenCalled();
  });

  it.each([
    [{ type: "image/gif", size: 1000 }, "a GIF"],
    [{ type: "image/svg+xml", size: 1000 }, "an SVG"],
    [{ type: "image/jpeg", size: 10 * 1024 * 1024 + 1 }, "a file over 10 MB"],
    [{ type: "image/jpeg", size: 0 }, "an empty file"],
  ])("refuses %s (%s)", async (file) => {
    const fake = use(project({ id: ID }));
    expect(await actions.createImageUpload(ID, file)).toEqual({
      ok: false,
      error: TOAST.saveFailed,
    });
    expect(fake.signed).toEqual([]);
  });

  it("refuses an unknown project and a bad id", async () => {
    let fake = use(project(null));
    expect(
      await actions.createImageUpload(ID, { type: "image/png", size: 1 }),
    ).toMatchObject({ ok: false });
    expect(fake.signed).toEqual([]);
    fake = use(project({ id: ID }));
    expect(
      await actions.createImageUpload("x/../y", { type: "image/png", size: 1 }),
    ).toMatchObject({ ok: false });
    expect(fake.signed).toEqual([]);
  });

  it("reports a Storage error", async () => {
    use({
      ...project({ id: ID }),
      signedUpload: () => ({ error: { message: "denied" } }),
    });
    expect(
      await actions.createImageUpload(ID, { type: "image/webp", size: 1 }),
    ).toEqual({
      ok: false,
      error: TOAST.saveFailed,
    });
  });

  it("stops when the admin check redirects", async () => {
    const fake = use(project({ id: ID }));
    requireAdmin.mockRejectedValueOnce(new Error("redirect:/admin/sign-in"));
    await expect(
      actions.createImageUpload(ID, { type: "image/png", size: 1 }),
    ).rejects.toThrow();
    expect(fake.signed).toEqual([]);
  });
});

describe("saveProjectImages", () => {
  const images = [
    {
      id: IMAGE_ID,
      storage_path: `${ID}/a.png`,
      alt: " Cover ",
      caption: "",
      width: 800,
      height: 600,
    },
    {
      storage_path: `${ID}/b.png`,
      alt: "Second",
      caption: "Hi",
      width: 10,
      height: 10,
    },
  ];

  it("asks for alt text before saving", async () => {
    const fake = use(project({ slug: "x", is_published: true }));
    const result = await actions.saveProjectImages(ID, [
      { ...images[1], alt: "  " },
    ]);
    expect(result).toEqual({
      ok: false,
      fieldErrors: { "0.alt": "Describe the image before saving." },
    });
    expect(fake.rpcCalls).toEqual([]);
  });

  it("saves the list in one call, removes freed files and refreshes a live project", async () => {
    const fake = use({
      ...project({ slug: "test-project", is_published: true }),
      rpc: () => ({ data: [`${ID}/old.png`] }),
    });
    expect(await actions.saveProjectImages(ID, images)).toEqual({
      ok: true,
      message: TOAST.savedLive,
    });
    expect(fake.rpcCalls).toEqual([
      [
        "save_project_images",
        {
          p_project_id: ID,
          p_images: [
            {
              id: IMAGE_ID,
              storage_path: `${ID}/a.png`,
              alt: "Cover",
              caption: null,
              width: 800,
              height: 600,
            },
            {
              storage_path: `${ID}/b.png`,
              alt: "Second",
              caption: "Hi",
              width: 10,
              height: 10,
            },
          ],
        },
      ],
    ]);
    expect(fake.removed).toEqual([["project-images", [`${ID}/old.png`]]]);
    expect(updateTag.mock.calls.map(([tag]) => tag)).toEqual([
      "projects",
      "project:test-project",
    ]);
  });

  it("saves a draft's images without touching the site", async () => {
    use({
      ...project({ slug: "x", is_published: false }),
      rpc: () => ({ data: [] }),
    });
    expect(await actions.saveProjectImages(ID, images)).toEqual({
      ok: true,
      message: TOAST.savedDraft,
    });
    expect(updateTag).not.toHaveBeenCalled();
  });

  it("still succeeds when freed files cannot be removed", async () => {
    use({
      ...project({ slug: "x", is_published: false }),
      rpc: () => ({ data: [`${ID}/old.png`] }),
      remove: () => ({ error: { message: "storage down" } }),
    });
    expect(await actions.saveProjectImages(ID, images)).toMatchObject({
      ok: true,
    });
  });

  it("reports a refused save", async () => {
    use({
      ...project({ slug: "x", is_published: false }),
      rpc: () => ({ error: { message: "Image file was not uploaded" } }),
    });
    expect(await actions.saveProjectImages(ID, images)).toEqual({
      ok: false,
      error: TOAST.saveFailed,
    });
  });
});

describe("discardUploads", () => {
  it("removes only unused files directly under this project", async () => {
    const fake = use({
      table: () => ({ data: [{ storage_path: `${ID}/used.png` }] }),
    });
    const result = await actions.discardUploads(ID, [
      `${ID}/unused.png`,
      `${ID}/used.png`,
      `other/${ID}.png`,
      `${ID}/nested/file.png`,
    ]);
    expect(result).toEqual({ ok: true });
    expect(fake.removed).toEqual([["project-images", [`${ID}/unused.png`]]]);
    expect(requireAdmin).toHaveBeenCalled();
  });

  it("does nothing for foreign paths", async () => {
    const fake = use({});
    expect(await actions.discardUploads(ID, ["somewhere/else.png"])).toEqual({
      ok: true,
    });
    expect(fake.removed).toEqual([]);
    expect(fake.tableCalls).toEqual([]);
  });
});
