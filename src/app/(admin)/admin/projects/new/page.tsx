import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminColumn } from "@/components/admin/admin-column";
import { ProjectEditor } from "@/components/admin/projects/project-editor";
import { requireAdmin } from "@/lib/auth/require-admin";

export const metadata: Metadata = { title: "New project" };

export default function NewProjectPage() {
  return (
    <AdminColumn>
      <Suspense fallback={null}>
        <NewProjectContent />
      </Suspense>
    </AdminColumn>
  );
}

async function NewProjectContent() {
  await requireAdmin();
  return <ProjectEditor project={null} />;
}
