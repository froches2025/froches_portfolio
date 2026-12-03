import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CaseStudy } from "@/components/public/case-study";
import {
  getProjectBySlug,
  getProjectSlugs,
  getPublishedProjects,
} from "@/lib/content/queries";
import { pageMetadata } from "@/lib/seo/metadata";

// The complete page must come from static output. For a slug that was not
// prerendered, Next.js waits for the page instead of streaming a fallback
// shell, so notFound() can still answer with a real 404.
export const ensureStatic = "navigation";

export async function generateStaticParams() {
  const slugs = await getProjectSlugs();
  return slugs.map((slug) => ({ slug }));
}

// Unknown slugs stop here, against the cached slug list, before any project
// query: random URLs never reach Supabase (NFR-4). Drafts are not in the list
// (RLS hides them), so they are 404 too (FR-2.5).
async function loadProject(slug: string) {
  const slugs = await getProjectSlugs();
  if (!slugs.includes(slug)) notFound();
  const project = await getProjectBySlug(slug);
  if (!project) notFound();
  return project;
}

export async function generateMetadata({
  params,
}: PageProps<"/projects/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const slugs = await getProjectSlugs();
  if (!slugs.includes(slug)) return {};
  const project = await getProjectBySlug(slug);
  if (!project) return {};
  return pageMetadata({
    title: project.title,
    description: project.one_liner,
    path: `/projects/${project.slug}`,
    image: {
      url: `/projects/${project.slug}/share.png`,
      alt: `${project.title}: case study by Favour Michael`,
    },
  });
}

// Case study (designs 05 and 06; FR-2.3 to 2.6).
export default async function CaseStudyPage({
  params,
}: PageProps<"/projects/[slug]">) {
  const { slug } = await params;
  const project = await loadProject(slug);
  const projects = await getPublishedProjects();
  const position = projects.findIndex((item) => item.slug === project.slug);
  const previous = position > 0 ? projects[position - 1] : null;
  const next = position < projects.length - 1 ? projects[position + 1] : null;

  return <CaseStudy project={project} previous={previous} next={next} />;
}
