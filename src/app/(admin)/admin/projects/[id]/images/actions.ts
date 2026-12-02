"use server";

import { randomUUID } from "node:crypto";
import { updateTag } from "next/cache";
import { z } from "zod";
import { TOAST, type ActionResult } from "@/lib/admin/messages";
import { requireAdmin } from "@/lib/auth/require-admin";
import { TAGS } from "@/lib/content/tags";
import { createServerSupabase } from "@/lib/supabase/server";
import {
  fieldErrors,
  imageListSchema,
  uploadRequestSchema,
} from "@/lib/validation/admin";

// Project images (FR-6.2). Files never pass through a Vercel function: the
// browser compresses them and uploads straight to Storage with a signed URL
// made here, after requireAdmin(). The project-images bucket's own type and
// size limits stay the final check.

const BUCKET = "project-images";
const idSchema = z.uuid();
const EXTENSIONS = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
} as const;

export async function createImageUpload(
  projectId: string,
  file: { type: string; size: number },
): Promise<ActionResult<{ path: string; signedUrl: string }>> {
  await requireAdmin();
  const request = uploadRequestSchema.safeParse(file);
  if (!idSchema.safeParse(projectId).success || !request.success) {
    return { ok: false, error: TOAST.saveFailed };
  }
  try {
    const supabase = await createServerSupabase();
    const { data: project, error: readError } = await supabase
      .from("projects")
      .select("id")
      .eq("id", projectId)
      .maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!project) return { ok: false, error: TOAST.saveFailed };

    // Every file lives under its project's folder; save_project_images only
    // accepts paths there.
    const path = `${projectId}/${randomUUID()}.${EXTENSIONS[request.data.type]}`;
    const { data, error } = await supabase.storage
      .from(BUCKET)
      .createSignedUploadUrl(path);
    if (error) throw new Error(error.message);
    return { ok: true, path: data.path, signedUrl: data.signedUrl };
  } catch (error) {
    console.error(`createImageUpload failed: ${(error as Error).message}`);
    return { ok: false, error: TOAST.saveFailed };
  }
}

export async function saveProjectImages(
  projectId: string,
  images: unknown,
): Promise<ActionResult> {
  await requireAdmin();
  if (!idSchema.safeParse(projectId).success) {
    return { ok: false, error: TOAST.saveFailed };
  }
  const parsed = imageListSchema.safeParse(images);
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrors(parsed.error) };
  }

  try {
    const supabase = await createServerSupabase();
    const { data: project, error: readError } = await supabase
      .from("projects")
      .select("slug, is_published")
      .eq("id", projectId)
      .maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!project) return { ok: false, error: TOAST.saveFailed };

    const { data: unused, error } = await supabase.rpc("save_project_images", {
      p_project_id: projectId,
      p_images: parsed.data,
    });
    if (error) throw new Error(error.message);

    // Replaced and deleted files. The rows no longer point at them, so a
    // failure here only leaves unused files behind.
    const files = (unused as string[] | null) ?? [];
    if (files.length > 0) {
      const removal = await supabase.storage.from(BUCKET).remove(files);
      if (removal.error) {
        console.error(
          `saveProjectImages: files left in Storage: ${files.join(", ")} (${removal.error.message})`,
        );
      }
    }

    if (project.is_published) {
      updateTag(TAGS.projects);
      updateTag(TAGS.project(project.slug));
      return { ok: true, message: TOAST.savedLive };
    }
    return { ok: true, message: TOAST.savedDraft };
  } catch (error) {
    console.error(`saveProjectImages failed: ${(error as Error).message}`);
    return { ok: false, error: TOAST.saveFailed };
  }
}

// Best effort, when Favour leaves the images screen without saving: removes
// files she uploaded there that no image row uses. Only paths under this
// project are touched.
export async function discardUploads(
  projectId: string,
  paths: string[],
): Promise<ActionResult> {
  await requireAdmin();
  const input = z
    .object({ projectId: idSchema, paths: z.array(z.string().min(1)).max(50) })
    .safeParse({ projectId, paths });
  if (!input.success) return { ok: false };

  const prefix = `${input.data.projectId}/`;
  const candidates = input.data.paths.filter(
    (path) =>
      path.startsWith(prefix) && !path.slice(prefix.length).includes("/"),
  );
  if (candidates.length === 0) return { ok: true };

  try {
    const supabase = await createServerSupabase();
    const { data: used, error } = await supabase
      .from("project_images")
      .select("storage_path")
      .in("storage_path", candidates);
    if (error) throw new Error(error.message);
    const inUse = new Set((used ?? []).map((row) => row.storage_path));
    const unused = candidates.filter((path) => !inUse.has(path));
    if (unused.length > 0) {
      const removal = await supabase.storage.from(BUCKET).remove(unused);
      if (removal.error) throw new Error(removal.error.message);
    }
    return { ok: true };
  } catch (error) {
    console.error(`discardUploads failed: ${(error as Error).message}`);
    return { ok: false };
  }
}
