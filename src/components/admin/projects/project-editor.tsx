"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  deleteProject,
  saveProject,
} from "@/app/(admin)/admin/projects/actions";
import {
  dangerButton,
  iconButton,
  primaryButton,
  secondaryButton,
} from "@/components/admin/admin-header";
import { PublishBadge } from "@/components/admin/badge";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { Section, TextArea, TextField } from "@/components/admin/fields";
import {
  BackIcon,
  ChevronRightIcon,
  CloseIcon,
  EyeIcon,
  TrashIcon,
} from "@/components/admin/icons";
import { Toast, useToast, type ToastState } from "@/components/admin/toast";
import { GuardedLink, UnsavedGuard } from "@/components/admin/unsaved-guard";
import type { AdminProject } from "@/lib/admin/projects";
import { publicStorageUrl } from "@/lib/content/storage";
import { env } from "@/lib/env";
import { MAX_TAGS, slugify } from "@/lib/validation/admin";
import {
  openPreviewChannel,
  type PreviewForm,
  type PreviewMessage,
} from "./preview-channel";

export type EditorValues = PreviewForm & {
  is_published: boolean;
  highlight: string;
  one_liner: string;
  year: string;
};

const SITE_HOST = new URL(env.NEXT_PUBLIC_SITE_URL).host;

function initialValues(project: AdminProject | null): EditorValues {
  return {
    is_published: project?.is_published ?? false,
    title: project?.title ?? "",
    slug: project?.slug ?? "",
    tagline: project?.tagline ?? "",
    highlight: project?.highlight ?? "",
    one_liner: project?.one_liner ?? "",
    year: project ? String(project.year) : String(new Date().getFullYear()),
    status: project?.status ?? "in_development",
    stack: project?.stack ?? [],
    live_url: project?.live_url ?? "",
    live_label: project?.live_label ?? "",
    repo_url: project?.repo_url ?? "",
    repo_label: project?.repo_label ?? "",
    built_at: project?.built_at ?? "",
    problem_md: project?.problem_md ?? "",
    role_md: project?.role_md ?? "",
    approach_md: project?.approach_md ?? "",
    challenges_md: project?.challenges_md ?? "",
    outcome_md: project?.outcome_md ?? "",
  };
}

function previewForm(values: EditorValues): PreviewForm {
  return {
    title: values.title,
    slug: values.slug,
    tagline: values.tagline,
    status: values.status,
    built_at: values.built_at,
    live_url: values.live_url,
    live_label: values.live_label,
    repo_url: values.repo_url,
    repo_label: values.repo_label,
    stack: values.stack,
    problem_md: values.problem_md,
    role_md: values.role_md,
    approach_md: values.approach_md,
    challenges_md: values.challenges_md,
    outcome_md: values.outcome_md,
  };
}

const SECTIONS = [
  ["problem_md", "Problem", 3, "What was broken, and for whom?"],
  ["role_md", "My role", 2, undefined],
  ["approach_md", "Approach", 6, undefined],
  ["challenges_md", "Challenges", 3, "What was hard, and how you solved it"],
  ["outcome_md", "Outcome", 3, undefined],
] as const;

// AdminProjectEdit (docs/design/source/admin; FR-6.1, FR-6.4, FR-6.8).
export function ProjectEditor({
  project,
  initialToast,
}: {
  project: AdminProject | null;
  initialToast?: ToastState;
}) {
  const router = useRouter();
  const [baseline, setBaseline] = useState(() => initialValues(project));
  const [values, setValues] = useState(baseline);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [slugTouched, setSlugTouched] = useState(project !== null);
  const [tagDraft, setTagDraft] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, startSaving] = useTransition();
  const [toast, showToast] = useToast();
  const formRef = useRef<HTMLFormElement>(null);
  // Set when a save comes back with field errors; the effect below moves
  // focus once React has marked the fields (a transition can commit late).
  const focusFirstError = useRef(false);
  useEffect(() => {
    if (!focusFirstError.current) return;
    focusFirstError.current = false;
    formRef.current
      ?.querySelector<HTMLElement>('[aria-invalid="true"]')
      ?.focus();
  }, [errors]);

  const dirty = useMemo(
    () => JSON.stringify(values) !== JSON.stringify(baseline),
    [values, baseline],
  );
  const id = project?.id ?? null;
  const name = project?.title ?? (values.title.trim() || "New project");
  const images = project?.project_images ?? [];

  useEffect(() => {
    if (!initialToast) return;
    showToast(initialToast);
    // The toast came through the URL after creating the project; drop it so a
    // reload does not show it again.
    window.history.replaceState(null, "", window.location.pathname);
  }, [initialToast, showToast]);

  // Live form state for an open preview tab (browser only; see preview-channel).
  const valuesRef = useRef(values);
  useEffect(() => {
    valuesRef.current = values;
  }, [values]);
  const channelRef = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    const channel = openPreviewChannel(id);
    if (!channel) return;
    channelRef.current = channel;
    const send = (message: PreviewMessage) => channel.postMessage(message);
    channel.onmessage = (event: MessageEvent<PreviewMessage>) => {
      if (event.data.type === "request") {
        send({ type: "state", form: previewForm(valuesRef.current) });
      }
    };
    const close = () => send({ type: "closed" });
    window.addEventListener("pagehide", close);
    return () => {
      window.removeEventListener("pagehide", close);
      close();
      channel.close();
      channelRef.current = null;
    };
  }, [id]);
  useEffect(() => {
    channelRef.current?.postMessage({
      type: "state",
      form: previewForm(values),
    } satisfies PreviewMessage);
  }, [values]);

  function set<K extends keyof EditorValues>(key: K, value: EditorValues[K]) {
    setValues((current) => {
      const next = { ...current, [key]: value };
      if (key === "title" && !slugTouched) next.slug = slugify(String(value));
      return next;
    });
  }

  function addTag() {
    const tag = tagDraft.trim();
    if (!tag) return;
    if (values.stack.length >= MAX_TAGS) {
      setErrors((current) => ({ ...current, stack: "Up to 12 tags." }));
      return;
    }
    if (!values.stack.includes(tag)) set("stack", [...values.stack, tag]);
    setTagDraft("");
  }

  function save() {
    // Enter in a field submits the form too; with nothing changed it does
    // nothing, like the button.
    if (!dirty) return;
    showToast(null);
    startSaving(async () => {
      const result = await saveProject(id, values);
      if (!result.ok) {
        const fields: Record<string, string> = {};
        for (const [key, message] of Object.entries(result.fieldErrors ?? {})) {
          fields[key.split(".")[0]] ??= message;
        }
        setErrors(fields);
        if (result.error) showToast({ kind: "error", message: result.error });
        focusFirstError.current = Object.keys(fields).length > 0;
        return;
      }
      setErrors({});
      setBaseline(values);
      const message = result.message ?? "";
      if (!id) {
        router.replace(
          `/admin/projects/${result.id}?saved=${encodeURIComponent(message)}`,
        );
        return;
      }
      showToast({ kind: "saved", message });
      router.refresh();
    });
  }

  function remove() {
    if (!id) return;
    showToast(null);
    startSaving(async () => {
      const result = await deleteProject(id);
      if (!result.ok) {
        showToast({ kind: "error", message: result.error ?? "" });
        return;
      }
      setBaseline(values);
      router.replace(
        result.message
          ? `/admin/projects?notice=${encodeURIComponent(result.message)}`
          : "/admin/projects",
      );
    });
  }

  const count = images.length;
  const imageWords = `${count} ${count === 1 ? "image" : "images"}`;

  return (
    <UnsavedGuard dirty={dirty && !saving} name={name}>
      <header className="flex items-center gap-3 border-b border-line bg-ground px-4 py-3">
        <GuardedLink
          href="/admin/projects"
          aria-label="Back to projects"
          className={iconButton}
        >
          <BackIcon />
        </GuardedLink>
        <h1 className="flex-1 truncate text-xl font-bold tracking-[-0.01em]">
          {project?.title ?? "New project"}
        </h1>
        {project ? <PublishBadge published={project.is_published} /> : null}
      </header>

      <form
        ref={formRef}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <main
          id="main"
          tabIndex={-1}
          className="flex flex-col px-4 pt-1 pb-[190px] outline-none"
        >
          <Section title="Visibility">
            <div
              role="group"
              aria-label="Who can see this project"
              className="flex flex-col gap-1.5"
            >
              <span className="text-[15px] font-semibold">
                Who can see this project
              </span>
              <div className="flex gap-1 rounded-md border border-line bg-surface p-1">
                {(
                  [
                    [false, "Draft"],
                    [true, "Published"],
                  ] as const
                ).map(([published, label]) => (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={values.is_published === published}
                    onClick={() => set("is_published", published)}
                    className={`mi-btn h-11 flex-1 cursor-pointer rounded-[10px] text-[15px] ${
                      values.is_published === published
                        ? "bg-ink font-bold text-ground"
                        : "font-medium text-ink"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="text-[13px] text-muted">
                Drafts are hidden from the site, the sitemap and search.
              </p>
            </div>
          </Section>

          <Section title="Card">
            <TextField
              id="pe-title"
              label="Title"
              value={values.title}
              onChange={(event) => set("title", event.target.value)}
              error={errors.title}
            />
            <TextField
              id="pe-slug"
              label="Web address"
              value={values.slug}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              onChange={(event) => {
                setSlugTouched(true);
                set("slug", event.target.value);
              }}
              hint={`${SITE_HOST}/projects/${values.slug}. Changing it breaks links you have shared.`}
              error={errors.slug}
            />
            <TextField
              id="pe-tagline"
              label="Tagline"
              value={values.tagline}
              onChange={(event) => set("tagline", event.target.value)}
              max={80}
              error={errors.tagline}
            />
            <TextField
              id="pe-highlight"
              label="Highlight (optional)"
              value={values.highlight}
              onChange={(event) => set("highlight", event.target.value)}
              max={120}
              error={errors.highlight}
            />
            <TextArea
              id="pe-oneliner"
              label="Search and share description"
              rows={3}
              placeholder="One or two sentences about the project"
              value={values.one_liner}
              onChange={(event) => set("one_liner", event.target.value)}
              hint="Shows in Google results and link previews."
              max={200}
              error={errors.one_liner}
            />
            <div className="grid grid-cols-[1fr_1.4fr] gap-3">
              <TextField
                id="pe-year"
                label="Year"
                type="number"
                inputMode="numeric"
                value={values.year}
                onChange={(event) => set("year", event.target.value)}
                error={errors.year}
              />
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="pe-status"
                  className="text-[15px] font-semibold"
                >
                  Status
                </label>
                <select
                  id="pe-status"
                  value={values.status}
                  onChange={(event) =>
                    set("status", event.target.value as EditorValues["status"])
                  }
                  className="h-12 w-full rounded-sm border-[1.5px] border-line bg-surface px-3.5 text-base text-ink"
                >
                  <option value="live">Live</option>
                  <option value="in_development">In development</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor="pe-stack" className="text-[15px] font-semibold">
                Stack tags
              </label>
              {values.stack.length > 0 ? (
                <ul className="flex flex-wrap gap-2" aria-label="Stack tags">
                  {values.stack.map((tag) => (
                    <li
                      key={tag}
                      className="inline-flex h-9 items-center gap-0.5 rounded-full border border-line bg-surface pr-1 pl-3 text-[15px] font-medium"
                    >
                      {tag}
                      <button
                        type="button"
                        aria-label={`Remove ${tag}`}
                        onClick={() =>
                          set(
                            "stack",
                            values.stack.filter((item) => item !== tag),
                          )
                        }
                        className="flex size-8 cursor-pointer items-center justify-center rounded-full text-muted"
                      >
                        <CloseIcon />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className="flex gap-2">
                <input
                  id="pe-stack"
                  type="text"
                  placeholder="Add a technology"
                  value={tagDraft}
                  maxLength={30}
                  aria-describedby="pe-stack-d"
                  aria-invalid={errors.stack ? true : undefined}
                  onChange={(event) => setTagDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      addTag();
                    }
                  }}
                  className="h-12 w-full flex-1 rounded-sm border-[1.5px] border-line bg-surface px-3.5 text-base text-ink placeholder:text-muted aria-invalid:border-danger"
                />
                <button
                  type="button"
                  onClick={addTag}
                  className="mi-btn h-12 cursor-pointer rounded-sm border-[1.5px] border-ink px-4 text-base font-semibold"
                >
                  Add
                </button>
              </div>
              <p
                id="pe-stack-d"
                className={
                  errors.stack
                    ? "text-sm font-semibold text-danger"
                    : "text-[13px] text-muted"
                }
              >
                {errors.stack ??
                  "Real tools only, up to 12. They show on the card and the case study."}
              </p>
            </div>
          </Section>

          <Section title="Links">
            <TextField
              id="pe-live"
              label="Live link"
              type="url"
              inputMode="url"
              value={values.live_url}
              onChange={(event) => set("live_url", event.target.value)}
              error={errors.live_url}
            />
            <TextField
              id="pe-livelabel"
              label="Live link text"
              value={values.live_label}
              onChange={(event) => set("live_label", event.target.value)}
              hint="Leave empty for “Visit site”."
              error={errors.live_label}
            />
            <TextField
              id="pe-repo"
              label="Code link (optional)"
              type="url"
              inputMode="url"
              placeholder="https://github.com/froches2025/..."
              value={values.repo_url}
              onChange={(event) => set("repo_url", event.target.value)}
              error={errors.repo_url}
            />
            <TextField
              id="pe-repolabel"
              label="Code link text (optional)"
              value={values.repo_label}
              onChange={(event) => set("repo_label", event.target.value)}
              hint="Leave empty for “View code”."
              error={errors.repo_label}
            />
            <TextField
              id="pe-built"
              label="Built at (optional)"
              value={values.built_at}
              onChange={(event) => set("built_at", event.target.value)}
              error={errors.built_at}
            />
          </Section>

          <Section title="Case study">
            <p className="-mt-2 text-sm leading-normal text-muted">
              Empty sections stay hidden on the site. Leave a blank line between
              paragraphs.
            </p>
            {SECTIONS.map(([key, label, rows, placeholder]) => (
              <TextArea
                key={key}
                id={`pe-${key}`}
                label={label}
                rows={rows}
                placeholder={placeholder}
                value={values[key]}
                onChange={(event) => set(key, event.target.value)}
                error={errors[key]}
              />
            ))}
          </Section>

          {project ? (
            <Section title="Images">
              <GuardedLink
                href={`/admin/projects/${project.id}/images`}
                className="mi-row flex items-center gap-3.5 rounded-lg border border-line bg-surface px-4 py-3.5"
              >
                <span className="flex gap-1.5" aria-hidden="true">
                  {[0, 1, 2].map((slot) =>
                    images[slot] ? (
                      // Thumbnails only; the images screen has the alt text.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        key={slot}
                        src={publicStorageUrl(
                          "project-images",
                          images[slot].storage_path,
                        )}
                        alt=""
                        className="size-11 rounded-[10px] border border-line object-cover"
                      />
                    ) : (
                      <span
                        key={slot}
                        className="size-11 rounded-[10px] border-[1.5px] border-dashed border-line bg-ground"
                      />
                    ),
                  )}
                </span>
                <span className="flex flex-1 flex-col gap-0.5">
                  <span className="text-base font-bold">Images</span>
                  <span className="text-sm text-muted">
                    {count > 0 ? `${imageWords}, cover first` : imageWords}
                  </span>
                </span>
                <ChevronRightIcon className="text-muted" />
              </GuardedLink>
            </Section>
          ) : null}

          {project ? (
            <Section title="Delete">
              <p className="text-[15px] leading-normal text-muted">
                {count > 0
                  ? `Removes ${project.title}, its ${imageWords} and their files from the site for good.`
                  : `Removes ${project.title} from the site for good.`}
              </p>
              <button
                type="button"
                className={dangerButton}
                onClick={() => setConfirmDelete(true)}
              >
                <TrashIcon />
                Delete project
              </button>
            </Section>
          ) : null}
        </main>

        <div className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-surface">
          <div className="mx-auto flex max-w-[560px] flex-col gap-2.5 px-4 pt-3 pb-6">
            <Toast toast={toast} />
            {dirty ? (
              <p className="flex items-center gap-1.5 text-[13px] text-muted">
                <span
                  aria-hidden="true"
                  className="size-2 rounded-full bg-accent-fill"
                />
                {values.is_published
                  ? "Unsaved changes. Saving updates the live page within a minute."
                  : "Unsaved changes."}
              </p>
            ) : (
              <p id="pe-save-status" className="text-[13px] text-muted">
                No changes to save
              </p>
            )}
            <div className="flex gap-2.5">
              <Link
                href={`/admin/projects/${id ?? "new"}/preview`}
                target="_blank"
                rel="noopener"
                className={secondaryButton}
              >
                <EyeIcon />
                Preview
              </Link>
              {/* aria-disabled rather than disabled, so the button stays
                  focusable and its reason is read out. */}
              <button
                type="submit"
                disabled={saving}
                aria-disabled={!dirty || undefined}
                aria-describedby={dirty ? undefined : "pe-save-status"}
                className={`${primaryButton} flex-1`}
              >
                Save changes
              </button>
            </div>
          </div>
        </div>
      </form>

      {project ? (
        <ConfirmDialog
          open={confirmDelete}
          tone="danger"
          title={`Delete ${project.title}?`}
          description={
            count > 0
              ? `This removes the project, its ${imageWords} and their files from the site. You can’t undo it.`
              : "This removes the project from the site. You can’t undo it."
          }
          confirmLabel={`Delete ${project.title}`}
          cancelLabel="Cancel"
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => {
            setConfirmDelete(false);
            remove();
          }}
        />
      ) : null}
    </UnsavedGuard>
  );
}
