import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PreviewView } from "@/components/admin/projects/preview-view";
import { PublicShell } from "@/components/public/public-shell";
import { loadPreview } from "@/lib/admin/preview";
import { requireAdmin } from "@/lib/auth/require-admin";

export const metadata: Metadata = { title: "Preview" };

// Rendered per request like every admin page (no-store, noindex, never
// prerendered), inside the public shell so it looks exactly like the site.
export default function PreviewPage(
  props: PageProps<"/admin/projects/[id]/preview">,
) {
  return (
    <Suspense fallback={null}>
      <PreviewContent {...props} />
    </Suspense>
  );
}

async function PreviewContent({
  params,
}: PageProps<"/admin/projects/[id]/preview">) {
  await requireAdmin();
  const { id } = await params;
  const data = await loadPreview(id);
  if (!data) notFound();
  return (
    <PublicShell>
      <PreviewView projectId={id} {...data} />
    </PublicShell>
  );
}
