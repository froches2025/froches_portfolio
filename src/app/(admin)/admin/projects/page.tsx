import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AdminColumn } from "@/components/admin/admin-column";
import { AdminHeader, iconButton } from "@/components/admin/admin-header";
import { BackIcon } from "@/components/admin/icons";
import { ProjectList } from "@/components/admin/projects/project-list";
import { toastFromParam } from "@/lib/admin/messages";
import { listAdminProjects } from "@/lib/admin/projects";
import { requireAdmin } from "@/lib/auth/require-admin";

export const metadata: Metadata = { title: "Projects" };

// AdminProjects (docs/design/source/admin; FR-6.1, FR-6.3).
export default function ProjectsPage(props: PageProps<"/admin/projects">) {
  return (
    <AdminColumn>
      <AdminHeader
        title="Projects"
        start={
          <Link
            href="/admin"
            aria-label="Back to admin home"
            className={iconButton}
          >
            <BackIcon />
          </Link>
        }
      />
      <Suspense fallback={null}>
        <ProjectsContent {...props} />
      </Suspense>
    </AdminColumn>
  );
}

async function ProjectsContent({ searchParams }: PageProps<"/admin/projects">) {
  await requireAdmin();
  const rows = await listAdminProjects();
  const { notice } = await searchParams;
  return <ProjectList rows={rows} initialToast={toastFromParam(notice)} />;
}
