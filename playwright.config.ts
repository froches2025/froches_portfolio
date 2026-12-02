import { defineConfig, devices } from "@playwright/test";

const isCI = Boolean(process.env.CI);

export default defineConfig({
  testDir: "./tests/e2e",
  // Creates the admin e2e accounts in local Supabase (tests/e2e/fixtures).
  globalSetup: "./tests/e2e/global-setup.ts",
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  reporter: isCI ? [["github"], ["html", { open: "never" }]] : "html",
  use: {
    baseURL: "http://localhost:3000",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "desktop-chromium",
      use: { ...devices["Desktop Chrome"] },
      testIgnore: /admin-content\.spec\.ts/,
    },
    {
      name: "mobile-webkit",
      use: { ...devices["iPhone 15"] },
      testIgnore: /admin-content\.spec\.ts/,
    },
    // Admin journeys that write content (step 8). They run after the public
    // tests finish, one at a time, so a draft or a reorder never changes a
    // page another test is reading. Each journey sets its own viewport
    // (360 px phone and desktop).
    {
      name: "admin-content",
      use: { ...devices["Desktop Chrome"] },
      testMatch: /admin-content\.spec\.ts/,
      dependencies: ["desktop-chromium", "mobile-webkit"],
      fullyParallel: false,
    },
  ],
  // Tests run against the production build, so `npm run build` must run first.
  webServer: {
    command: "npm run start",
    url: "http://localhost:3000",
    reuseExistingServer: !isCI,
    timeout: 60_000,
  },
});
