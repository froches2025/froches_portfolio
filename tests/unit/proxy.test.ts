// @vitest-environment node
import { NextRequest, NextResponse } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

// Slugs come from tests/unit/stubs/project-slugs.json (aliased in vitest.config.mts).

const adminProxy = vi.fn(async () => NextResponse.next());
vi.mock("@/lib/auth/proxy-session", () => ({ adminProxy }));

const serverEnv = {
  ADMIN_ENABLED: true,
  ADMIN_GITHUB_ID: "239020475",
  ADMIN_SESSION_SECRET: "test-admin-session-secret-0123456789abcdef",
};
vi.mock("@/lib/server-env", () => ({ serverEnv }));

const { proxy, config } = await import("@/proxy");

const request = (path: string) =>
  new NextRequest(new URL(path, "https://froches.tech"));

afterEach(() => {
  adminProxy.mockClear();
  serverEnv.ADMIN_ENABLED = true;
});

describe("proxy matcher", () => {
  it("runs on case studies, the admin and the sign-in routes only", () => {
    expect(config.matcher).toEqual([
      "/projects/:slug",
      "/projects/:slug/:rest*",
      "/admin",
      "/admin/:path*",
      "/auth/:path*",
    ]);
  });
});

describe("proxy (unknown case-study slugs)", () => {
  it("lets a published slug's share image through", async () => {
    const response = await proxy(
      request("/projects/aidready/opengraph-image/card"),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("x-middleware-rewrite")).toBeNull();
  });

  it("lets a published slug through without touching the admin session", async () => {
    const response = await proxy(request("/projects/aidready"));
    expect(response.status).toBe(200);
    expect(response.headers.get("x-middleware-rewrite")).toBeNull();
    expect(adminProxy).not.toHaveBeenCalled();
  });

  it.each([
    "/projects/does-not-exist",
    "/projects/draft-project",
    "/projects/AidReady",
    "/projects/does-not-exist/opengraph-image/card",
  ])(
    "rewrites %s to the 404 page with status 404, without a redirect",
    async (path) => {
      const response = await proxy(request(path));
      expect(response.status).toBe(404);
      expect(response.headers.get("x-middleware-rewrite")).toBe(
        "https://froches.tech/_project-not-found",
      );
      expect(response.headers.get("location")).toBeNull();
    },
  );
});

describe("proxy (admin)", () => {
  it.each(["/admin", "/admin/sign-in", "/admin/denied"])(
    "hands %s to the admin session check with the admin config",
    async (path) => {
      await proxy(request(path));
      expect(adminProxy).toHaveBeenCalledWith(expect.any(NextRequest), {
        githubId: "239020475",
        sessionSecret: serverEnv.ADMIN_SESSION_SECRET,
      });
    },
  );

  it("leaves /auth routes to their handlers", async () => {
    const response = await proxy(request("/auth/callback?code=abc"));
    expect(response.status).toBe(200);
    expect(adminProxy).not.toHaveBeenCalled();
  });

  it.each(["/admin", "/admin/sign-in", "/auth/sign-in", "/auth/callback"])(
    "answers %s with the 404 page when the admin is off (previews)",
    async (path) => {
      serverEnv.ADMIN_ENABLED = false;
      const response = await proxy(request(path));
      expect(response.status).toBe(404);
      expect(response.headers.get("x-middleware-rewrite")).toBe(
        "https://froches.tech/_project-not-found",
      );
      expect(adminProxy).not.toHaveBeenCalled();
    },
  );
});
