import "server-only";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";
import { projectSchema } from "@/lib/validation/content";

// Admin reads go through the signed-in user's client, so RLS and is_admin()
// decide what is returned (drafts included for Favour). Pages call
// requireAdmin() before any of these.

const ROW_COLUMNS =
  "id, slug, title, status, is_published, is_featured, featured_order, sort_order";

const adminRowSchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  title: z.string(),
  status: z.enum(["live", "in_development", "archived"]),
  is_published: z.boolean(),
  is_featured: z.boolean(),
  featured_order: z.number().int().nullable(),
  sort_order: z.number().int(),
});
export type AdminProjectRow = z.infer<typeof adminRowSchema>;

export async function listAdminProjects(): Promise<AdminProjectRow[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("projects")
    .select(ROW_COLUMNS)
    .order("sort_order");
  if (error) throw new Error(`Could not list projects: ${error.message}`);
  return z.array(adminRowSchema).parse(data);
}

const FULL_COLUMNS =
  "id, is_published, slug, title, one_liner, tagline, highlight, year, status, live_url, live_label, repo_url, repo_label, built_at, stack, problem_md, role_md, approach_md, challenges_md, outcome_md, is_featured, featured_order, sort_order, project_images(id, storage_path, alt, caption, width, height, sort_order)";

const adminImageSchema = z.object({
  id: z.uuid(),
  storage_path: z.string(),
  alt: z.string(),
  caption: z.string().nullable(),
  width: z.number().int(),
  height: z.number().int(),
  sort_order: z.number().int(),
});
export type AdminImage = z.infer<typeof adminImageSchema>;

// The public schema plus what only the admin needs. project_images keeps
// its ids here, so the images screen can update rows in place.
const adminProjectSchema = projectSchema.omit({ project_images: true }).extend({
  id: z.uuid(),
  is_published: z.boolean(),
  project_images: z
    .array(adminImageSchema)
    .default([])
    .transform((images) =>
      [...images].sort((a, b) => a.sort_order - b.sort_order),
    ),
});
export type AdminProject = z.infer<typeof adminProjectSchema>;

export async function getAdminProject(
  id: string,
): Promise<AdminProject | null> {
  if (!z.uuid().safeParse(id).success) return null;
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("projects")
    .select(FULL_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Could not read project: ${error.message}`);
  return data ? adminProjectSchema.parse(data) : null;
}

export function countProjects(rows: AdminProjectRow[]) {
  const published = rows.filter((row) => row.is_published).length;
  return { published, drafts: rows.length - published };
}
