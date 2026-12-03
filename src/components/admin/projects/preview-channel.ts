// The admin preview gets the editor's unsaved form through a BroadcastChannel
// between the two tabs, in the browser only (Favour's rule, 3 Dec 2026): it
// is never sent to the server or stored, and it is gone when the tabs close.

export type PreviewForm = {
  title: string;
  slug: string;
  tagline: string;
  status: "live" | "in_development" | "archived";
  built_at: string;
  live_url: string;
  live_label: string;
  repo_url: string;
  repo_label: string;
  stack: string[];
  problem_md: string;
  role_md: string;
  approach_md: string;
  challenges_md: string;
  outcome_md: string;
};

export type PreviewMessage =
  | { type: "request" }
  | { type: "state"; form: PreviewForm }
  | { type: "closed" };

export function previewChannelName(projectId: string | null) {
  return `admin-preview:${projectId ?? "new"}`;
}

export function openPreviewChannel(projectId: string | null) {
  if (typeof BroadcastChannel === "undefined") return null;
  return new BroadcastChannel(previewChannelName(projectId));
}
