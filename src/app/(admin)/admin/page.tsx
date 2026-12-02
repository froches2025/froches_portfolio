import { Suspense } from "react";
import { AdminHeader } from "@/components/admin/admin-header";
import { requireAdmin } from "@/lib/auth/require-admin";
import { signOut } from "./actions";

// AdminHome (docs/design/source/admin). The Work, About page and Resume
// sections arrive with the screens they link to (steps 8 and 9).
export default function AdminHomePage() {
  // The header is static, so it shows at once on a navigation; everything
  // after it waits for requireAdmin() and streams in.
  return (
    <>
      <AdminHeader title="Admin" />
      <main
        id="main"
        tabIndex={-1}
        className="flex flex-col gap-7 px-4 py-6 outline-none"
      >
        <Suspense fallback={null}>
          <AdminHomeContent />
        </Suspense>
      </main>
    </>
  );
}

async function AdminHomeContent() {
  await requireAdmin();

  return (
    <>
      <p className="text-[26px] font-extrabold tracking-[-0.02em]">
        Hi Favour.
      </p>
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
