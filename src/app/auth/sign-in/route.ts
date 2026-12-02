import { NextResponse, type NextRequest } from "next/server";
import { CALLBACK_PATH, SIGN_IN_PATH } from "@/lib/auth/paths";
import { env } from "@/lib/env";
import { createRequestSupabase } from "@/lib/supabase/request";

// FR-5.1. Starts GitHub sign-in with PKCE: @supabase/ssr stores the code
// verifier in an httpOnly cookie, then the browser goes to GitHub. The return
// address comes from the site URL, never the Host header, so it cannot be
// steered elsewhere.
export async function POST(request: NextRequest) {
  const { supabase, applyTo } = createRequestSupabase(request);
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "github",
    options: {
      redirectTo: new URL(CALLBACK_PATH, env.NEXT_PUBLIC_SITE_URL).toString(),
      skipBrowserRedirect: true,
    },
  });
  if (error || !data.url) {
    return NextResponse.redirect(new URL(SIGN_IN_PATH, request.url), 303);
  }
  return applyTo(NextResponse.redirect(data.url, 303));
}
