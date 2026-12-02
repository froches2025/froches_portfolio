import type { Metadata } from "next";
import Link from "next/link";
import { AdminColumn } from "@/components/admin/admin-column";
import { Suspense } from "react";
import { PerRequest } from "@/components/admin/per-request";
import { AdminContours } from "@/components/admin/admin-contours";

export const metadata: Metadata = { title: "Sign in" };

// AdminSignIn (docs/design/source/admin). A plain form post, so it works
// without JavaScript; /auth/sign-in sends the browser on to GitHub (FR-5.1).
export default function SignInPage() {
  return (
    <AdminColumn>
      <main
        id="main"
        tabIndex={-1}
        className="relative flex min-h-dvh flex-col gap-5 px-6 pt-[120px] pb-[300px] outline-none"
      >
        {/* Rendered per request, never cached (FR-5.2). */}
        <Suspense fallback={null}>
          <PerRequest />
        </Suspense>
        <AdminContours />
        <p className="text-[17px] font-bold">Favour Michael</p>
        <h1 className="text-5xl leading-[1.02] font-extrabold tracking-[-0.04em]">
          Admin
        </h1>
        <p className="text-[17px] leading-normal text-muted">
          Edit projects, the About page and your resume. Changes go live on
          froches.tech within a minute.
        </p>
        <div className="mt-3 flex flex-col gap-3.5">
          <form method="post" action="/auth/sign-in">
            <button
              type="submit"
              className="mi-btn flex h-14 w-full cursor-pointer items-center justify-center gap-2.5 rounded-md bg-ink text-[17px] font-bold text-ground"
            >
              <svg
                aria-hidden="true"
                focusable="false"
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="currentColor"
              >
                <path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.9 1.52 2.34 1.08 2.91.83.09-.65.35-1.08.63-1.33-2.22-.25-4.55-1.11-4.55-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.02a9.6 9.6 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.38.2 2.4.1 2.65.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.85v2.75c0 .27.18.58.69.48A10 10 0 0 0 12 2z" />
              </svg>
              Sign in with GitHub
            </button>
          </form>
          <p className="text-sm leading-normal text-muted">
            Only the froches2025 GitHub account can sign in. You stay signed in
            for 7 days after your last visit.
          </p>
        </div>
        <Link
          href="/"
          className="mt-2 flex min-h-11 items-center self-start text-base font-semibold underline"
        >
          Back to the site
        </Link>
      </main>
    </AdminColumn>
  );
}
