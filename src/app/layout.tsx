import type { Metadata } from "next";
import { env } from "@/lib/env";
import { pageMetadata, SITE_NAME } from "@/lib/seo/metadata";
import { schibsted } from "./fonts";
import "./globals.css";

const DESCRIPTION =
  "Favour Michael is a software engineer in Kigali, Rwanda, who builds and ships AI-powered products for African users.";

// FR-10.1. metadataBase makes canonicals and share-image URLs absolute; it is
// https://froches.tech in production (technical-design section 6).
export const metadata: Metadata = {
  metadataBase: new URL(env.NEXT_PUBLIC_SITE_URL),
  // The image comes from ./opengraph-image.tsx in this same folder.
  ...pageMetadata({ description: DESCRIPTION, path: "/", image: "file" }),
  title: { template: `%s · ${SITE_NAME}`, default: SITE_NAME },
};

// Only what every page shares. The public shell is in (public)/layout.tsx
// and the admin chrome in (admin)/admin/layout.tsx. Each of those mounts its
// own MotionPreferenceProvider (see PublicShell for why).
export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={schibsted.variable}>
      <body className="flex min-h-dvh flex-col">{children}</body>
    </html>
  );
}
