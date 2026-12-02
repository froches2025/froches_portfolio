import "server-only";
import type {
  CaseStudyProject,
  ProjectLink,
} from "@/components/public/case-study";
import { getAdminProject, listAdminProjects } from "./projects";

export type PreviewData = {
  saved: CaseStudyProject | null;
  previous: ProjectLink | null;
  next: ProjectLink | null;
};

// The saved version, and its neighbours as the public page would show them:
// the published projects in order, with this one in its place even while it
// is a draft.
export async function loadPreview(id: string): Promise<PreviewData | null> {
  const project = await getAdminProject(id);
  if (!project) return null;
  const rows = await listAdminProjects();
  const order = rows.filter((row) => row.is_published || row.id === project.id);
  const position = order.findIndex((row) => row.id === project.id);
  const link = (index: number) =>
    order[index]
      ? { slug: order[index].slug, title: order[index].title }
      : null;
  return {
    saved: project,
    previous: position > 0 ? link(position - 1) : null,
    next: link(position + 1),
  };
}
