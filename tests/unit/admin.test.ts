import { describe, expect, it } from "vitest";
import { isAdminUser } from "@/lib/auth/admin";
import {
  ADMIN_ID,
  adminUser,
  emailUser,
  makeUser,
  otherGithubUser,
} from "./helpers/auth";

describe("isAdminUser (FR-5.1)", () => {
  it("accepts the GitHub identity with the admin's user ID", () => {
    expect(isAdminUser(adminUser(), ADMIN_ID)).toBe(true);
  });

  it("accepts the admin when the account also has an email identity", () => {
    const user = makeUser([
      { provider: "email", id: crypto.randomUUID() },
      { provider: "github", id: ADMIN_ID },
    ]);
    expect(isAdminUser(user, ADMIN_ID)).toBe(true);
  });

  it("refuses another GitHub account", () => {
    expect(isAdminUser(otherGithubUser(), ADMIN_ID)).toBe(false);
  });

  it("refuses a non-GitHub identity that carries the same ID", () => {
    expect(isAdminUser(emailUser(), ADMIN_ID)).toBe(false);
  });

  it("never matches on a username", () => {
    const user = makeUser([{ provider: "github", id: "froches2025" }]);
    expect(isAdminUser(user, ADMIN_ID)).toBe(false);
  });

  it("ignores user_metadata, which users can edit themselves", () => {
    const user = {
      ...otherGithubUser(),
      user_metadata: { provider_id: ADMIN_ID, sub: ADMIN_ID },
    };
    expect(isAdminUser(user, ADMIN_ID)).toBe(false);
  });

  it("refuses no user, no identities and a missing admin ID", () => {
    expect(isAdminUser(null, ADMIN_ID)).toBe(false);
    expect(isAdminUser({ identities: undefined }, ADMIN_ID)).toBe(false);
    expect(isAdminUser(adminUser(), undefined)).toBe(false);
    expect(isAdminUser(adminUser(), "")).toBe(false);
  });
});
