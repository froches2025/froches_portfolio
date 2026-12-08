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
  // Next.js keeps visited pages alive (React Activity) and restores their
  // state; the key makes a changed image list start fresh, with every id.
  const savedList = project.project_images
    .map((image) => `${image.id}:${image.storage_path}`)
    .join(",");
  return (
    <ImagesEditor
      key={savedList}
      projectId={project.id}
      title={project.title}
      images={project.project_images}
    />
  );
}
