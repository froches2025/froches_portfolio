import { ADMIN_HOME_PATH, DENIED_PATH, SIGN_IN_PATH } from "./paths";

// What the proxy does with one /admin request (FR-5.1, FR-5.3). Pure, so
// every row of the table in technical-design section 6 is unit tested.
export type GateInput = {
  path: string;
  hasUser: boolean;
  isAdmin: boolean;
  activityFresh: boolean;
};

export type GateDecision = {
  /** Where to send the browser, or null to render the requested page. */
  redirectTo: string | null;
  /** End the Supabase session and clear the activity cookie. */
  signOut: boolean;
  /** Write a new last-activity time. */
  touch: boolean;
};

const render = (extra: Partial<GateDecision> = {}): GateDecision => ({
  redirectTo: null,
  signOut: false,
  touch: false,
  ...extra,
});

export function decideAdminRequest({
  path,
  hasUser,
  isAdmin,
  activityFresh,
}: GateInput): GateDecision {
  const onSignIn = path === SIGN_IN_PATH;
  const onDenied = path === DENIED_PATH;

  if (!hasUser) {
    return onSignIn || onDenied
      ? render()
      : render({ redirectTo: SIGN_IN_PATH });
  }

  // Any account but Favour's is signed out at once.
  if (!isAdmin) {
    return render({ signOut: true, redirectTo: onDenied ? null : DENIED_PATH });
  }

  if (!activityFresh) {
    return render({
      signOut: true,
      redirectTo: onSignIn ? null : SIGN_IN_PATH,
    });
  }

  // Signed in and active: the sign-in and denied pages have nothing to offer.
  if (onSignIn || onDenied) {
    return render({ touch: true, redirectTo: ADMIN_HOME_PATH });
  }
  return render({ touch: true });
}
