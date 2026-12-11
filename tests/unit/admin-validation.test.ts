import { describe, expect, it } from "vitest";
import { TOAST, toastFromParam } from "@/lib/admin/messages";
import {
  imageListSchema,
  projectInputSchema,
  slugify,
  uploadRequestSchema,
} from "@/lib/validation/admin";

describe("slugify", () => {
  it.each([
    ["My Project 2", "my-project-2"],
    ["  Froches   Pepper Sauce! ", "froches-pepper-sauce"],
    ["Café Ünïcode", "cafe-unicode"],
    ["---", ""],
    ["x".repeat(90), "x".repeat(80)],
  ])("%j becomes %j", (title, slug) => {
    expect(slugify(title)).toBe(slug);
  });
});

describe("projectInputSchema limits match the database", () => {
  const valid = {
    is_published: true,
    title: "T",
    slug: "t",
    tagline: "T",
    highlight: "",
    one_liner: "T",
    year: 2026,
    status: "live",
    stack: [],
    live_url: "",
    live_label: "",
    repo_url: "",
    repo_label: "",
    built_at: "",
    problem_md: "",
    role_md: "",
    approach_md: "",
    challenges_md: "",
    outcome_md: "",
  };
  const message = (overrides: object) => {
    const result = projectInputSchema.safeParse({ ...valid, ...overrides });
    return result.success ? null : result.error.issues[0].message;
  };

  it("accepts the smallest valid project", () => {
    expect(message({})).toBeNull();
  });

  it.each([
    [{ title: "x".repeat(81) }, "Keep it to 80 characters."],
    [{ tagline: "x".repeat(81) }, "Keep it to 80 characters."],
    [{ one_liner: "x".repeat(201) }, "Keep it to 200 characters."],
    [{ live_label: "x".repeat(41) }, "Keep it to 40 characters."],
    [{ repo_label: "x".repeat(41) }, "Keep it to 40 characters."],
    [{ built_at: "x".repeat(81) }, "Keep it to 80 characters."],
    [{ outcome_md: "x".repeat(4001) }, "Keep it to 4000 characters."],
    [{ stack: ["x".repeat(31)] }, "Keep it to 30 characters."],
    [{ year: 2101 }, "Use a year from 2015 to 2100."],
    [{ year: "" }, "Use a year from 2015 to 2100."],
    [
      { slug: "double--hyphen" },
      "Use lowercase letters, numbers and single hyphens.",
    ],
    [
      { slug: "-leading" },
      "Use lowercase letters, numbers and single hyphens.",
    ],
    [{ repo_url: "github.com/x" }, "Use a link that starts with https://."],
  ])("%j is refused with %j", (overrides, expected) => {
    expect(message(overrides)).toBe(expected);
  });

  it("refuses an unknown status", () => {
    expect(message({ status: "secret" })).not.toBeNull();
  });
});

describe("image schemas", () => {
  it("accepts jpeg, png and webp up to 10 MB only", () => {
    expect(
      uploadRequestSchema.safeParse({
        type: "image/webp",
        size: 10 * 1024 * 1024,
      }).success,
    ).toBe(true);
    expect(
      uploadRequestSchema.safeParse({ type: "image/heic", size: 1 }).success,
    ).toBe(false);
  });

  it("requires alt text and positive sizes", () => {
    const base = {
      storage_path: "p/x.png",
      alt: "A",
      caption: "",
      width: 1,
      height: 1,
    };
    expect(imageListSchema.safeParse([base]).success).toBe(true);
    expect(imageListSchema.safeParse([{ ...base, width: 0 }]).success).toBe(
      false,
    );
    expect(
      imageListSchema.safeParse([{ ...base, alt: "x".repeat(201) }]).success,
    ).toBe(false);
    expect(
      imageListSchema.safeParse([{ ...base, id: "not-a-uuid" }]).success,
    ).toBe(false);
  });
});

describe("toastFromParam", () => {
  it("shows only known messages passed through the URL", () => {
    expect(toastFromParam(TOAST.rebuilding)).toEqual({
      kind: "saved",
      message: TOAST.rebuilding,
    });
    expect(toastFromParam([TOAST.savedDraft])).toEqual({
      kind: "saved",
      message: TOAST.savedDraft,
    });
    expect(toastFromParam("Images saved.")).toEqual({
      kind: "saved",
      message: "Images saved.",
    });
    expect(toastFromParam("You have been hacked")).toBeUndefined();
    expect(toastFromParam(TOAST.saveFailed)).toBeUndefined();
    expect(toastFromParam(undefined)).toBeUndefined();
  });
});
