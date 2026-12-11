import Link from "next/link";
import { ExternalIcon } from "./icons";

// The bar at the top of every signed-in admin screen: an optional way back
// (start), the screen name, and an optional badge or link (end).
export function AdminHeader({
  title,
  start,
  end,
}: {
  title: string;
  start?: React.ReactNode;
  end?: React.ReactNode;
}) {
  return (
    <header className="flex items-center gap-3 border-b border-line bg-ground px-4 py-3">
      {start}
      <h1 className="flex-1 truncate text-xl font-bold tracking-[-0.01em]">
        {title}
      </h1>
      {end}
    </header>
  );
}

export function ViewSiteLink() {
  return (
    <Link
      href="/"
      className="mi-btn flex h-11 items-center gap-1.5 rounded-sm border border-line px-3.5 text-[15px] font-semibold"
    >
      View site
      <ExternalIcon />
    </Link>
  );
}

// 44 px square controls with an icon, as in the designs.
export const iconButton =
  "mi-btn flex size-11 flex-none cursor-pointer items-center justify-center rounded-sm border border-line text-ink disabled:cursor-default disabled:opacity-40";

export const primaryButton =
  "mi-btn flex h-[52px] cursor-pointer items-center justify-center gap-2 rounded-md bg-accent-fill px-5 text-[17px] font-bold text-on-accent disabled:cursor-default disabled:opacity-60 aria-disabled:cursor-default aria-disabled:opacity-60";

export const secondaryButton =
  "mi-btn flex h-[52px] cursor-pointer items-center justify-center gap-2 rounded-md border border-line px-5 text-[17px] font-semibold text-ink disabled:cursor-default disabled:opacity-60";

export const dangerButton =
  "mi-btn flex h-[52px] cursor-pointer items-center justify-center gap-2 rounded-md border-[1.5px] border-danger px-5 text-[17px] font-semibold text-danger disabled:cursor-default disabled:opacity-60";
