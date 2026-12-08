import type { NextConfig } from "next";

// A missing or malformed variable fails `next build`: importing env.ts checks
// the public variables, and parseServerEnv checks the server-only secrets.
import { env, parseServerEnv } from "./src/lib/env";
import { adminHeaders, robotsHeaders } from "./src/lib/seo/indexing";

const serverEnv = parseServerEnv(process.env);

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

// Only our own Supabase Storage public files may go through next/image.
const storagePattern = new URL(
  "/storage/v1/object/public/**",
  env.NEXT_PUBLIC_SUPABASE_URL,
);

const nextConfig: NextConfig = {
  // Pages are prerendered from cached data and refreshed by cache tag (NFR-4).
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    remotePatterns: [storagePattern],
    // next/image refuses upstream images on private addresses (SSRF
    // protection). Local and CI Supabase run on 127.0.0.1, so gallery images
    // never loaded there; allow it only when Storage itself is on this
    // machine. Production's Storage host is public, so this stays false.
    dangerouslyAllowLocalIP: LOCAL_HOSTS.has(storagePattern.hostname),
  },
  // Previews send noindex so only production is indexed (FR-10.2). The admin
  // and its sign-in routes are never indexed or cached anywhere (FR-5.2).
  async headers() {
    return [...robotsHeaders(serverEnv.VERCEL_ENV), ...adminHeaders()];
  },
  async redirects() {
    return [
      // Links to the v1 resume keep working (FR-4.2).
      {
        source: "/resume-favour-michael.pdf",
        destination: "/resume",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
