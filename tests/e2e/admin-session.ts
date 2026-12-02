import { combineChunks, createChunks, createServerClient } from "@supabase/ssr";
import type { BrowserContext } from "@playwright/test";
import { ACTIVITY_COOKIE, signActivity } from "../../src/lib/auth/activity";
import { assertLocal, loadLocalEnv } from "./global-setup";

// Signs an e2e account in against local Supabase and hands the browser the
// exact cookies the app would have set, so no test-only code ships in the
// app. Each test gets a fresh session: signing out in one test (or the
// proxy signing a non-admin out) revokes only that session.

export type Account = "admin" | "other-github" | "email-only";

const PASSWORD = "e2e-local-password";
const DAY_MS = 86_400_000;

loadLocalEnv();

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} must be set for the admin e2e tests`);
  return value;
}

export async function signInAs(
  context: BrowserContext,
  account: Account,
  {
    activityAgeMs = 0,
    expiredAccessToken = false,
  }: {
    /** How long ago the last admin request was; 8 days tests the expiry. */
    activityAgeMs?: number;
    /** Makes the app refresh the session, so it rewrites the cookies itself. */
    expiredAccessToken?: boolean;
  } = {},
) {
  const supabaseUrl = required("NEXT_PUBLIC_SUPABASE_URL");
  assertLocal(supabaseUrl, "NEXT_PUBLIC_SUPABASE_URL");
  const jar = new Map<string, string>();
  const supabase = createServerClient(
    supabaseUrl,
    required("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
    {
      cookies: {
        getAll: () => [...jar].map(([name, value]) => ({ name, value })),
        setAll: (cookies) => {
          for (const { name, value } of cookies) {
            if (value) jar.set(name, value);
            else jar.delete(name);
          }
        },
      },
    },
  );
  const { error } = await supabase.auth.signInWithPassword({
    email: `${account}@e2e.test`,
    password: PASSWORD,
  });
  if (error)
    throw new Error(`e2e sign-in as ${account} failed: ${error.message}`);

  let sessionCookies = [...jar].filter(([name]) => name.startsWith("sb-"));
  if (expiredAccessToken) {
    // The session cookie may be split into .0, .1 chunks; rebuild it whole,
    // move its expiry into the past and split it again the library's way.
    const key = sessionCookies
      .map(([name]) => name.replace(/\.\d+$/, ""))
      .find((name) => name.endsWith("-auth-token"))!;
    const stored = await combineChunks(key, (name) => jar.get(name));
    const session = JSON.parse(
      Buffer.from(stored!.replace(/^base64-/, ""), "base64url").toString(),
    );
    session.expires_at = Math.floor(Date.now() / 1000) - 60;
    const value = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
    sessionCookies = [
      ...sessionCookies.filter(
        ([name]) => name !== key && !name.startsWith(`${key}.`),
      ),
      ...createChunks(key, value).map(
        ({ name, value: chunk }) => [name, chunk] as [string, string],
      ),
    ];
  }

  const expires = Math.floor((Date.now() + DAY_MS) / 1000);
  await context.addCookies([
    ...sessionCookies.map(([name, value]) => ({
      name,
      value,
      domain: "localhost",
      path: "/",
      expires,
      // Left readable here on purpose when the app is meant to rewrite it,
      // so the test sees the attributes the app itself sets.
      httpOnly: !expiredAccessToken,
      secure: false,
      sameSite: "Lax" as const,
    })),
    {
      name: ACTIVITY_COOKIE,
      value: signActivity(
        Date.now() - activityAgeMs,
        required("ADMIN_SESSION_SECRET"),
      ),
      domain: "localhost",
      path: "/admin",
      expires,
      httpOnly: true,
      secure: false,
      sameSite: "Lax" as const,
    },
  ]);
}

export async function supabaseCookies(context: BrowserContext) {
  return (await context.cookies()).filter(
    (cookie) => cookie.name.startsWith("sb-") && cookie.value !== "",
  );
}
