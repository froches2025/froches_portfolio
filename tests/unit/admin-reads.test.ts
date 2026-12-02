// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase, type Handlers } from "./helpers/fake-supabase";

// Admin reads (FR-6.1): parsed rows, drafts included, unknown ids answered
// with null, and the preview's previous/next as the public page would show.

const state = vi.hoisted(() => ({
  fake: null as ReturnType<
    typeof import("./helpers/fake-supabase").fakeSupabase
  > | null,
}));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabase: async () => state.fake!.client,
}));

const { countProjects, getAdminProject, listAdminProjects } =
  await import("@/lib/admin/projects");
const { loadPreview } = await import("@/lib/admin/preview");

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const row = (n: number, published: boolean) => ({
  id: id(n),
  slug: `p${n}`,
  title: `P${n}`,
  status: "live",
  is_published: published,
  is_featured: false,
  featured_order: null,
  sort_order: n,
});
const full = (n: number, published: boolean) => ({
  ...row(n, published),
  one_liner: "One.",
  tagline: "Tag.",
  highlight: null,
  year: 2026,
  live_url: null,
  live_label: null,
  repo_url: null,
  repo_label: null,
  built_at: null,
  stack: [],
  problem_md: null,
  role_md: null,
  approach_md: null,
  challenges_md: null,
  outcome_md: null,
  project_images: [
    {
      id: id(9),
      storage_path: `${id(n)}/b.png`,
      alt: "B",
      caption: null,
      width: 1,
      height: 1,
      sort_order: 2,
    },
    {
      id: id(8),
      storage_path: `${id(n)}/a.png`,
      alt: "A",
      caption: null,
      width: 1,
      height: 1,
      sort_order: 1,
    },
  ],
});

// Rows 1 (published), 2 (draft), 3 (published), 4 (published).
const rows = [row(1, true), row(2, false), row(3, true), row(4, true)];

function use(handlers: Handlers) {
  state.fake = fakeSupabase(handlers);
}
const db = (project: unknown): Handlers => ({
  table: (call) =>
    call.filters.length > 0 ? { data: project } : { data: rows },
});

beforeEach(() => vi.clearAllMocks());

describe("admin project reads", () => {
  it("lists every project, drafts included, and counts them", async () => {
    use(db(null));
    const list = await listAdminProjects();
    expect(list.map((r) => r.slug)).toEqual(["p1", "p2", "p3", "p4"]);
    expect(countProjects(list)).toEqual({ published: 3, drafts: 1 });
  });

  it("reads one project with its images in order", async () => {
    use(db(full(2, false)));
    const project = await getAdminProject(id(2));
    expect(project?.project_images.map((image) => image.alt)).toEqual([
      "A",
      "B",
    ]);
  });

  it("answers null for an unknown or malformed id without querying", async () => {
    use(db(null));
    expect(await getAdminProject(id(5))).toBeNull();
    expect(await getAdminProject("../../etc")).toBeNull();
    expect(state.fake!.tableCalls).toHaveLength(1);
  });

  it("throws on a database error", async () => {
    use({ table: () => ({ error: { message: "down" } }) });
    await expect(listAdminProjects()).rejects.toThrow(
      "Could not list projects",
    );
  });
});

describe("loadPreview", () => {
  it("places a draft among the published projects for previous and next", async () => {
    use(db(full(2, false)));
    const preview = await loadPreview(id(2));
    expect(preview?.previous).toEqual({ slug: "p1", title: "P1" });
    expect(preview?.next).toEqual({ slug: "p3", title: "P3" });
  });

  it("has no previous for the first and no next for the last", async () => {
    use(db(full(1, true)));
    expect((await loadPreview(id(1)))?.previous).toBeNull();
    use(db(full(4, true)));
    expect((await loadPreview(id(4)))?.next).toBeNull();
  });

  it("answers null for an unknown project", async () => {
    use(db(null));
    expect(await loadPreview(id(7))).toBeNull();
  });
});
