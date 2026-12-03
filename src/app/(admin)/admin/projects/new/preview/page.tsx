import type { Metadata } from "next";
import { Suspense } from "react";
import { PreviewView } from "@/components/admin/projects/preview-view";
import { PublicShell } from "@/components/public/public-shell";
import { requireAdmin } from "@/lib/auth/require-admin";

export const metadata: Metadata = { title: "Preview" };

// Preview of a project that has never been saved: only the open editor can
// supply it, so there is no saved fallback.
export default function NewProjectPreviewPage() {
  return (
    <Suspense fallback={null}>
      <NewPreviewContent />
    </Suspense>
  );
}

async function NewPreviewContent() {
  await requireAdmin();
  return (
    <PublicShell>
      <PreviewView projectId={null} saved={null} previous={null} next={null} />
    </PublicShell>
  );
}
