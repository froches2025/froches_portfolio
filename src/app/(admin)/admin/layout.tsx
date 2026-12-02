import type { Metadata } from "next";
import { MotionPreferenceProvider } from "@/components/motion/motion-preference";
import { SkipLink } from "@/components/public/skip-link";

// FR-5.2: never indexed (next.config.ts also sends X-Robots-Tag) and never
// cached. Every admin page reads the request (the session, or PerRequest)
// inside its own <Suspense>: a boundary here would sit above what a client
// navigation re-renders, so it would not count.
export const metadata: Metadata = {
  title: { template: "%s · Admin", default: "Admin" },
  robots: { index: false, follow: false },
  alternates: { canonical: null },
};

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
        {children}
      </div>
    </MotionPreferenceProvider>
  );
}
