"use server";

import { updateTag } from "next/cache";
import { z } from "zod";
import {
  needsDeploy,
  triggerDeploy,
  type PublishedState,
} from "@/lib/admin/deploy-hook";
import { TOAST, type ActionResult } from "@/lib/admin/messages";
import { requireAdmin } from "@/lib/auth/require-admin";
import { TAGS } from "@/lib/content/tags";
import { createServerSupabase } from "@/lib/supabase/server";
import {
  fieldErrors,
  MESSAGES,
  projectInputSchema,
} from "@/lib/validation/admin";

// Project actions (FR-6.1, FR-6.3, FR-6.4). Each one checks the admin first,
// validates its input, and writes through the signed-in user's client, so
// RLS and is_admin() apply in the database too. No service key.

const idSchema = z.uuid();

type Supabase = Awaited<ReturnType<typeof createServerSupabase>>;

// Public pages read published projects through these tags; updateTag expires
// them now, so the next visit renders fresh content.
function refreshPublic(...slugs: (string | null | undefined)[]) {
  updateTag(TAGS.projects);
  for (const slug of new Set(slugs)) {
    if (slug) updateTag(TAGS.project(slug));
  }
}

async function readState(
  supabase: Supabase,
  id: string,
): Promise<(PublishedState & { featured: boolean }) | null> {
  const { data, error } = await supabase
    .from("projects")
    .select("slug, is_published, is_featured")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  return {
    slug: data.slug,
    published: data.is_published,
    featured: data.is_featured,
  };
}

// The toast after a save, delete or publish change (copy approved 3 Dec 2026).
async function afterChange(
  before: PublishedState | null,
  after: PublishedState | null,
  reason: string,
): Promise<string> {
  if (needsDeploy(before, after)) {
    const deploy = await triggerDeploy(reason);
    if (deploy === "failed") return TOAST.rebuildFailed;
    if (deploy === "started") return TOAST.rebuilding;
  }
  return after?.published ? TOAST.savedLive : TOAST.savedDraft;
}

function isFeaturedLimit(message: string | undefined) {
  return Boolean(message?.includes("At most 4 projects can be featured"));
}

export async function saveProject(
  id: string | null,
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  await requireAdmin();
  if (id !== null && !idSchema.safeParse(id).success) {
    return { ok: false, error: TOAST.saveFailed };
  }
  const parsed = projectInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrors(parsed.error) };
  }
  const values = parsed.data;

  try {
    const supabase = await createServerSupabase();
    const before = id ? await readState(supabase, id) : null;
    if (id && !before) return { ok: false, error: TOAST.saveFailed };

    // A draft cannot be on home (projects_featured_needs_published), so an
    // unpublish takes it off first and closes the featured gap.
    if (id && before?.featured && !values.is_published) {
      const { error } = await supabase.rpc("set_project_featured", {
        p_id: id,
        p_featured: false,
      });
      if (error) throw new Error(error.message);
    }

    const write = id
      ? supabase.from("projects").update(values).eq("id", id)
      : supabase.from("projects").insert(values);
    const { data, error } = await write.select("id").single();
    if (error) {
      if (
        error.code === "23505" &&
        error.message.includes("projects_slug_key")
      ) {
        return { ok: false, fieldErrors: { slug: MESSAGES.slugTaken } };
      }
      throw new Error(error.message);
    }

    const after = { slug: values.slug, published: values.is_published };
    if (before?.published || after.published) {
      refreshPublic(after.slug, before?.slug);
    }
    const message = await afterChange(before, after, `save ${after.slug}`);
    return { ok: true, id: data.id, message };
  } catch (error) {
    console.error(`saveProject failed: ${(error as Error).message}`);
    return { ok: false, error: TOAST.saveFailed };
  }
}

async function runListAction(
  fn: "move_project" | "move_featured_project" | "set_project_featured",
  params: Record<string, unknown>,
): Promise<ActionResult> {
  try {
    const supabase = await createServerSupabase();
    const { error } = await supabase.rpc(fn, params);
    if (error) {
      if (isFeaturedLimit(error.message)) {
        return { ok: false, error: TOAST.featuredLimit };
      }
      throw new Error(error.message);
    }
    // Orders show on home and the Projects page.
    refreshPublic();
    return { ok: true };
  } catch (error) {
    console.error(`${fn} failed: ${(error as Error).message}`);
    return { ok: false, error: TOAST.saveFailed };
  }
}

const moveSchema = z.object({ id: idSchema, up: z.boolean() });
const featureSchema = z.object({ id: idSchema, featured: z.boolean() });

export async function moveProject(
  id: string,
  up: boolean,
): Promise<ActionResult> {
  await requireAdmin();
  const input = moveSchema.safeParse({ id, up });
  if (!input.success) return { ok: false, error: TOAST.saveFailed };
  return runListAction("move_project", {
    p_id: input.data.id,
    p_up: input.data.up,
  });
}

export async function moveFeaturedProject(
  id: string,
  up: boolean,
): Promise<ActionResult> {
  await requireAdmin();
  const input = moveSchema.safeParse({ id, up });
  if (!input.success) return { ok: false, error: TOAST.saveFailed };
  return runListAction("move_featured_project", {
    p_id: input.data.id,
    p_up: input.data.up,
  });
}

export async function setProjectFeatured(
  id: string,
  featured: boolean,
): Promise<ActionResult> {
  await requireAdmin();
  const input = featureSchema.safeParse({ id, featured });
  if (!input.success) return { ok: false, error: TOAST.saveFailed };
  return runListAction("set_project_featured", {
    p_id: input.data.id,
    p_featured: input.data.featured,
  });
}

export async function deleteProject(id: string): Promise<ActionResult> {
  await requireAdmin();
  if (!idSchema.safeParse(id).success)
    return { ok: false, error: TOAST.saveFailed };

  try {
    const supabase = await createServerSupabase();
    const before = await readState(supabase, id);
    if (!before) return { ok: false, error: TOAST.saveFailed };

    const { data: paths, error } = await supabase.rpc("delete_project", {
      p_id: id,
    });
    if (error) throw new Error(error.message);

    let message: string | undefined;
    // The rows are already gone, so a Storage failure only leaves unused files.
    const files = (paths as string[] | null) ?? [];
    if (files.length > 0) {
      const removal = await supabase.storage
        .from("project-images")
        .remove(files);
      if (removal.error) {
        console.error(
          `deleteProject: files left in Storage: ${files.join(", ")} (${removal.error.message})`,
        );
        message = TOAST.deletedFilesLeft;
      }
    }

    if (before.published) {
      refreshPublic(before.slug);
      const deployMessage = await afterChange(
        before,
        null,
        `delete ${before.slug}`,
      );
      // The file warning matters more than the rebuild note.
      message ??=
        deployMessage === TOAST.savedDraft ? undefined : deployMessage;
    }
    return { ok: true, message };
  } catch (error) {
    console.error(`deleteProject failed: ${(error as Error).message}`);
    return { ok: false, error: TOAST.saveFailed };
  }
}
