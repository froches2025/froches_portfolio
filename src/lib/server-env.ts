import "server-only";
import { parseServerEnv } from "@/lib/env";

export const serverEnv = parseServerEnv({
  CRON_SECRET: process.env.CRON_SECRET,
  ADMIN_ENABLED: process.env.ADMIN_ENABLED,
  ADMIN_GITHUB_ID: process.env.ADMIN_GITHUB_ID,
  ADMIN_SESSION_SECRET: process.env.ADMIN_SESSION_SECRET,
});
