// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readActivity } from "@/lib/auth/activity";
import {
  SECRET,
  adminUser,
  emailUser,
  makeSession,
  otherGithubUser,
  setCookies,
  stubAuthServer,
  type FakeUser,
} from "./helpers/auth";

// draftMode() needs Next's request context; the route only calls enable().
const draft = vi.hoisted(() => ({ enable: vi.fn(), disable: vi.fn() }));
vi.mock("next/headers", async (original) => ({
  ...(await original<typeof import("next/headers")>()),
  draftMode: async () => ({ ...draft, isEnabled: false }),
}));

const { POST: signIn } = await import("@/app/auth/sign-in/route");
const { GET: callback } = await import("@/app/auth/callback/route");

const VERIFIER = "sb-127-auth-token-code-verifier";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("POST /auth/sign-in (FR-5.1)", () => {
  it("sends the browser to GitHub through Supabase with PKCE", async () => {
    stubAuthServer(null);
    const response = await signIn(
      new NextRequest("http://localhost:3000/auth/sign-in", { method: "POST" }),
    );
    expect(response.status).toBe(303);
    const location = new URL(response.headers.get("location")!);
    expect(location.origin + location.pathname).toBe(
      "http://127.0.0.1:54321/auth/v1/authorize",
    );
    expect(location.searchParams.get("provider")).toBe("github");
    expect(location.searchParams.get("redirect_to")).toBe(
      "http://localhost:3000/auth/callback",
    );
    expect(location.searchParams.get("code_challenge_method")).toBe("s256");
  });

  it("stores the PKCE verifier in an httpOnly, Lax cookie", async () => {
    stubAuthServer(null);
    const response = await signIn(
      new NextRequest("http://localhost:3000/auth/sign-in", { method: "POST" }),
    );
    const verifier = setCookies(response).find((c) => c.name === VERIFIER);
    expect(verifier?.value).toBeTruthy();
    expect(verifier?.attributes).toEqual(
      expect.arrayContaining(["path=/", "httponly", "samesite=lax"]),
    );
  });

  it("ignores the Host header when building the return address", async () => {
    stubAuthServer(null);
    const response = await signIn(
      new NextRequest("http://evil.example/auth/sign-in", { method: "POST" }),
    );
    const location = new URL(response.headers.get("location")!);
    expect(location.searchParams.get("redirect_to")).toBe(
      "http://localhost:3000/auth/callback",
    );
  });
});

describe("GET /auth/callback (FR-5.1)", () => {
  // Runs the real sign-in first, then returns with its cookies and the
  // return address Supabase would use, as the browser does.
  // Starting sign-in makes no network call, so it leaves the fetch stub alone.
  async function callbackRequest(extra = "") {
    const started = await signIn(
      new NextRequest("http://localhost:3000/auth/sign-in", { method: "POST" }),
    );
    const cookie = setCookies(started)
      .map((c) => `${c.name}=${c.value}`)
      .join("; ");
    const authorize = new URL(started.headers.get("location")!);
    const back = new URL(authorize.searchParams.get("redirect_to")!);
    back.searchParams.set("code", "abc");
    const query = new URLSearchParams(extra);
    for (const [key, value] of query) back.searchParams.set(key, value);
    if (query.get("code") === "") back.searchParams.delete("code");
    return new NextRequest(back, { headers: { cookie } });
  }

  function stubExchange(user: FakeUser) {
    const stub = stubAuthServer(user);
    stub.fetchStub.mockImplementation(async (input: RequestInfo | URL) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      stub.calls.push(`${url.pathname}${url.search}`);
      if (url.pathname.endsWith("/token")) {
        return Response.json(makeSession(user));
      }
      if (url.pathname.endsWith("/user")) return Response.json(user);
      return new Response(null, { status: 204 });
    });
    return stub;
  }

  it("signs Favour in and starts the 7-day activity clock", async () => {
    stubExchange(adminUser());
    const before = Date.now();
    const response = await callback(await callbackRequest());
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/admin",
    );
    const cookies = setCookies(response);
    const activity = cookies.find((c) => c.name === "admin_activity");
    expect(readActivity(activity?.value, SECRET)).toBeGreaterThanOrEqual(
      before,
    );
    const session = cookies.filter(
      (c) => c.name.startsWith("sb-") && c.value !== "",
    );
    expect(session.length).toBeGreaterThan(0);
    for (const cookie of session) {
      expect(cookie.attributes).toEqual(
        expect.arrayContaining(["path=/", "httponly", "samesite=lax"]),
      );
    }
  });

  it("turns on draft mode for Favour, so Vercel does not cache admin pages", async () => {
    stubExchange(adminUser());
    await callback(await callbackRequest());
    expect(draft.enable).toHaveBeenCalledOnce();
  });

  it.each([
    ["another GitHub account", otherGithubUser],
    ["an email account", emailUser],
  ])("signs out %s at once and shows the denied page", async (_, make) => {
    const { calls } = stubExchange(make());
    const response = await callback(await callbackRequest());
    expect(draft.enable).not.toHaveBeenCalled();
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/admin/denied",
    );
    expect(calls.some((call) => call.includes("/logout"))).toBe(true);
    const cookies = setCookies(response);
    expect(cookies.find((c) => c.name === "admin_activity")).toBeUndefined();
    const live = cookies.filter(
      (c) =>
        c.name.startsWith("sb-") &&
        c.value !== "" &&
        !c.attributes.includes("max-age=0"),
    );
    expect(live).toEqual([]);
  });

  it("sends a missing code back to sign-in", async () => {
    stubAuthServer(null);
    const response = await callback(await callbackRequest("code="));
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/admin/sign-in",
    );
  });

  it("sends a failed exchange back to sign-in", async () => {
    const { fetchStub } = stubAuthServer(null);
    fetchStub.mockImplementation(async () =>
      Response.json({ error: "invalid_grant" }, { status: 400 }),
    );
    const response = await callback(await callbackRequest("code=bad"));
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/admin/sign-in",
    );
  });

  it("shows the denied page when Supabase refuses a new sign-up", async () => {
    stubAuthServer(null);
    const response = await callback(
      await callbackRequest(
        "code=&error=access_denied&error_code=signup_disabled",
      ),
    );
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/admin/denied",
    );
  });

  it("ignores any next parameter", async () => {
    stubExchange(adminUser());
    const response = await callback(
      await callbackRequest("next=https://evil.example"),
    );
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/admin",
    );
  });
});
