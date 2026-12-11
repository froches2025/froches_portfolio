import { execFileSync } from "node:child_process";
import {
  expect,
  request,
  test,
  type Locator,
  type Page,
  type TestInfo,
} from "@playwright/test";
import { TOAST } from "../../src/lib/admin/messages";
import { signInAs } from "./admin-session";
import { expectNoSeriousViolations } from "./axe";

// Admin projects (FR-6.1 to FR-6.4, FR-6.7, FR-6.8). These journeys write to
// local Supabase, so the "admin-content" Playwright project runs them after
// the public tests, one at a time, at a 360 px phone width and at desktop.
// Each run uses its own project names, so leftovers never collide.

// Several checks may each wait up to a minute for the public site (FR-6.4).
test.describe.configure({ mode: "serial", timeout: 240_000 });

const RUN = Date.now().toString(36);
const VIEWPORTS = [
  ["phone", { width: 360, height: 800 }],
  ["desktop", { width: 1280, height: 900 }],
] as const;
const IMAGE = "tests/e2e/fixtures/test-image.png";
const IMAGE_2 = "tests/e2e/fixtures/test-image-2.png";

// Every admin screen is checked in both themes.
async function axeBothThemes(page: Page, testInfo: TestInfo, name: string) {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    // Let the theme's colour transitions start, so the helper below waits
    // for them to finish instead of auditing a half-faded frame.
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
          setTimeout(resolve, 200);
        }),
    );
    await expectNoSeriousViolations(page, testInfo, `${name}-${colorScheme}`);
  }
  await page.emulateMedia({ colorScheme: "light" });
}

// The case-study links on /projects, in the order visitors see them.
async function caseStudyOrder(page: Page): Promise<string[]> {
  const visitor = await page.context().browser()!.newPage();
  // A signed-out visitor, in its own context.
  await visitor.goto(new URL("/projects", page.url()).href);
  const hrefs = await visitor
    .locator('main a[href^="/projects/"]')
    .evaluateAll((links) => links.map((link) => link.getAttribute("href")!));
  await visitor.close();
  return [...new Set(hrefs.map((href) => href.split("/")[2]))];
}

// FR-6.4: public pages refresh by cache tag within 60 seconds. Every check
// of the public site after a save waits up to that long; a refresh that is
// lost still fails.
const WITHIN_A_MINUTE = { timeout: 60_000, intervals: [500, 1000, 2000] };

// How long the public site took to show a change, for the test report.
async function waitedFor(
  testInfo: TestInfo,
  label: string,
  check: () => Promise<void>,
) {
  const start = Date.now();
  await check();
  testInfo.annotations.push({
    type: "refresh",
    description: `${label}: ${Date.now() - start} ms`,
  });
  console.log(`refresh ${label}: ${Date.now() - start} ms`);
}

// Every listed image has a file that loads and decodes, in the page and
// when fetched directly.
async function expectFilesLoad(page: Page, images: Locator, count: number) {
  await expect(images).toHaveCount(count);
  for (const image of await images.all()) {
    await expect
      .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);
    const src = await image.getAttribute("src");
    expect((await page.request.get(src!)).status(), src!).toBe(200);
  }
}

// What Storage recorded as the file's type, read from local Supabase.
function objectMimetype(src: string | null): string {
  const name = decodeURIComponent(
    src!.split("/object/public/project-images/")[1],
  );
  return execFileSync(
    "psql",
    [
      process.env.E2E_DATABASE_URL ??
        "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
      "-Atc",
      `select metadata->>'mimetype' from storage.objects where bucket_id = 'project-images' and name = '${name.replace(/'/g, "''")}'`,
    ],
    { encoding: "utf8" },
  ).trim();
}

// As a visitor, without the admin's cookies: a signed-in admin runs in draft
// mode, which skips the cache, so page.request would see every change at
// once and hide a broken refresh by cache tag (FR-6.4).
async function publicText(page: Page, path: string) {
  const visitor = await request.newContext({
    baseURL: new URL(page.url()).origin,
  });
  try {
    const response = await visitor.get(path);
    return { status: response.status(), text: await response.text() };
  } finally {
    await visitor.dispose();
  }
}

for (const [label, viewport] of VIEWPORTS) {
  test.describe(`at ${label} size`, () => {
    test.use({ viewport });

    const title = `E2E ${label} ${RUN}`;
    const slug = `e2e-${label}-${RUN}`;
    let editorUrl = "";
    let coverUrl = "";

    test("a new draft is saved and stays off the site", async ({
      page,
      context,
    }, testInfo) => {
      await signInAs(context, "admin");
      await page.goto("/admin");
      await page.getByRole("link", { name: /^Projects/ }).click();
      await expect(
        page.getByRole("heading", { level: 1, name: "Projects" }),
      ).toBeVisible();
      await axeBothThemes(page, testInfo, `projects-list-${label}`);

      await page.getByRole("link", { name: "New project" }).click();
      await expect(
        page.getByRole("heading", { level: 1, name: "New project" }),
      ).toBeVisible();
      await axeBothThemes(page, testInfo, `project-new-${label}`);

      await page.getByLabel("Title", { exact: true }).fill(title);
      // The web address follows the title until it is edited.
      await expect(page.getByLabel("Web address")).toHaveValue(slug);
      await page.getByLabel("Tagline").fill("A project made by the e2e tests.");
      await page
        .getByLabel("Search and share description")
        .fill("Created and deleted by the admin e2e tests.");
      await page.getByRole("button", { name: "Save changes" }).click();

      await expect(page).toHaveURL(/\/admin\/projects\/[0-9a-f-]{36}$/);
      await expect(page.getByText(TOAST.savedDraft)).toBeVisible();
      editorUrl = new URL(page.url()).pathname;

      expect((await publicText(page, `/projects/${slug}`)).status).toBe(404);
      expect((await publicText(page, "/projects")).text).not.toContain(title);

      for (const path of [
        "/admin/projects",
        "/admin/projects/new",
        editorUrl,
        `${editorUrl}/images`,
        `${editorUrl}/preview`,
      ]) {
        const response = await page.request.get(path, { maxRedirects: 0 });
        expect(response.status(), path).toBe(200);
        expect(response.headers()["cache-control"], path).toContain("no-store");
        expect(response.headers()["x-robots-tag"], path).toContain("noindex");
      }
    });

    test("required fields explain themselves", async ({ page, context }) => {
      await signInAs(context, "admin");
      await page.goto(editorUrl);
      await page.getByLabel("Tagline").fill("");
      await page
        .getByLabel("Live link", { exact: true })
        .fill("http://insecure.example");
      await page.getByRole("button", { name: "Save changes" }).click();
      await expect(page.getByText("Add a tagline.")).toBeVisible();
      await expect(
        page.getByText("Use a link that starts with https://."),
      ).toBeVisible();
      // Focus goes to the first problem.
      await expect(page.getByLabel("Tagline")).toBeFocused();
      await expect(page.getByLabel("Tagline")).toHaveAttribute(
        "aria-invalid",
        "true",
      );
    });

    test("publishing lists it on /projects; its page waits for the rebuild", async ({
      page,
      context,
    }) => {
      await signInAs(context, "admin");
      await page.goto(editorUrl);
      await page
        .getByRole("group", { name: "Who can see this project" })
        .getByRole("button", { name: "Published" })
        .click();
      await expect(
        page.getByText(
          "Unsaved changes. Saving updates the live page within a minute.",
        ),
      ).toBeVisible();
      await page.getByRole("button", { name: "Save changes" }).click();
      // No deploy hook locally, so the plain live message.
      await expect(page.getByText(TOAST.savedLive)).toBeVisible();

      await expect
        .poll(
          async () => (await publicText(page, "/projects")).text,
          WITHIN_A_MINUTE,
        )
        .toContain(title);
      // FR-6.4: a new slug is in the allowlist only after the redeploy.
      expect((await publicText(page, `/projects/${slug}`)).status).toBe(404);
    });

    test("reordering moves it on the admin list and on /projects", async ({
      page,
      context,
    }) => {
      await signInAs(context, "admin");
      await page.goto("/admin/projects");
      const rows = page.getByRole("listitem");
      await expect(rows.last()).toContainText(title);

      await page.getByRole("button", { name: `Move ${title} up` }).click();
      await expect(rows.nth(-2)).toContainText(title);
      await expect
        .poll(async () => {
          const order = await caseStudyOrder(page);
          return order.indexOf(slug) - order.indexOf("froches-pepper-sauce");
        }, WITHIN_A_MINUTE)
        .toBe(-1);

      await page.getByRole("button", { name: `Move ${title} down` }).click();
      await expect(rows.last()).toContainText(title);
    });

    test("a fifth featured project is refused", async ({
      page,
      context,
    }, testInfo) => {
      await signInAs(context, "admin");
      await page.goto("/admin/projects");
      const star = page.getByRole("button", {
        name: `Featured on home: ${title}`,
      });
      await expect(star).toHaveAttribute("aria-pressed", "false");
      await star.click();
      await expect(page.getByText(TOAST.featuredLimit)).toBeVisible();
      await expect(star).toHaveAttribute("aria-pressed", "false");
      await axeBothThemes(page, testInfo, `projects-list-error-${label}`);

      await page
        .getByRole("group", { name: "Order to edit" })
        .getByRole("button", { name: "Featured on home" })
        .click();
      await expect(page.getByRole("listitem")).toHaveCount(4);
      // Role queries skip the hidden copy of the previous page that Next.js
      // keeps (React Activity); getByText would count it.
      await expect(
        page.getByRole("link", { name: title, exact: true }),
      ).toHaveCount(0);
      await axeBothThemes(page, testInfo, `projects-featured-${label}`);
    });

    test("images: alt text is required, then upload, save again, reorder, replace and delete", async ({
      page,
      context,
    }, testInfo) => {
      await signInAs(context, "admin");
      await page.goto(editorUrl);
      const heading = page.getByRole("heading", {
        level: 1,
        name: `${title} images`,
      });
      const openImages = async () => {
        await page.getByRole("link", { name: /^Images/ }).click();
        await expect(heading).toBeVisible();
      };
      // A successful save goes back to the editor with "Images saved."
      const save = async () => {
        await page.getByRole("button", { name: "Save", exact: true }).click();
        await expect(page).toHaveURL(new RegExp(`${editorUrl}$`));
        await expect(page.getByText(TOAST.imagesSaved)).toBeVisible();
      };
      const addImages = async (file: string) => {
        const [chooser] = await Promise.all([
          page.waitForEvent("filechooser"),
          page.getByRole("button", { name: "Add images" }).click(),
        ]);
        await chooser.setFiles(file);
      };
      const alts = page.getByLabel("Alt text (required)");
      const thumbs = page.locator("main ol li img");

      await openImages();
      await addImages(IMAGE);
      await expect(alts).toHaveCount(1);
      await expect(page.getByRole("progressbar")).toHaveCount(0);

      await page.getByRole("button", { name: "Save", exact: true }).click();
      await expect(
        page.getByText("Describe the image before saving."),
      ).toBeVisible();
      await expect(alts.first()).toHaveAttribute("aria-invalid", "true");
      await expect(alts.first()).toBeFocused();
      await axeBothThemes(page, testInfo, `images-alt-error-${label}`);

      await alts.first().fill("An orange test image");
      await save();
      await axeBothThemes(page, testInfo, `images-saved-${label}`);

      // The production bug (5 Dec 2026): saving the list again deleted the
      // files. Open the screen again: with nothing changed, Save does
      // nothing. Change only the alt text, so the saved image is sent again.
      await openImages();
      await expect(alts).toHaveCount(1);
      const unchanged = page.getByRole("button", { name: "Save", exact: true });
      await expect(unchanged).toHaveAttribute("aria-disabled", "true");
      // The editor's own status line can still be in the DOM, hidden, so
      // check the description Save itself carries.
      await expect(unchanged).toHaveAccessibleDescription("No changes to save");
      await alts.first().fill("An orange test image, saved again");
      await save();
      await openImages();
      await expectFilesLoad(page, thumbs, 1);
      // Storage recorded the type the browser sent.
      expect(objectMimetype(await thumbs.first().getAttribute("src"))).toBe(
        "image/png",
      );

      await addImages(IMAGE_2);
      await expect(alts).toHaveCount(2);
      await alts.nth(1).fill("A dark green test image");
      await page.getByRole("button", { name: "Move Image 2 up" }).click();
      await expect(alts.first()).toHaveValue("A dark green test image");
      await save();
      await openImages();
      await expect(alts.first()).toHaveValue("A dark green test image");
      await expectFilesLoad(page, thumbs, 2);

      // Replace the cover; its old file must be removed from Storage.
      const oldCover = await thumbs.first().getAttribute("src");
      const [chooser] = await Promise.all([
        page.waitForEvent("filechooser"),
        page.getByRole("button", { name: "Replace" }).first().click(),
      ]);
      await chooser.setFiles(IMAGE);
      await expect(page.getByRole("progressbar")).toHaveCount(0);
      await save();
      expect(oldCover).toBeTruthy();
      const gone = await page.request.get(oldCover!);
      expect(gone.status(), "old cover file").toBeGreaterThanOrEqual(400);

      await openImages();
      await expectFilesLoad(page, thumbs, 2);
      await page.getByRole("button", { name: "Delete image 2" }).click();
      await save();
      await openImages();
      await expectFilesLoad(page, thumbs, 1);
      coverUrl = (await thumbs.first().getAttribute("src")) ?? "";
    });

    test("unsaved changes ask before leaving by link, back button or closing", async ({
      page,
      context,
    }, testInfo) => {
      await signInAs(context, "admin");
      await page.goto("/admin/projects");
      await page.getByRole("link", { name: title, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`${editorUrl}$`));
      const field = page.getByLabel("Title", { exact: true });
      await field.fill(`${title} edited`);

      const dialog = page.getByRole("alertdialog", {
        name: "Leave without saving?",
      });
      await page.getByRole("link", { name: "Back to projects" }).click();
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText(
        `Your changes to ${title} will be lost.`,
      );
      await axeBothThemes(page, testInfo, `leave-dialog-${label}`);
      await dialog.getByRole("button", { name: "Keep editing" }).click();
      await expect(field).toHaveValue(`${title} edited`);

      await page.evaluate(() => window.history.back());
      await expect(dialog).toBeVisible();
      await dialog.getByRole("button", { name: "Keep editing" }).click();
      await expect(page).toHaveURL(new RegExp(`${editorUrl}$`));
      await expect(field).toHaveValue(`${title} edited`);

      // Closing the tab gets the browser's own prompt.
      const prompt = page.waitForEvent("dialog");
      await page.close({ runBeforeUnload: true });
      const beforeUnload = await prompt;
      expect(beforeUnload.type()).toBe("beforeunload");
      await beforeUnload.accept();
    });

    test("leaving without saving keeps the saved version", async ({
      page,
      context,
    }) => {
      await signInAs(context, "admin");
      await page.goto(editorUrl);
      await page
        .getByLabel("Title", { exact: true })
        .fill(`${title} discarded`);
      await page.getByRole("link", { name: "Back to projects" }).click();
      await page.getByRole("button", { name: "Leave without saving" }).click();
      await expect(page).toHaveURL(/\/admin\/projects$/);
      await expect(
        page.getByRole("link", { name: title, exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: `${title} discarded`, exact: true }),
      ).toHaveCount(0);
    });

    test("preview shows unsaved changes, then the saved version", async ({
      page,
      context,
    }, testInfo) => {
      await signInAs(context, "admin");
      await page.goto(editorUrl);
      const unsaved = `Unsaved tagline ${RUN}`;
      await page.getByLabel("Tagline").fill(unsaved);

      const [preview] = await Promise.all([
        context.waitForEvent("page"),
        page.getByRole("link", { name: "Preview" }).click(),
      ]);
      await expect(
        preview.getByRole("heading", { level: 1, name: title }),
      ).toBeVisible();
      await expect(preview.getByText(unsaved)).toBeVisible();
      await axeBothThemes(preview, testInfo, `preview-${label}`);

      // Leaving the editor closes the channel; the preview falls back.
      await page.getByRole("link", { name: "Back to projects" }).click();
      await page.getByRole("button", { name: "Leave without saving" }).click();
      await expect(
        preview.getByText(
          "Showing the saved version. Open the editor to preview unsaved changes.",
        ),
      ).toBeVisible();
      await expect(
        preview.getByText("A project made by the e2e tests."),
      ).toBeVisible();
      await expect(preview.getByText(unsaved)).toHaveCount(0);
    });

    test("deleting removes the project and its files", async ({
      page,
      context,
    }, testInfo) => {
      await signInAs(context, "admin");
      await page.goto(editorUrl);
      await page.getByRole("button", { name: "Delete project" }).click();
      const dialog = page.getByRole("alertdialog", {
        name: `Delete ${title}?`,
      });
      await expect(dialog).toContainText(
        "This removes the project, its 1 image and their files from the site. You can’t undo it.",
      );
      await axeBothThemes(page, testInfo, `delete-dialog-${label}`);
      await dialog.getByRole("button", { name: `Delete ${title}` }).click();

      await expect(page).toHaveURL(/\/admin\/projects$/);
      // Role queries skip the hidden copy of the previous page that Next.js
      // keeps (React Activity); getByText would count it.
      await expect(
        page.getByRole("link", { name: title, exact: true }),
      ).toHaveCount(0);
      await expect
        .poll(
          async () => (await publicText(page, "/projects")).text,
          WITHIN_A_MINUTE,
        )
        .not.toContain(title);
      expect(
        (await page.request.get(coverUrl)).status(),
      ).toBeGreaterThanOrEqual(400);
    });
  });
}

test.describe("editing a published project", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("refreshes its page, its title and its share image without a rebuild", async ({
    page,
    context,
  }, testInfo) => {
    await signInAs(context, "admin");
    await page.goto("/admin/projects");
    await page
      .getByRole("link", { name: "Froches Pepper Sauce", exact: true })
      .click();
    await expect(page.getByLabel("Title", { exact: true })).toHaveValue(
      "Froches Pepper Sauce",
    );
    const title = page.getByLabel("Title", { exact: true });
    const tagline = page.getByLabel("Tagline");
    const originalTagline = await tagline.inputValue();
    const shareBefore = await (
      await page.request.get("/projects/froches-pepper-sauce/share.png")
    ).body();

    // Waits for the save itself, not just a toast: the previous save's toast
    // can still be on screen when the next save starts.
    const save = async () => {
      const done = page.waitForResponse(
        (response) =>
          response.request().method() === "POST" &&
          new URL(response.url()).pathname.startsWith("/admin/projects/"),
      );
      await page.getByRole("button", { name: "Save changes" }).click();
      await done;
      await expect(page.getByText(TOAST.savedLive)).toBeVisible();
    };

    // FR-6.4: refreshed by cache tag within 60 seconds. Polling keeps the
    // test to that promise; a refresh that is lost still fails it.
    const page60 = (expected: string) =>
      expect
        .poll(
          async () =>
            (await publicText(page, "/projects/froches-pepper-sauce")).text,
          WITHIN_A_MINUTE,
        )
        .toContain(expected);

    // Unique per run: the share image shows only the title and one-liner, so
    // a repeated title would give the same bytes as an earlier run's image.
    const edited = `Froches Pepper Sauce ${RUN}`;
    try {
      await title.fill(edited);
      await tagline.fill(`Edited by the e2e tests ${RUN}.`);
      await save();

      await waitedFor(testInfo, "edited page", async () => {
        await page60(`Edited by the e2e tests ${RUN}.`);
        await page60(`<title>${edited} · Favour Michael</title>`);
        await page60(
          `<meta property="og:title" content="${edited} · Favour Michael"/>`,
        );
      });
      await waitedFor(testInfo, "edited share image", () =>
        expect
          .poll(async () => {
            const share = await page.request.get(
              "/projects/froches-pepper-sauce/share.png",
            );
            expect(share.headers()["content-type"]).toBe("image/png");
            return Buffer.compare(await share.body(), shareBefore);
          }, WITHIN_A_MINUTE)
          .not.toBe(0),
      );
    } finally {
      await title.fill("Froches Pepper Sauce");
      await tagline.fill(originalTagline);
      await save();
    }
    await waitedFor(testInfo, "restored page", () =>
      page60("<title>Froches Pepper Sauce · Favour Michael</title>"),
    );
  });
});

test.describe("a published gallery", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  // Images that only saved are not enough (5 Dec 2026: production rows pointed
  // at deleted files). The public case study must load and decode them.
  // Two images, so the same visit checks autoplay (FR-2.4).
  test("shows uploaded images on the public case study, which play and pause", async ({
    page,
    context,
  }) => {
    const alt = `Public gallery check ${RUN}`;
    const alt2 = `Public gallery check two ${RUN}`;
    await signInAs(context, "admin");
    await page.goto("/admin/projects");
    await page
      .getByRole("link", { name: "Froches Pepper Sauce", exact: true })
      .click();
    await expect(page).toHaveURL(/\/admin\/projects\/[0-9a-f-]{36}$/);
    const editor = new URL(page.url()).pathname;
    const save = async () => {
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`${editor}$`));
      await expect(page.getByText(TOAST.imagesSaved)).toBeVisible();
    };
    await page.getByRole("link", { name: /^Images/ }).click();
    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser"),
      page.getByRole("button", { name: "Add images" }).click(),
    ]);
    await chooser.setFiles([IMAGE, IMAGE_2]);
    // Two files compress and upload one after the other.
    await expect(page.getByRole("progressbar")).toHaveCount(0, {
      timeout: 30_000,
    });
    await page.getByLabel("Alt text (required)").nth(-2).fill(alt);
    await page.getByLabel("Alt text (required)").last().fill(alt2);
    await save();

    try {
      const visitor = await page.context().browser()!.newPage();
      await expect
        .poll(async () => {
          await visitor.goto(
            new URL("/projects/froches-pepper-sauce", page.url()).href,
          );
          return visitor.getByRole("img", { name: alt }).count();
        }, WITHIN_A_MINUTE)
        .toBeGreaterThan(0);
      const image = visitor.getByRole("img", { name: alt }).first();
      await image.scrollIntoViewIfNeeded();
      await expect
        .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
        .toBeGreaterThan(0);
      // The optimised copy the gallery asks for is a real image too.
      const src = await image.evaluate(
        (img: HTMLImageElement) => img.currentSrc,
      );
      const response = await visitor.request.get(src);
      expect(response.status(), src).toBe(200);
      expect(response.headers()["content-type"]).toMatch(/^image\//);

      // Autoplay: it moves on by itself within 5 seconds (plus slack), and
      // Pause holds it. The mouse stays off the gallery, as hover pauses it.
      const gallery = visitor.getByRole("region", { name: /screenshots/ });
      const position = gallery.getByText(/^\d+ of \d+$/);
      await gallery.scrollIntoViewIfNeeded();
      const first = await position.textContent();
      await expect(position).not.toHaveText(first!, { timeout: 8000 });
      await gallery.getByRole("button", { name: "Pause slideshow" }).click();
      await visitor.mouse.move(0, 0);
      const paused = await position.textContent();
      await visitor.waitForTimeout(6000);
      await expect(position).toHaveText(paused!);
      await expect(
        gallery.getByRole("button", { name: "Play slideshow" }),
      ).toBeVisible();
      await visitor.close();

      // Under reduced motion it never starts; Play is offered instead.
      const reducedContext = await page
        .context()
        .browser()!
        .newContext({ reducedMotion: "reduce" });
      const still = await reducedContext.newPage();
      await still.goto(
        new URL("/projects/froches-pepper-sauce", page.url()).href,
      );
      const stillGallery = still.getByRole("region", { name: /screenshots/ });
      await stillGallery.scrollIntoViewIfNeeded();
      await expect(
        stillGallery.getByRole("button", { name: "Play slideshow" }),
      ).toBeVisible();
      await still.waitForTimeout(6000);
      await expect(stillGallery.getByText(/^\d+ of \d+$/)).toHaveText(/^1 of /);
      await reducedContext.close();
    } finally {
      // Put the gallery back as it was.
      await page.getByRole("link", { name: /^Images/ }).click();
      // Delete the images this test added, found by their alt text.
      for (const text of [alt, alt2]) {
        const added = page.getByRole("listitem").filter({
          has: page
            .getByLabel("Alt text (required)")
            .and(page.locator(`[value="${text}"]`)),
        });
        await expect(added).toHaveCount(1);
        await added.getByRole("button", { name: /^Delete / }).click();
      }
      await save();
    }
  });
});
