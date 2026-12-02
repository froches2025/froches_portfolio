import { statusLabel } from "@/lib/content/format";
import type { ProjectStatus } from "@/lib/validation/content";

const base =
  "whitespace-nowrap rounded-full px-[9px] py-[3px] text-[13px] font-semibold";

export function PublishBadge({ published }: { published: boolean }) {
  return published ? (
    <span className={`${base} bg-ok-bg text-ok-text`}>Published</span>
  ) : (
    <span className={`${base} border border-dashed border-muted text-muted`}>
      Draft
    </span>
  );
}

export function StatusBadge({ status }: { status: ProjectStatus }) {
  return (
    <span className={`${base} border border-line bg-surface text-muted`}>
      {statusLabel(status)}
    </span>
  );
}
