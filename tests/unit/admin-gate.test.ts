import { describe, expect, it } from "vitest";
import { decideAdminRequest } from "@/lib/auth/admin-gate";

const visitor = { hasUser: false, isAdmin: false, activityFresh: false };
const stranger = { hasUser: true, isAdmin: false, activityFresh: false };
const strangerWithActivity = {
  hasUser: true,
  isAdmin: false,
  activityFresh: true,
};
const staleAdmin = { hasUser: true, isAdmin: true, activityFresh: false };
const admin = { hasUser: true, isAdmin: true, activityFresh: true };

const render = { redirectTo: null, signOut: false, touch: false };

describe("decideAdminRequest (technical-design section 6)", () => {
  it.each(["/admin", "/admin/projects", "/admin/anything/deeper"])(
    "sends a signed-out visitor on %s to sign-in",
    (path) => {
      expect(decideAdminRequest({ path, ...visitor })).toEqual({
        ...render,
        redirectTo: "/admin/sign-in",
      });
    },
  );

  it.each(["/admin/sign-in", "/admin/denied"])(
    "shows %s to a signed-out visitor",
    (path) => {
      expect(decideAdminRequest({ path, ...visitor })).toEqual(render);
    },
  );

  it.each([
    ["/admin", "/admin/denied"],
    ["/admin/sign-in", "/admin/denied"],
    ["/admin/denied", null],
  ])(
    "signs out another account on %s and shows the denied page",
    (path, redirectTo) => {
      for (const who of [stranger, strangerWithActivity]) {
        expect(decideAdminRequest({ path, ...who })).toEqual({
          ...render,
          signOut: true,
          redirectTo,
        });
      }
    },
  );

  it.each([
    ["/admin", "/admin/sign-in"],
    ["/admin/denied", "/admin/sign-in"],
    ["/admin/sign-in", null],
  ])(
    "signs out the admin after 7 days without activity on %s",
    (path, redirectTo) => {
      expect(decideAdminRequest({ path, ...staleAdmin })).toEqual({
        ...render,
        signOut: true,
        redirectTo,
      });
    },
  );

  it("lets an active admin in and refreshes the activity time", () => {
    expect(decideAdminRequest({ path: "/admin", ...admin })).toEqual({
      ...render,
      touch: true,
    });
  });

  it.each(["/admin/sign-in", "/admin/denied"])(
    "sends an active admin from %s to admin home",
    (path) => {
      expect(decideAdminRequest({ path, ...admin })).toEqual({
        ...render,
        touch: true,
        redirectTo: "/admin",
      });
    },
  );
});
