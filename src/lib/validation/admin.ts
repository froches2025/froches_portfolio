import { z } from "zod";
import { projectStatusSchema } from "./content";

// What the admin may write (FR-6.1, FR-6.2). Every limit mirrors a CHECK
// constraint in supabase/migrations, so the form, the server action and the
// database agree. Messages are the copy Favour approved on 3 Dec 2026.

export const MESSAGES = {
  title: "Add a title.",
  tagline: "Add a tagline.",
  description: "Add a description.",
  slug: "Use lowercase letters, numbers and single hyphens.",
  slugTaken: "That web address is already used by another project.",
  year: "Use a year from 2015 to 2100.",
  https: "Use a link that starts with https://.",
  tags: "Up to 12 tags.",
  alt: "Describe the image before saving.",
  tooLong: (max: number) => `Keep it to ${max} characters.`,
} as const;

export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const MAX_TAGS = 12;

// Form fields arrive as strings; empty or blank optional text is stored as null.
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, MESSAGES.tooLong(max))
    .transform((value) => (value === "" ? null : value));

const requiredText = (max: number, empty: string) =>
  z.string().trim().min(1, empty).max(max, MESSAGES.tooLong(max));

const optionalHttps = z
  .string()
  .trim()
  .refine(
    (value) => value === "" || /^https:\/\/\S+$/.test(value),
    MESSAGES.https,
  )
  .transform((value) => (value === "" ? null : value));

export const projectInputSchema = z.object({
  is_published: z.boolean(),
  title: requiredText(80, MESSAGES.title),
  slug: z
    .string()
    .trim()
    .max(80, MESSAGES.tooLong(80))
    .regex(SLUG_PATTERN, MESSAGES.slug),
  tagline: requiredText(80, MESSAGES.tagline),
  highlight: optionalText(120),
  one_liner: requiredText(200, MESSAGES.description),
  year: z.coerce
    .number({ error: MESSAGES.year })
    .int(MESSAGES.year)
    .min(2015, MESSAGES.year)
    .max(2100, MESSAGES.year),
  status: projectStatusSchema,
  stack: z
    .array(z.string().trim().min(1).max(30, MESSAGES.tooLong(30)))
    .max(MAX_TAGS, MESSAGES.tags)
    .transform((tags) => [...new Set(tags)]),
  live_url: optionalHttps,
  live_label: optionalText(40),
  repo_url: optionalHttps,
  repo_label: optionalText(40),
  built_at: optionalText(80),
  problem_md: optionalText(4000),
  role_md: optionalText(4000),
  approach_md: optionalText(4000),
  challenges_md: optionalText(4000),
  outcome_md: optionalText(4000),
});
export type ProjectInput = z.input<typeof projectInputSchema>;
export type ProjectValues = z.output<typeof projectInputSchema>;

export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
// The project-images bucket's own limit, which stays the final check.
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export const uploadRequestSchema = z.object({
  type: z.enum(IMAGE_TYPES),
  size: z.number().int().positive().max(MAX_IMAGE_BYTES),
});

export const imageItemSchema = z.object({
  id: z.uuid().optional(),
  storage_path: z.string().min(1).max(500),
  alt: requiredText(200, MESSAGES.alt),
  caption: optionalText(200),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});
export type ImageItem = z.input<typeof imageItemSchema>;

export const imageListSchema = z.array(imageItemSchema).max(50);

// Field name to first message, for showing next to each input.
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".");
    errors[key] ??= issue.message;
  }
  return errors;
}

// "My Project 2" -> "my-project-2", for a new project's web address.
export function slugify(title: string): string {
  return title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/, "");
}
