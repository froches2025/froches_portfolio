// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TOAST } from "@/lib/admin/messages";
import { fakeSupabase, type Handlers } from "./helpers/fake-supabase";

// Project actions (FR-6.1, FR-6.3, FR-6.4): admin first, validation, writes
// through the user's client, the right cache tags, and the deploy hook on
// exactly the four cases that change the set of published slugs.

const state = vi.hoisted(() => ({
  fake: null as ReturnType<
    typeof import("./helpers/fake-supabase").fakeSupabase
  > | null,
}));
const requireAdmin = vi.hoisted(() => vi.fn(async () => ({ id: "admin" })));
const updateTag = vi.hoisted(() => vi.fn());
const triggerDeploy = vi.hoisted(() => vi.fn(async () => "skipped" as string));

vi.mock("@/lib/auth/require-admin", () => ({ requireAdmin }));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabase: async () => state.fake!.client,
}));
vi.mock("next/cache", () => ({ updateTag, revalidateTag: vi.fn() }));
// The second, delayed refresh is covered by tests/unit/admin-refresh.test.ts.
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/admin/deploy-hook", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/admin/deploy-hook")>()),
  triggerDeploy,
}));

const actions = await import("@/app/(admin)/admin/projects/actions");

const ID = "6f1c0b9e-1c2d-4e3f-9a0b-1c2d3e4f5a6b";

function input(overrides: Record<string, unknown> = {}) {
  return {
    is_published: false,
    title: "  Test project ",
    slug: "test-project",
    tagline: "A tagline.",
    highlight: "",
    one_liner: "One line.",
    year: "2026",
    status: "live",
    stack: ["React", "React", "Supabase"],
    live_url: "",
    live_label: "",
    repo_url: "https://github.com/froches2025/test",
    repo_label: "Read the code",
    built_at: "",
    problem_md: "",
    role_md: "I built it.",
    approach_md: "",
    challenges_md: "",
    outcome_md: "",
    ...overrides,
  };
}

// The project as stored before the save.
function existing(
  row: { slug: string; is_published: boolean; is_featured?: boolean } | null,
) {
  return (handlers: Handlers = {}): Handlers => ({
    ...handlers,
    table: (call) => {
      if (
        call.op === "select" &&
        call.columns === "slug, is_published, is_featured"
      ) {
        return { data: row ? { is_featured: false, ...row } : null };
      }
      if (call.op === "insert" || call.op === "update")
        return { data: { id: ID } };
      return handlers.table?.(call) ?? { data: null };
    },
  });
}

function use(handlers: Handlers) {
  state.fake = fakeSupabase(handlers);
  return state.fake;
}

beforeEach(() => {
  vi.clearAllMocks();
  triggerDeploy.mockResolvedValue("skipped");
  requireAdmin.mockResolvedValue({ id: "admin" });
});

describe("saveProject", () => {
  it("checks the admin before anything else", async () => {
    const fake = use(existing(null)());
    requireAdmin.mockRejectedValueOnce(new Error("redirect:/admin/sign-in"));
    await expect(actions.saveProject(null, input())).rejects.toThrow(
      "redirect",
    );
    expect(fake.client.from).not.toHaveBeenCalled();
  });

  it("returns the approved message for each invalid field", async () => {
    use(existing(null)());
    const result = await actions.saveProject(
      null,
      input({
        title: " ",
        slug: "Not A Slug",
        tagline: "",
        one_liner: "",
        highlight: "x".repeat(121),
        year: "2014",
        live_url: "http://example.com",
        stack: Array.from({ length: 13 }, (_, n) => `Tag ${n}`),
      }),
    );
    expect(result).toEqual({
      ok: false,
      fieldErrors: {
        title: "Add a title.",
        slug: "Use lowercase letters, numbers and single hyphens.",
        tagline: "Add a tagline.",
        one_liner: "Add a description.",
        highlight: "Keep it to 120 characters.",
        year: "Use a year from 2015 to 2100.",
        live_url: "Use a link that starts with https://.",
        stack: "Up to 12 tags.",
      },
    });
  });

  it("refuses an id that is not a uuid", async () => {
    const fake = use(existing(null)());
    expect(await actions.saveProject("../x", input())).toEqual({
      ok: false,
      error: TOAST.saveFailed,
    });
    expect(fake.tableCalls).toEqual([]);
  });

  it("creates a draft with trimmed values and nulls, without touching the site", async () => {
    const fake = use(existing(null)());
    const result = await actions.saveProject(null, input());
    expect(result).toEqual({ ok: true, id: ID, message: TOAST.savedDraft });
    const insert = fake.tableCalls.find((call) => call.op === "insert");
    expect(insert?.values).toMatchObject({
      title: "Test project",
      year: 2026,
      highlight: null,
      live_url: null,
      repo_label: "Read the code",
      stack: ["React", "Supabase"],
      problem_md: null,
      role_md: "I built it.",
    });
    expect(updateTag).not.toHaveBeenCalled();
    expect(triggerDeploy).not.toHaveBeenCalled();
  });

  it.each([
    ["started", TOAST.rebuilding],
    ["failed", TOAST.rebuildFailed],
    ["skipped", TOAST.savedLive],
  ])(
    "a first publish refreshes the site and rebuilds (hook %s)",
    async (deploy, message) => {
      use(existing({ slug: "test-project", is_published: false })());
      triggerDeploy.mockResolvedValueOnce(deploy);
      const result = await actions.saveProject(
        ID,
        input({ is_published: true }),
      );
      expect(result).toEqual({ ok: true, id: ID, message });
      expect(updateTag.mock.calls.map(([tag]) => tag)).toEqual([
        "projects",
        "project:test-project",
      ]);
      expect(triggerDeploy).toHaveBeenCalledTimes(1);
    },
  );

  it("an edit that keeps a published slug refreshes by tag only", async () => {
    use(existing({ slug: "test-project", is_published: true })());
    const result = await actions.saveProject(ID, input({ is_published: true }));
    expect(result).toEqual({ ok: true, id: ID, message: TOAST.savedLive });
    expect(updateTag).toHaveBeenCalledWith("project:test-project");
    expect(triggerDeploy).not.toHaveBeenCalled();
  });

  it("a published slug change refreshes both slugs and rebuilds", async () => {
    use(existing({ slug: "old-name", is_published: true })());
    triggerDeploy.mockResolvedValueOnce("started");
    const result = await actions.saveProject(ID, input({ is_published: true }));
    expect(result).toMatchObject({ ok: true, message: TOAST.rebuilding });
    expect(updateTag.mock.calls.map(([tag]) => tag)).toEqual([
      "projects",
      "project:test-project",
      "project:old-name",
    ]);
    expect(triggerDeploy).toHaveBeenCalledTimes(1);
  });

  it("unpublishing a featured project takes it off home first, then rebuilds", async () => {
    const fake = use(
      existing({
        slug: "test-project",
        is_published: true,
        is_featured: true,
      })(),
    );
    triggerDeploy.mockResolvedValueOnce("started");
    const result = await actions.saveProject(
      ID,
      input({ is_published: false }),
    );
    expect(result).toMatchObject({ ok: true, message: TOAST.rebuilding });
    expect(fake.rpcCalls).toEqual([
      ["set_project_featured", { p_id: ID, p_featured: false }],
    ]);
    expect(updateTag).toHaveBeenCalledWith("projects");
  });

  it("a draft edit changes nothing public", async () => {
    use(existing({ slug: "test-project", is_published: false })());
    const result = await actions.saveProject(ID, input());
    expect(result).toEqual({ ok: true, id: ID, message: TOAST.savedDraft });
    expect(updateTag).not.toHaveBeenCalled();
    expect(triggerDeploy).not.toHaveBeenCalled();
  });

  it("explains a web address another project already uses", async () => {
    use({
      table: (call) =>
        call.op === "insert"
          ? {
              error: {
                code: "23505",
                message:
                  'duplicate key value violates unique constraint "projects_slug_key"',
              },
            }
          : { data: null },
    });
    expect(await actions.saveProject(null, input())).toEqual({
      ok: false,
      fieldErrors: {
        slug: "That web address is already used by another project.",
      },
    });
  });

  it("reports a database error without details", async () => {
    use({
      table: (call) =>
        call.op === "insert"
          ? { error: { message: "connection lost" } }
          : { data: null },
    });
    expect(await actions.saveProject(null, input())).toEqual({
      ok: false,
      error: TOAST.saveFailed,
    });
  });

  it("reports a project that no longer exists", async () => {
    use(existing(null)());
    expect(await actions.saveProject(ID, input())).toEqual({
      ok: false,
      error: TOAST.saveFailed,
    });
  });
});

describe("list actions", () => {
  it.each([
    ["moveProject", "move_project", { p_id: ID, p_up: true }],
    ["moveFeaturedProject", "move_featured_project", { p_id: ID, p_up: true }],
    [
      "setProjectFeatured",
      "set_project_featured",
      { p_id: ID, p_featured: true },
    ],
  ] as const)(
    "%s calls %s and refreshes the site",
    async (name, fn, params) => {
      const fake = use({});
      expect(await actions[name](ID, true)).toEqual({ ok: true });
      expect(requireAdmin).toHaveBeenCalled();
      expect(fake.rpcCalls).toEqual([[fn, params]]);
      expect(updateTag).toHaveBeenCalledWith("projects");
    },
  );

  it("refuses a bad id without calling the database", async () => {
    const fake = use({});
    expect(await actions.moveProject("nope", true)).toEqual({
      ok: false,
      error: TOAST.saveFailed,
    });
    expect(fake.rpcCalls).toEqual([]);
  });

  it("explains the featured limit", async () => {
    use({
      rpc: () => ({ error: { message: "At most 4 projects can be featured" } }),
    });
    expect(await actions.setProjectFeatured(ID, true)).toEqual({
      ok: false,
      error: "Only 4 projects can be featured. Remove a star first.",
    });
    expect(updateTag).not.toHaveBeenCalled();
  });

  it("reports any other error as a failed save", async () => {
    use({ rpc: () => ({ error: { message: "Admin only" } }) });
    expect(await actions.moveFeaturedProject(ID, false)).toEqual({
      ok: false,
      error: TOAST.saveFailed,
    });
  });

  it("stops when the admin check redirects", async () => {
    const fake = use({});
    requireAdmin.mockRejectedValueOnce(new Error("redirect:/admin/denied"));
    await expect(actions.setProjectFeatured(ID, true)).rejects.toThrow(
      "redirect",
    );
    expect(fake.rpcCalls).toEqual([]);
  });
});

describe("deleteProject", () => {
  const paths = [`${ID}/a.png`, `${ID}/b.png`];

  it("deletes a published project, its files, refreshes and rebuilds", async () => {
    const fake = use(
      existing({ slug: "test-project", is_published: true })({
        rpc: () => ({ data: paths }),
      }),
    );
    triggerDeploy.mockResolvedValueOnce("started");
    expect(await actions.deleteProject(ID)).toEqual({
      ok: true,
      message: TOAST.rebuilding,
    });
    expect(fake.rpcCalls).toEqual([["delete_project", { p_id: ID }]]);
    expect(fake.removed).toEqual([["project-images", paths]]);
    expect(updateTag).toHaveBeenCalledWith("project:test-project");
  });

  it("deletes a draft quietly", async () => {
    use(
      existing({ slug: "test-project", is_published: false })({
        rpc: () => ({ data: [] }),
      }),
    );
    expect(await actions.deleteProject(ID)).toEqual({
      ok: true,
      message: undefined,
    });
    expect(updateTag).not.toHaveBeenCalled();
    expect(triggerDeploy).not.toHaveBeenCalled();
  });

  it("says so when files could not be removed", async () => {
    use(
      existing({ slug: "test-project", is_published: true })({
        rpc: () => ({ data: paths }),
        remove: () => ({ error: { message: "storage down" } }),
      }),
    );
    expect(await actions.deleteProject(ID)).toEqual({
      ok: true,
      message: TOAST.deletedFilesLeft,
    });
  });

  it("reports a missing project or a database error", async () => {
    use(existing(null)());
    expect(await actions.deleteProject(ID)).toEqual({
      ok: false,
      error: TOAST.saveFailed,
    });
    use(
      existing({ slug: "x", is_published: false })({
        rpc: () => ({ error: { message: "boom" } }),
      }),
    );
    expect(await actions.deleteProject(ID)).toEqual({
      ok: false,
      error: TOAST.saveFailed,
    });
  });
});
