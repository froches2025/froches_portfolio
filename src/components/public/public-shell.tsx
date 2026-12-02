import { LazyCommandPalette } from "@/components/public/lazy-command-palette";
import { PaletteProvider } from "@/components/public/palette-provider";
import { SiteFooter } from "@/components/public/site-footer";
import { SiteHeader } from "@/components/public/site-header";
import { SkipLink } from "@/components/public/skip-link";
import { getProfile, getPublishedProjects } from "@/lib/content/queries";
import {
  hasResume,
  paletteItems,
  RESUME_HREF,
  socialLinks,
} from "@/lib/content/site";

// Header, footer and command palette around every public page and the 404.
// Lives outside the root layout so the admin gets its own chrome.
export async function PublicShell({ children }: { children: React.ReactNode }) {
  // Cached at build (see src/lib/content/queries.ts); no query per visit.
  const [profile, projects] = await Promise.all([
    getProfile(),
    getPublishedProjects(),
  ]);

  return (
    <PaletteProvider>
      <SkipLink />
      <SiteHeader resumeHref={hasResume(profile) ? RESUME_HREF : undefined} />
      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        {children}
      </main>
      <SiteFooter links={socialLinks(profile)} />
      <LazyCommandPalette items={paletteItems(profile, projects)} />
    </PaletteProvider>
  );
}
