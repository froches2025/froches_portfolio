import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AdminColumn } from "@/components/admin/admin-column";
import { ImagesEditor } from "@/components/admin/projects/images-editor";
import { getAdminProject } from "@/lib/admin/projects";
import { requireAdmin } from "@/lib/auth/require-admin";

export const metadata: Metadata = { title: "Images" };

export default function ImagesPage(
  props: PageProps<"/admin/projects/[id]/images">,
) {
  return (
    <AdminColumn>
      <Suspense fallback={null}>
        <ImagesContent {...props} />
      </Suspense>
    </AdminColumn>
  );
}

async function ImagesContent({
  params,
}: PageProps<"/admin/projects/[id]/images">) {
  await requireAdmin();
  const { id } = await params;
  const project = await getAdminProject(id);
  if (!project) notFound();
  return (
    <ImagesEditor
      projectId={project.id}
      title={project.title}
      images={project.project_images}
    />
  );
}
