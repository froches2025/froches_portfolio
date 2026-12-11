import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousViolations, waitForHydration } from "./axe";
import { signInAs, supabaseCookies } from "./admin-session";

// Admin sign-in (FR-5.1 to FR-5.3). Accounts come from
// tests/e2e/fixtures/admin-users.sql; GitHub itself is not reachable in CI,
// so the callback is covered by tests/unit/auth-routes.test.ts.

const EIGHT_DAYS_MS = 8 * 86_400_000;

// The admin home greeting, visible copy only. A fresh test session has no
// draft-mode cookie, so DraftModeKeeper refreshes the page right after it
// loads, and during that refresh Next.js briefly keeps a hidden copy of the
// page (React Activity): getByText alone then matches two elements and fails
// strict mode (flaky in CI on PR #13, 12 Dec 2026).
const greeting = (page: Page) =>
  page.getByText("Hi Favour.").filter({ visible: true });

// After a session ends, /admin must answer 307 to sign-in for this browser's
// cookies. Asked without following the redirect: when the page already shows
// /admin/sign-in, WebKit sometimes reports a redirect back to that same URL as
// an interrupted navigation (seen 2 in 20 runs), though the server's answer
// is correct.
async function expectAdminRedirectsToSignIn(page: Page) {
  const response = await page.request.get("/admin", { maxRedirects: 0 });
  expect(response.status()).toBe(307);
  expect(response.headers()["location"]).toMatch(/\/admin\/sign-in$/);
}

test.describe("signed out", () => {
  test("the admin sends you to sign-in with a 307", async ({ page }) => {
    const response = await page.request.get("/admin", { maxRedirects: 0 });
    expect(response.status()).toBe(307);
    expect(response.headers()["location"]).toMatch(/\/admin\/sign-in$/);

    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/sign-in$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Admin" }),
    ).toBeVisible();
    const button = page.getByRole("button", { name: "Sign in with GitHub" });
    await expect(button).toBeVisible();
    const form = page.locator("form", { has: button });
    await expect(form).toHaveAttribute("method", "post");
    await expect(form).toHaveAttribute("action", "/auth/sign-in");
  });

  test("sign-in and denied pages are never cached or indexed", async ({
    page,
  }) => {
    for (const path of ["/admin/sign-in", "/admin/denied"]) {
      const response = await page.request.get(path, { maxRedirects: 0 });
      expect(response.status(), path).toBe(200);
      expect(response.headers()["cache-control"], path).toContain("no-store");
      expect(response.headers()["x-robots-tag"], path).toContain("noindex");
      expect(response.headers()["set-cookie"], path).toBeUndefined();
    }
    await page.goto("/admin/sign-in");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      /noindex/,
    );
  });
});

for (const account of ["other-github", "email-only"] as const) {
  test(`${account} is signed out at once and shown the denied page`, async ({
    page,
    context,
  }) => {
    await signInAs(context, account);
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/denied$/);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "This account can’t open the admin",
      }),
    ).toBeVisible();
    expect(await supabaseCookies(context)).toEqual([]);

    await page
      .getByRole("link", { name: "Try another GitHub account" })
      .click();
    await expect(page).toHaveURL(/\/admin\/sign-in$/);
    // The URL changes before the page arrives (admin navigations wait for the
    // request); a goto before then interrupts it in WebKit.
    await expect(
      page.getByRole("button", { name: "Sign in with GitHub" }),
    ).toBeVisible();
    await expectAdminRedirectsToSignIn(page);
  });
}

test.describe("signed in as Favour", () => {
  test("admin home shows only what exists in this step", async ({
    page,
    context,
  }) => {
    await signInAs(context, "admin");
    const response = await page.goto("/admin");
    expect(response?.status()).toBe(200);
    expect(response?.headers()["cache-control"]).toContain("no-store");
    expect(response?.headers()["x-robots-tag"]).toContain("noindex");
    await expect(greeting(page)).toBeVisible();
    await expect(page.getByRole("link", { name: "View site" })).toHaveAttribute(
      "href",
      "/",
    );
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
    // Work > Projects since step 8, with its counts from the seed.
    await expect(
      page.getByRole("link", { name: /^Projects 4 published, 0 drafts$/ }),
    ).toHaveAttribute("href", "/admin/projects");
    // The About sections and the resume arrive in step 9.
    for (const name of [/profile/i, /fact cards/i, /resume/i]) {
      await expect(page.getByRole("link", { name })).toHaveCount(0);
    }
  });

  test("sign-in sends a signed-in admin to admin home", async ({
    page,
    context,
  }) => {
    await signInAs(context, "admin");
    await page.goto("/admin/sign-in");
    await expect(page).toHaveURL(/\/admin$/);
  });

  test("sign out ends the session", async ({ page, context }) => {
    await signInAs(context, "admin");
    await page.goto("/admin");
    await waitForHydration(page);
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/admin\/sign-in$/);
    expect(await supabaseCookies(context)).toEqual([]);
    await expectAdminRedirectsToSignIn(page);
  });

  // Draft mode keeps Vercel from caching signed-in admin pages
  // (src/lib/auth/draft-mode.ts). The test session starts without it, as
  // after a browser restart, so the keeper must turn it on by itself.
  test("a signed-in admin gets the cache bypass, and sign out ends it", async ({
    page,
    context,
    browserName,
  }) => {
    test.skip(
      browserName === "webkit",
      "WebKit refuses Next's Secure draft-mode cookie on http://localhost",
    );
    const bypass = async () =>
      (await context.cookies()).find(
        (cookie) => cookie.name === "__prerender_bypass",
      );
    await signInAs(context, "admin");
    await page.goto("/admin");
    await expect.poll(bypass).toMatchObject({ httpOnly: true, path: "/" });
    // With the cookie, admin pages render without the keeper.
    const response = await page.goto("/admin/projects");
    expect(response?.headers()["cache-control"]).toContain("no-store");
    await waitForHydration(page);
    await page.goto("/admin");
    await waitForHydration(page);
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/admin\/sign-in$/);
    expect(await bypass()).toBeUndefined();
  });

  test("7 days without admin use signs Favour out", async ({
    page,
    context,
  }) => {
    await signInAs(context, "admin", { activityAgeMs: EIGHT_DAYS_MS });
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/sign-in$/);
    expect(await supabaseCookies(context)).toEqual([]);
  });

  test("the app writes the session cookies httpOnly", async ({
    page,
    context,
  }) => {
    // An expired access token makes the proxy refresh the session and write
    // the cookies itself, replacing the readable ones the test planted.
    await signInAs(context, "admin", { expiredAccessToken: true });
    await page.goto("/admin");
    await expect(greeting(page)).toBeVisible();
    const cookies = await supabaseCookies(context);
    expect(cookies.length).toBeGreaterThan(0);
    for (const cookie of cookies) {
      expect(cookie, cookie.name).toMatchObject({
        httpOnly: true,
        sameSite: "Lax",
        path: "/",
      });
    }
    const activity = (await context.cookies()).find(
      (cookie) => cookie.name === "admin_activity",
    );
    expect(activity).toMatchObject({ httpOnly: true, path: "/admin" });
    expect(await page.evaluate(() => document.cookie)).not.toMatch(
      /sb-|admin_activity/,
    );
  });

  test("public pages set no cookies, even for a signed-in admin", async ({
    page,
    context,
  }) => {
    await signInAs(context, "admin");
    for (const path of ["/", "/about", "/projects", "/privacy"]) {
      const response = await page.request.get(path);
      expect(response.status(), path).toBe(200);
      expect(response.headers()["set-cookie"], path).toBeUndefined();
    }
  });
});

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`accessibility, ${colorScheme} theme`, () => {
    test.use({ colorScheme });

    test("sign-in", async ({ page }, testInfo) => {
      await page.goto("/admin/sign-in");
      await expectNoSeriousViolations(
        page,
        testInfo,
        `admin-sign-in-${colorScheme}`,
      );
    });

    test("denied", async ({ page }, testInfo) => {
      await page.goto("/admin/denied");
      await expectNoSeriousViolations(
        page,
        testInfo,
        `admin-denied-${colorScheme}`,
      );
    });

    test("home", async ({ page, context }, testInfo) => {
      await signInAs(context, "admin");
      await page.goto("/admin");
      await expect(greeting(page)).toBeVisible();
      await expectNoSeriousViolations(
        page,
        testInfo,
        `admin-home-${colorScheme}`,
      );
    });
  });
}

// Step 8 screens, read-only, on both browsers (mobile WebKit included): axe
// in both themes and the back-button guard. Nothing is saved here; the
// writing journeys are in admin-content.spec.ts.
test.describe("admin project screens (read-only)", () => {
  test("list, editor, images and preview have no serious violations", async ({
    page,
    context,
  }, testInfo) => {
    // Eight axe runs; WebKit needs more than the default 30 s (as in smoke).
    test.setTimeout(120_000);
    await signInAs(context, "admin");
    await page.goto("/admin/projects");
    const editor = await page
      .getByRole("link", { name: "AidReady", exact: true })
      .getAttribute("href");
    for (const [name, path] of [
      ["projects", "/admin/projects"],
      ["editor", editor!],
      ["images", `${editor}/images`],
      ["preview", `${editor}/preview`],
    ] as const) {
      // The theme is set before loading, so no colour transition is caught
      // halfway (a mid-transition frame failed contrast once).
      for (const colorScheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme });
        await page.goto(path);
        await expectNoSeriousViolations(
          page,
          testInfo,
          `admin-${name}-${colorScheme}`,
        );
      }
    }
  });

  test("the back button asks before leaving unsaved changes", async ({
    page,
    context,
  }) => {
    await signInAs(context, "admin");
    await page.goto("/admin/projects");
    await page.getByRole("link", { name: "AidReady", exact: true }).click();
    const title = page.getByLabel("Title", { exact: true });
    await expect(title).toHaveValue("AidReady");
    await waitForHydration(page);
    await title.fill("AidReady (not saved)");

    await page.evaluate(() => window.history.back());
    const dialog = page.getByRole("alertdialog", {
      name: "Leave without saving?",
    });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Keep editing" }).click();
    await expect(title).toHaveValue("AidReady (not saved)");

    await page.evaluate(() => window.history.back());
    await dialog.getByRole("button", { name: "Leave without saving" }).click();
    await expect(page).toHaveURL(/\/admin\/projects$/);
  });

  test("without changes, one press of Back leaves the editor", async ({
    page,
    context,
  }) => {
    await signInAs(context, "admin");
    await page.goto("/admin/projects");
    await page.getByRole("link", { name: "AidReady", exact: true }).click();
    await expect(page.getByLabel("Title", { exact: true })).toHaveValue(
      "AidReady",
    );
    await waitForHydration(page);
    await page.evaluate(() => window.history.back());
    await expect(page).toHaveURL(/\/admin\/projects$/);
  });
});
