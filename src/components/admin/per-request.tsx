import { connection } from "next/server";

// Renders nothing, but waits for the request, so the page it sits in is
// rendered per request and served no-store, never cached (FR-5.2). Wrap it in
// <Suspense> inside the page: that keeps the static part instant on a client
// navigation, which only re-renders below the shared admin layout.
export async function PerRequest() {
  await connection();
  return null;
}
