"use client";

import { useEffect, useState } from "react";
import {
  CaseStudy,
  type CaseStudyProject,
  type ProjectLink,
} from "@/components/public/case-study";
import {
  openPreviewChannel,
  type PreviewForm,
  type PreviewMessage,
} from "./preview-channel";

// How long to wait for an open editor to answer before showing the saved
// version with a note.
const EDITOR_TIMEOUT_MS = 1500;

const text = (value: string) => (value.trim() === "" ? null : value);

function fromForm(
  form: PreviewForm,
  images: CaseStudyProject["project_images"],
): CaseStudyProject {
  return {
    slug: form.slug,
    title: form.title,
    tagline: form.tagline,
    status: form.status,
    built_at: text(form.built_at),
    live_url: text(form.live_url),
    live_label: text(form.live_label),
    repo_url: text(form.repo_url),
    repo_label: text(form.repo_label),
    stack: form.stack,
    problem_md: text(form.problem_md),
    role_md: text(form.role_md),
    approach_md: text(form.approach_md),
    challenges_md: text(form.challenges_md),
    outcome_md: text(form.outcome_md),
    project_images: images,
  };
}

// The admin preview (FR-6.1): the editor's unsaved form, rendered by the same
// CaseStudy component as the public page. The form arrives over a
// BroadcastChannel from the editor tab and is never sent anywhere else.
export function PreviewView({
  projectId,
  saved,
  previous,
  next,
}: {
  projectId: string | null;
  saved: CaseStudyProject | null;
  previous: ProjectLink | null;
  next: ProjectLink | null;
}) {
  const [form, setForm] = useState<PreviewForm | null>(null);
  const [editorGone, setEditorGone] = useState(false);

  useEffect(() => {
    // Without an answer (no editor open, or no BroadcastChannel), show the
    // saved version with a note.
    const timer = window.setTimeout(
      () => setEditorGone(true),
      EDITOR_TIMEOUT_MS,
    );
    const channel = openPreviewChannel(projectId);
    if (!channel) return () => window.clearTimeout(timer);
    channel.onmessage = (event: MessageEvent<PreviewMessage>) => {
      if (event.data.type === "state") {
        window.clearTimeout(timer);
        setForm(event.data.form);
        setEditorGone(false);
      } else if (event.data.type === "closed") {
        setForm(null);
        setEditorGone(true);
      }
    };
    channel.postMessage({ type: "request" } satisfies PreviewMessage);
    return () => {
      window.clearTimeout(timer);
      channel.close();
    };
  }, [projectId]);

  const images = saved?.project_images ?? [];
  const project = form ? fromForm(form, images) : saved;

  return (
    <>
      <div role="status" className="empty:hidden">
        {!form && editorGone ? (
          <p className="mx-auto mt-4 max-w-[760px] px-5 text-[15px] font-semibold text-muted lg:px-10">
            {saved
              ? "Showing the saved version. Open the editor to preview unsaved changes."
              : "Save this project once to preview it."}
          </p>
        ) : null}
      </div>
      {project ? (
        <CaseStudy project={project} previous={previous} next={next} />
      ) : null}
    </>
  );
}
