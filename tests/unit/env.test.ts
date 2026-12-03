// @vitest-environment node
import { describe, expect, it } from "vitest";
import { env, parseEnv, parseServerEnv } from "@/lib/env";

const valid = {
  NEXT_PUBLIC_SITE_URL: "https://froches.tech",
  NEXT_PUBLIC_SUPABASE_URL: "https://vkkygdflseadsodyqdbz.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_abc123",
};

describe("parseEnv", () => {
  it("accepts the production values", () => {
    expect(parseEnv(valid)).toEqual(valid);
  });

  it("accepts the local http URLs used in development and CI", () => {
    const local = {
      NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_local",
    };
    expect(parseEnv(local)).toEqual(local);
  });

  it.each(Object.keys(valid))("rejects a missing %s and names it", (name) => {
    expect(() => parseEnv({ ...valid, [name]: undefined })).toThrow(
      new RegExp(name),
    );
  });

  it("rejects an empty site URL", () => {
    expect(() => parseEnv({ ...valid, NEXT_PUBLIC_SITE_URL: "" })).toThrow(
      /NEXT_PUBLIC_SITE_URL/,
    );
  });

  it("rejects a value that is not a URL", () => {
    expect(() =>
      parseEnv({ ...valid, NEXT_PUBLIC_SITE_URL: "froches.tech" }),
    ).toThrow(/NEXT_PUBLIC_SITE_URL/);
  });

  it.each(["NEXT_PUBLIC_SITE_URL", "NEXT_PUBLIC_SUPABASE_URL"])(
    "rejects a %s that is not http or https",
    (name) => {
      expect(() =>
        parseEnv({ ...valid, [name]: "ftp://froches.tech" }),
      ).toThrow(new RegExp(name));
    },
  );

  it("rejects a secret key in the public key variable", () => {
    expect(() =>
      parseEnv({
        ...valid,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_secret_abc123",
      }),
    ).toThrow(/NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY/);
  });
});

describe("parseServerEnv", () => {
  it("accepts a CRON_SECRET of 32 characters or more", () => {
    const secret = "a".repeat(32);
    expect(parseServerEnv({ CRON_SECRET: secret })).toEqual({
      CRON_SECRET: secret,
      ADMIN_ENABLED: false,
    });
  });

  it("rejects a missing CRON_SECRET", () => {
    expect(() => parseServerEnv({})).toThrow(/CRON_SECRET/);
  });

  it("rejects a short CRON_SECRET without printing it", () => {
    const secret = "short-secret-value";
    let message = "";
    try {
      parseServerEnv({ CRON_SECRET: secret });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/CRON_SECRET/);
    expect(message).not.toContain(secret);
  });
});

describe("parseServerEnv admin variables (FR-5.1, FR-5.3)", () => {
  const CRON_SECRET = "a".repeat(32);
  const admin = {
    CRON_SECRET,
    ADMIN_ENABLED: "true",
    ADMIN_GITHUB_ID: "239020475",
    ADMIN_SESSION_SECRET: "b".repeat(32),
  };

  it("keeps the admin off when ADMIN_ENABLED is unset (previews)", () => {
    expect(parseServerEnv({ CRON_SECRET }).ADMIN_ENABLED).toBe(false);
  });

  it("accepts ADMIN_ENABLED=false without the other admin variables", () => {
    expect(
      parseServerEnv({ CRON_SECRET, ADMIN_ENABLED: "false" }).ADMIN_ENABLED,
    ).toBe(false);
  });

  it("accepts a complete admin configuration", () => {
    expect(parseServerEnv(admin)).toMatchObject({
      ADMIN_ENABLED: true,
      ADMIN_GITHUB_ID: "239020475",
    });
  });

  it.each(["ADMIN_GITHUB_ID", "ADMIN_SESSION_SECRET"])(
    "requires %s when the admin is on",
    (name) => {
      expect(() => parseServerEnv({ ...admin, [name]: undefined })).toThrow(
        new RegExp(`${name}: is required when ADMIN_ENABLED is true`),
      );
    },
  );

  it("rejects a GitHub username in place of the numeric ID", () => {
    expect(() =>
      parseServerEnv({ ...admin, ADMIN_GITHUB_ID: "froches2025" }),
    ).toThrow(/ADMIN_GITHUB_ID/);
  });

  it("rejects a short session secret without printing it", () => {
    const secret = "too-short-secret";
    expect(() =>
      parseServerEnv({ ...admin, ADMIN_SESSION_SECRET: secret }),
    ).toThrow(/ADMIN_SESSION_SECRET/);
    try {
      parseServerEnv({ ...admin, ADMIN_SESSION_SECRET: secret });
    } catch (error) {
      expect((error as Error).message).not.toContain(secret);
    }
  });

  const HOOK = "https://api.vercel.com/v1/integrations/deploy/prj_x/abc";

  it("requires the deploy hook in production (FR-6.4)", () => {
    expect(() =>
      parseServerEnv({ ...admin, VERCEL_ENV: "production" }),
    ).toThrow(/VERCEL_DEPLOY_HOOK_URL: is required in production/);
    expect(
      parseServerEnv({
        ...admin,
        VERCEL_ENV: "production",
        VERCEL_DEPLOY_HOOK_URL: HOOK,
      }).VERCEL_DEPLOY_HOOK_URL,
    ).toBe(HOOK);
  });

  it("does not need the deploy hook locally, in CI or on previews", () => {
    expect(() => parseServerEnv(admin)).not.toThrow();
    expect(() =>
      parseServerEnv({
        CRON_SECRET,
        VERCEL_ENV: "preview",
        ADMIN_ENABLED: "false",
      }),
    ).not.toThrow();
  });

  it("accepts only a Vercel deploy hook URL", () => {
    expect(() =>
      parseServerEnv({
        ...admin,
        VERCEL_DEPLOY_HOOK_URL: "https://evil.example/hook",
      }),
    ).toThrow(/VERCEL_DEPLOY_HOOK_URL/);
  });

  it("rejects anything but true or false for ADMIN_ENABLED", () => {
    expect(() => parseServerEnv({ ...admin, ADMIN_ENABLED: "yes" })).toThrow(
      /ADMIN_ENABLED/,
    );
  });
});

describe("env", () => {
  it("is parsed from process.env at import", () => {
    expect(env.NEXT_PUBLIC_SITE_URL).toBe("http://localhost:3000");
    expect(env.NEXT_PUBLIC_SUPABASE_URL).toBe("http://127.0.0.1:54321");
  });
});
