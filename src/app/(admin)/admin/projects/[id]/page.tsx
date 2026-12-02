import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AdminColumn } from "@/components/admin/admin-column";
import { ProjectEditor } from "@/components/admin/projects/project-editor";
import { toastFromParam } from "@/lib/admin/messages";
import { getAdminProject } from "@/lib/admin/projects";
import { requireAdmin } from "@/lib/auth/require-admin";

export const metadata: Metadata = { title: "Edit project" };

export default function EditProjectPage(
  props: PageProps<"/admin/projects/[id]">,
) {
  return (
    <AdminColumn>
      <Suspense fallback={null}>
        <EditProjectContent {...props} />
      </Suspense>
    </AdminColumn>
  );
}

async function EditProjectContent({
  params,
  searchParams,
}: PageProps<"/admin/projects/[id]">) {
  await requireAdmin();
  const { id } = await params;
  const project = await getAdminProject(id);
  if (!project) notFound();
  const { saved } = await searchParams;
  return (
    <ProjectEditor project={project} initialToast={toastFromParam(saved)} />
  );
}
