import type { Metadata } from "next";
import Link from "next/link";
import { AdminColumn } from "@/components/admin/admin-column";
import { Suspense } from "react";
import { PerRequest } from "@/components/admin/per-request";

export const metadata: Metadata = { title: "Not allowed" };

const button =
  "mi-btn flex h-[52px] items-center justify-center gap-2 rounded-md px-5 text-[17px]";

// AdminDenied (docs/design/source/admin). By the time this renders, the proxy
// has already ended the other account's session (FR-5.1).
export default function DeniedPage() {
  return (
    <AdminColumn>
      <main
        id="main"
        tabIndex={-1}
        className="flex flex-col gap-5 px-6 pt-[120px] pb-12 outline-none"
      >
        {/* Rendered per request, never cached (FR-5.2). */}
        <Suspense fallback={null}>
          <PerRequest />
        </Suspense>
        <div className="flex size-14 items-center justify-center rounded-lg bg-danger-bg text-danger">
          <svg
            aria-hidden="true"
            focusable="false"
            width="26"
            height="26"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="5" y="11" width="14" height="10" rx="2" />
            <path d="M8 11V8a4 4 0 0 1 8 0v3" />
          </svg>
        </div>
        <h1 className="text-4xl leading-[1.1] font-extrabold tracking-[-0.03em]">
          This account can’t open the admin
        </h1>
        <p className="text-[17px] leading-[1.55] text-muted">
          The admin is for Favour only, so you’ve been signed out. Nothing was
          changed.
        </p>
        <div className="mt-2 flex flex-col gap-3">
          <Link
            href="/"
            className={`${button} bg-accent-fill font-bold text-on-accent`}
          >
            Back to the site
          </Link>
          <Link
            href="/admin/sign-in"
            className={`${button} border border-line font-semibold`}
          >
            Try another GitHub account
          </Link>
        </div>
      </main>
    </AdminColumn>
  );
}
