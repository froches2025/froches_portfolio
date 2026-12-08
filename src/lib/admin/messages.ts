// Toasts and errors from the designs (AdminDialogs) and the copy Favour
// approved on 3 Dec 2026. Kept in one place so actions and tests agree.
export const TOAST = {
  savedLive: "Saved. froches.tech updates within a minute.",
  savedDraft: "Saved. Only you can see drafts.",
  rebuilding:
    "Saved. The site is rebuilding; this page updates in 2 to 3 minutes.",
  rebuildFailed:
    "Saved, but the site could not start rebuilding. Try saving again in a minute.",
  saveFailed:
    "Couldn’t save. Your changes are still here; check your connection and try again.",
  featuredLimit: "Only 4 projects can be featured. Remove a star first.",
  imagesSaved: "Images saved.",
  deletedFilesLeft:
    "Deleted. Some image files could not be removed; they are no longer shown.",
} as const;

export type ActionResult<T extends object = object> =
  | ({ ok: true; message?: string } & T)
  | { ok: false; error?: string; fieldErrors?: Record<string, string> };

// A toast passed through the URL after a redirect (creating or deleting a
// project) is shown only if it is one of the messages above, never free text.
export function toastFromParam(
  value: string | string[] | undefined,
): { kind: "saved"; message: string } | undefined {
  const message = Array.isArray(value) ? value[0] : value;
  const known = Object.values(TOAST) as string[];
  return message && known.includes(message) && message !== TOAST.saveFailed
    ? { kind: "saved", message }
    : undefined;
}
