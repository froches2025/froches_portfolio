import type { Metadata } from "next";
import { connection } from "next/server";
import { MotionPreferenceProvider } from "@/components/motion/motion-preference";
import { SkipLink } from "@/components/public/skip-link";

// FR-5.2: never indexed and never cached (next.config.ts also sends both
// headers). Pages still read the request (the session, or PerRequest) inside
// their own <Suspense>, so navigating between admin pages stays instant.
export const metadata: Metadata = {
  title: { template: "%s · Admin", default: "Admin" },
  robots: { index: false, follow: false },
  alternates: { canonical: null },
};

// The layout waits for the request before rendering anything, so no admin
// route has a static shell: Vercel served the old shell from its cache with
// "public, max-age=0, must-revalidate". instant = false allows this empty
// shell (route-segment-config/instant.md); navigations into the admin may
// block, which is the point. scripts/check-prerendered.mjs fails the build
// check if an admin route is ever prerendered again.
export const instant = false;

// Phone first (FR-6.7); on wide screens the same screens sit in a centred column.
export default async function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  await connection();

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
