// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readActivity, signActivity } from "@/lib/auth/activity";
import { adminProxy } from "@/lib/auth/proxy-session";
import {
  ADMIN_ID,
  AUTH_COOKIE,
  SECRET,
  adminUser,
  emailUser,
  otherGithubUser,
  sessionCookie,
  setCookies,
  stubAuthServer,
  type FakeUser,
} from "./helpers/auth";

// The real @supabase/ssr client runs against a stubbed Auth server, so these
// tests check the cookies the library actually writes.

const NOW = Date.now();
const config = { githubId: ADMIN_ID, sessionSecret: SECRET };

function request(
  path: string,
  { user, activity }: { user?: FakeUser; activity?: number | null } = {},
  expiresIn = 3600,
) {
  const cookies: string[] = [];
  if (user) cookies.push(`${AUTH_COOKIE}=${sessionCookie(user, expiresIn)}`);
  if (activity != null) {
    cookies.push(`admin_activity=${signActivity(activity, SECRET)}`);
  }
  return new NextRequest(new URL(path, "http://localhost:3000"), {
    headers: { cookie: cookies.join("; ") },
  });
}

const cleared = (response: Response, name: string) =>
  setCookies(response).find((c) => c.name === name && c.value === "");

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("adminProxy (FR-5.1, FR-5.3)", () => {
  it("sends a signed-out visitor to sign-in with a 307", async () => {
    stubAuthServer(null);
    const response = await adminProxy(request("/admin"), config, NOW);
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/admin/sign-in",
    );
  });

  it("renders sign-in for a signed-out visitor", async () => {
    stubAuthServer(null);
    const response = await adminProxy(request("/admin/sign-in"), config, NOW);
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });

  it.each([
    ["another GitHub account", otherGithubUser],
    ["an email account", emailUser],
  ])("signs out %s and sends it to the denied page", async (_, make) => {
    const user = make();
    const { calls } = stubAuthServer(user);
    const response = await adminProxy(
      request("/admin", { user, activity: NOW }),
      config,
      NOW,
    );
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/admin/denied",
    );
    expect(calls.some((call) => call.includes("/logout"))).toBe(true);
    expect(cleared(response, AUTH_COOKIE)).toBeDefined();
    expect(cleared(response, "admin_activity")).toBeDefined();
  });

  it("lets an active admin in and writes a fresh activity cookie", async () => {
    const user = adminUser();
    stubAuthServer(user);
    const lastWeek = NOW - 6 * 86_400_000;
    const response = await adminProxy(
      request("/admin", { user, activity: lastWeek }),
      config,
      NOW,
    );
    expect(response.status).toBe(200);
    const activity = setCookies(response).find(
      (c) => c.name === "admin_activity",
    );
    expect(readActivity(activity?.value, SECRET)).toBe(NOW);
    expect(activity?.attributes).toEqual(
      expect.arrayContaining([
        "path=/admin",
        "max-age=604800",
        "httponly",
        "samesite=lax",
      ]),
    );
    // Local runs serve http, so the cookie is not Secure there.
    expect(activity?.attributes).not.toContain("secure");
  });

  it("sends an active admin from sign-in to admin home", async () => {
    const user = adminUser();
    stubAuthServer(user);
    const response = await adminProxy(
      request("/admin/sign-in", { user, activity: NOW }),
      config,
      NOW,
    );
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/admin",
    );
  });

  it.each([
    ["older than 7 days", NOW - 7 * 86_400_000],
    ["missing", null],
  ])(
    "signs the admin out when the activity cookie is %s",
    async (_, activity) => {
      const user = adminUser();
      stubAuthServer(user);
      const response = await adminProxy(
        request("/admin", { user, activity }),
        config,
        NOW,
      );
      expect(response.headers.get("location")).toBe(
        "http://localhost:3000/admin/sign-in",
      );
      expect(cleared(response, AUTH_COOKIE)).toBeDefined();
      expect(cleared(response, "admin_activity")).toBeDefined();
    },
  );

  it("clears the draft-mode cookie when the session expires", async () => {
    const user = adminUser();
    stubAuthServer(user);
    const expired = new NextRequest(
      new URL("/admin", "http://localhost:3000"),
      {
        headers: {
          cookie: `${AUTH_COOKIE}=${sessionCookie(user)}; admin_activity=${signActivity(NOW - 7 * 86_400_000, SECRET)}; __prerender_bypass=token`,
        },
      },
    );
    const response = await adminProxy(expired, config, NOW);
    const bypass = cleared(response, "__prerender_bypass");
    expect(bypass?.attributes).toEqual(
      expect.arrayContaining(["path=/", "max-age=0"]),
    );
  });

  it("keeps the draft-mode cookie for an active admin", async () => {
    const user = adminUser();
    stubAuthServer(user);
    const active = new NextRequest(new URL("/admin", "http://localhost:3000"), {
      headers: {
        cookie: `${AUTH_COOKIE}=${sessionCookie(user)}; admin_activity=${signActivity(NOW, SECRET)}; __prerender_bypass=token`,
      },
    });
    const response = await adminProxy(active, config, NOW);
    expect(cleared(response, "__prerender_bypass")).toBeUndefined();
  });

  it("signs the admin out when the activity cookie is forged", async () => {
    const user = adminUser();
    stubAuthServer(user);
    const forged = new NextRequest(new URL("/admin", "http://localhost:3000"), {
      headers: {
        cookie: `${AUTH_COOKIE}=${sessionCookie(user)}; admin_activity=${signActivity(NOW, "a-different-secret-0123456789abcdef01")}`,
      },
    });
    const response = await adminProxy(forged, config, NOW);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/admin/sign-in",
    );
  });

  it("writes refreshed Supabase session cookies as httpOnly and Lax", async () => {
    const user = adminUser();
    const { calls } = stubAuthServer(user);
    // An expired access token makes the client refresh the session.
    const response = await adminProxy(
      request("/admin", { user, activity: NOW }, -60),
      config,
      NOW,
    );
    expect(
      calls.some((call) => call.includes("grant_type=refresh_token")),
    ).toBe(true);
    const auth = setCookies(response).filter((c) => c.name.startsWith("sb-"));
    expect(auth.length).toBeGreaterThan(0);
    for (const cookie of auth) {
      expect(cookie.attributes).toEqual(
        expect.arrayContaining(["path=/", "httponly", "samesite=lax"]),
      );
    }
    expect(response.headers.get("cache-control")).toMatch(/no-store/);
  });
});
