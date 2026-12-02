import { vi } from "vitest";

// Test doubles for Supabase Auth: users shaped like GoTrue's /user response,
// a session cookie in @supabase/ssr's own format, and a fetch stub standing
// in for the Auth server, so tests exercise the real client and its cookies.

export const ADMIN_ID = "239020475";
export const SECRET = "test-admin-session-secret-0123456789abcdef";
// @supabase/ssr names the cookie after the first label of the Supabase host
// (http://127.0.0.1:54321 in vitest.config.mts).
export const AUTH_COOKIE = "sb-127-auth-token";

type Identity = { provider: string; id: string };

export function makeUser(identities: Identity[]) {
  const id = crypto.randomUUID();
  return {
    id,
    aud: "authenticated",
    role: "authenticated",
    email: `${id}@example.test`,
    app_metadata: { provider: identities[0]?.provider ?? "email" },
    user_metadata: {},
    created_at: new Date(0).toISOString(),
    identities: identities.map((identity) => ({
      ...identity,
      identity_id: crypto.randomUUID(),
      user_id: id,
      identity_data: { sub: identity.id },
    })),
  };
}

export const adminUser = () => makeUser([{ provider: "github", id: ADMIN_ID }]);
export const otherGithubUser = () =>
  makeUser([{ provider: "github", id: "100000001" }]);
// An email account whose identity ID happens to equal the admin's GitHub ID:
// the provider must still be GitHub.
export const emailUser = () => makeUser([{ provider: "email", id: ADMIN_ID }]);

export type FakeUser = ReturnType<typeof makeUser>;

export function makeSession(user: FakeUser, expiresInSeconds = 3600) {
  return {
    access_token: `access-${user.id}`,
    refresh_token: `refresh-${user.id}`,
    token_type: "bearer",
    expires_in: expiresInSeconds,
    expires_at: Math.floor(Date.now() / 1000) + expiresInSeconds,
    user,
  };
}

export function sessionCookie(user: FakeUser, expiresInSeconds = 3600) {
  const json = JSON.stringify(makeSession(user, expiresInSeconds));
  return `base64-${Buffer.from(json).toString("base64url")}`;
}

// Routes the Auth API calls the app makes to canned answers.
export function stubAuthServer(user: FakeUser | null) {
  const calls: string[] = [];
  const fetchStub = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    calls.push(`${url.pathname}${url.search}`);
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      });
    if (url.pathname.endsWith("/user")) {
      return user ? json(user) : json({ message: "no user" }, 401);
    }
    if (url.pathname.endsWith("/token") && user) {
      return json(makeSession(user));
    }
    if (url.pathname.endsWith("/logout")) {
      return new Response(null, { status: 204 });
    }
    return json({ message: "unexpected call" }, 500);
  });
  vi.stubGlobal("fetch", fetchStub);
  return { calls, fetchStub };
}

// Set-Cookie headers of a response, parsed into name, value and attributes.
export function setCookies(response: Response) {
  return response.headers.getSetCookie().map((header) => {
    const [pair, ...attributes] = header.split(";").map((part) => part.trim());
    const index = pair.indexOf("=");
    return {
      name: pair.slice(0, index),
      value: pair.slice(index + 1),
      attributes: attributes.map((attribute) => attribute.toLowerCase()),
      header,
    };
  });
}
