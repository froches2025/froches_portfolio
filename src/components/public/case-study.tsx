import Link from "next/link";
import { Entrance } from "@/components/motion/entrance";
import { Gallery } from "@/components/public/gallery";
import { SiteLink } from "@/components/public/site-link";
import { paragraphs, statusLabel } from "@/lib/content/format";
import { publicStorageUrl } from "@/lib/content/storage";
import type { Project } from "@/lib/validation/content";

// The case study itself (designs 05 and 06; FR-2.3 to 2.6), shared by the
// public page and the admin preview so the preview is exactly what visitors
// will see. Pure: no data fetching, safe on the server and in the browser.

export type CaseStudyProject = Pick<
  Project,
  | "slug"
  | "title"
  | "tagline"
  | "status"
  | "built_at"
  | "live_url"
  | "live_label"
  | "repo_url"
  | "repo_label"
  | "stack"
  | "problem_md"
  | "role_md"
  | "approach_md"
  | "challenges_md"
  | "outcome_md"
  | "project_images"
>;

export type ProjectLink = { slug: string; title: string };

const SECTIONS = [
  ["problem_md", "Problem"],
  ["role_md", "My role"],
  ["approach_md", "Approach"],
  ["challenges_md", "Challenges"],
  ["outcome_md", "Outcome"],
] as const;

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="border-t border-line pt-5">
      <h2 className="mb-2.5 text-[22px] font-bold">{title}</h2>
      {children}
    </section>
  );
}

// Empty sections are not rendered.
export function CaseStudy({
  project,
  previous,
  next,
}: {
  project: CaseStudyProject;
  previous: ProjectLink | null;
  next: ProjectLink | null;
}) {
  const textSections = SECTIONS.flatMap(([field, title]) => {
    const text = project[field];
    return text ? [{ field, title, text }] : [];
  });

  const slides = project.project_images.map((image) => ({
    src: publicStorageUrl("project-images", image.storage_path),
    alt: image.alt,
    caption: image.caption,
    width: image.width,
    height: image.height,
  }));

  const stackSection =
    project.stack.length > 0 ? (
      <Section key="stack" title="Stack">
        <ul className="flex flex-wrap gap-2" aria-label="Stack">
          {project.stack.map((tag) => (
            <li
              key={tag}
              className="mi-chip rounded-full border border-line px-2.5 py-[5px] text-[13px] font-medium text-muted"
            >
              {tag}
            </li>
          ))}
        </ul>
      </Section>
    ) : null;

  // Text sections in order, with Stack placed after Approach as in the design
  // (or last when there is no Approach).
  const body: React.ReactNode[] = [];
  for (const section of textSections) {
    body.push(
      <Section key={section.field} title={section.title}>
        <div className="flex flex-col gap-3 text-[17px] leading-[1.6]">
          {paragraphs(section.text).map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>
      </Section>,
    );
    if (section.field === "approach_md") body.push(stackSection);
  }
  if (!textSections.some((section) => section.field === "approach_md"))
    body.push(stackSection);

  return (
    <article className="mx-auto w-full max-w-[760px] px-5 pt-4 pb-6 lg:px-10 lg:pt-10">
      <Link
        href="/projects"
        className="mi-link inline-block py-2.5 text-base font-semibold text-muted"
      >
        All projects
      </Link>
      <Entrance>
        <h1 className="mt-2 text-5xl font-extrabold tracking-[-0.04em] lg:text-[64px]">
          {project.title}
        </h1>
      </Entrance>
      <Entrance order={1}>
        <p className="mt-3 text-[19px] leading-[1.45]">{project.tagline}</p>
      </Entrance>
      <Entrance order={2}>
        <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3">
          <div>
            <dt className="text-sm text-muted">Status</dt>
            <dd className="mt-0.5 text-base font-semibold">
              {statusLabel(project.status)}
            </dd>
          </div>
          {project.built_at ? (
            <div>
              <dt className="text-sm text-muted">Built at</dt>
              <dd className="mt-0.5 text-base font-semibold">
                {project.built_at}
              </dd>
            </div>
          ) : null}
        </dl>
      </Entrance>
      {project.live_url || project.repo_url ? (
        <Entrance order={3} className="mt-6 flex flex-col gap-3 sm:flex-row">
          {project.live_url ? (
            <SiteLink
              href={project.live_url}
              className="mi-btn flex h-[52px] items-center justify-center gap-2 rounded-[14px] bg-accent-fill px-6 text-[17px] font-bold text-on-accent"
            >
              {project.live_label ?? "Visit site"}
            </SiteLink>
          ) : null}
          {project.repo_url ? (
            <SiteLink
              href={project.repo_url}
              className="mi-btn flex h-[52px] items-center justify-center gap-2 rounded-[14px] border-[1.5px] border-ink px-6 text-[17px] font-semibold"
            >
              {project.repo_label ?? "View code"}
            </SiteLink>
          ) : null}
        </Entrance>
      ) : null}

      {slides.length > 0 ? (
        <Gallery title={project.title} slides={slides} />
      ) : null}

      <div className="mt-10 flex flex-col gap-8">{body}</div>

      {previous || next ? (
        <nav
          aria-label="More projects"
          className="mt-10 grid gap-6 border-t border-line pt-5 sm:grid-cols-2"
        >
          {previous ? (
            <div className="flex flex-col gap-1">
              <span className="text-sm text-muted">Previous project</span>
              <Link
                href={`/projects/${previous.slug}`}
                className="mi-link self-start text-2xl font-bold tracking-[-0.02em]"
              >
                {previous.title}
              </Link>
            </div>
          ) : null}
          {next ? (
            <div className="flex flex-col gap-1 sm:col-start-2 sm:text-right">
              <span className="text-sm text-muted">Next project</span>
              <Link
                href={`/projects/${next.slug}`}
                className="mi-link text-2xl font-bold tracking-[-0.02em] sm:self-end"
              >
                {next.title}
              </Link>
            </div>
          ) : null}
        </nav>
      ) : null}
    </article>
  );
}
