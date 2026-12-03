import Link from "next/link";
import { Suspense } from "react";
import { AdminColumn } from "@/components/admin/admin-column";
import { AdminHeader, ViewSiteLink } from "@/components/admin/admin-header";
import { ChevronRightIcon } from "@/components/admin/icons";
import { countProjects, listAdminProjects } from "@/lib/admin/projects";
import { requireAdmin } from "@/lib/auth/require-admin";
import { signOut } from "./actions";

// AdminHome (docs/design/source/admin). Sections appear with the screens they
// link to: Work (Projects) since step 8; About page and Resume in step 9.
export default function AdminHomePage() {
  // The header is static, so it shows at once on a navigation; everything
  // after it waits for requireAdmin() and streams in.
  return (
    <AdminColumn>
      <AdminHeader title="Admin" end={<ViewSiteLink />} />
      <main
        id="main"
        tabIndex={-1}
        className="flex flex-col gap-7 px-4 py-6 outline-none"
      >
        <Suspense fallback={null}>
          <AdminHomeContent />
        </Suspense>
      </main>
    </AdminColumn>
  );
}

async function AdminHomeContent() {
  await requireAdmin();
  const { published, drafts } = countProjects(await listAdminProjects());

  return (
    <>
      <p className="text-[26px] font-extrabold tracking-[-0.02em]">
        Hi Favour.
      </p>
      <section aria-labelledby="work-heading" className="flex flex-col gap-2.5">
        <h2 id="work-heading" className="text-[15px] font-bold text-muted">
          Work
        </h2>
        <div className="overflow-hidden rounded-[18px] border border-line bg-surface">
          <Link
            href="/admin/projects"
            className="mi-row flex min-h-16 items-center gap-3 px-4 py-3"
          >
            <span className="flex flex-1 flex-col gap-0.5">
              <span className="text-[17px] font-bold">Projects</span>
              <span className="text-sm text-muted">
                {published} published, {drafts}{" "}
                {drafts === 1 ? "draft" : "drafts"}
              </span>
            </span>
            <ChevronRightIcon className="text-muted" />
          </Link>
        </div>
      </section>
      <form action={signOut}>
        <button
          type="submit"
          className="mi-btn h-12 cursor-pointer px-1 text-base font-semibold underline"
        >
          Sign out
        </button>
      </form>
    </>
  );
}
