import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost"]);

// Loads .env.local the way `next start` does, without overriding values the
// shell or CI already set.
export function loadLocalEnv() {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
}

export function assertLocal(url: string, name: string) {
  const host = new URL(url).hostname;
  if (!LOCAL_HOSTS.has(host)) {
    throw new Error(
      `${name} points at ${host}. The admin e2e tests only run against local Supabase.`,
    );
  }
}

// Creates the e2e test accounts in local Supabase (tests/e2e/fixtures).
export default function globalSetup() {
  loadLocalEnv();
  const dbUrl =
    process.env.E2E_DATABASE_URL ??
    "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
  assertLocal(dbUrl, "E2E_DATABASE_URL");
  assertLocal(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
    "NEXT_PUBLIC_SUPABASE_URL",
  );

  execFileSync(
    "psql",
    [
      dbUrl,
      "--quiet",
      "--set",
      "ON_ERROR_STOP=1",
      "--file",
      "tests/e2e/fixtures/admin-users.sql",
    ],
    { stdio: ["ignore", "ignore", "inherit"] },
  );
}
