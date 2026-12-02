import type { Metadata } from "next";
import { Suspense } from "react";
import { MotionPreferenceProvider } from "@/components/motion/motion-preference";
import { SkipLink } from "@/components/public/skip-link";

// FR-5.2: never indexed (next.config.ts also sends X-Robots-Tag) and never
// cached. Every admin page reads the request (session or connection()), so
// none is prerendered; the Suspense boundary lets them stream with Cache
// Components on.
export const metadata: Metadata = {
  title: { template: "%s · Admin", default: "Admin" },
  robots: { index: false, follow: false },
  alternates: { canonical: null },
};

// Admin pages may block a navigation: each one checks the request (session
// or connection()) before it has anything to show, by design (FR-5.2). This
// opts the admin, and only the admin, out of Cache Components' dev-time
// instant-navigation check (route-segment-config/instant.md); public pages
// keep it.
export const instant = false;

// Phone first (FR-6.7); on wide screens the same screens sit in a centred column.
export default function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  // Its own MotionPreferenceProvider marks low-power devices, so the CSS
  // press states switch off there too (src/styles/motion.css).
  return (
    <MotionPreferenceProvider>
      <div className="relative isolate mx-auto flex w-full max-w-[560px] flex-1 flex-col">
        <SkipLink />
        <Suspense fallback={null}>{children}</Suspense>
      </div>
    </MotionPreferenceProvider>
  );
}
