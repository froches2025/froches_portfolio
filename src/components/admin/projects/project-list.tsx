"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import {
  moveFeaturedProject,
  moveProject,
  setProjectFeatured,
} from "@/app/(admin)/admin/projects/actions";
import { primaryButton, iconButton } from "@/components/admin/admin-header";
import { PublishBadge, StatusBadge } from "@/components/admin/badge";
import { DownIcon, PlusIcon, StarIcon, UpIcon } from "@/components/admin/icons";
import { Toast, useToast, type ToastState } from "@/components/admin/toast";
import type { AdminProjectRow } from "@/lib/admin/projects";
import type { ActionResult } from "@/lib/admin/messages";

type Mode = "all" | "featured";

// AdminProjects: one list, two orders. "All projects" sets the order on the
// Projects page; "Featured on home" sets the order of the starred projects
// on home. Every change is saved at once by its own server action.
export function ProjectList({
  rows,
  initialToast,
}: {
  rows: AdminProjectRow[];
  initialToast?: ToastState;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("all");
  const [pending, startTransition] = useTransition();
  const [toast, showToast] = useToast();

  useEffect(() => {
    if (!initialToast) return;
    showToast(initialToast);
    window.history.replaceState(null, "", window.location.pathname);
  }, [initialToast, showToast]);

  const shown =
    mode === "all"
      ? rows
      : rows
          .filter((row) => row.is_featured)
          .sort((a, b) => (a.featured_order ?? 0) - (b.featured_order ?? 0));

  function run(action: () => Promise<ActionResult>) {
    showToast(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        showToast({ kind: "error", message: result.error ?? "" });
        return;
      }
      router.refresh();
    });
  }

  const move = (row: AdminProjectRow, up: boolean) =>
    run(() =>
      mode === "all"
        ? moveProject(row.id, up)
        : moveFeaturedProject(row.id, up),
    );

  return (
    <>
      <main
        id="main"
        tabIndex={-1}
        className="flex flex-col gap-[18px] px-4 pt-5 pb-[140px] outline-none"
      >
        <div
          role="group"
          aria-label="Order to edit"
          className="flex flex-col gap-1.5"
        >
          <span className="text-[15px] font-semibold">Order to edit</span>
          <div className="flex gap-1 rounded-md border border-line bg-surface p-1">
            {(
              [
                ["all", "All projects"],
                ["featured", "Featured on home"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={mode === value}
                onClick={() => setMode(value)}
                className={`mi-btn h-11 flex-1 cursor-pointer rounded-[10px] text-[15px] ${
                  mode === value
                    ? "bg-ink font-bold text-ground"
                    : "font-medium text-ink"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="text-[13px] text-muted">
            {mode === "all"
              ? "The star puts a project on home (up to 4). Use the arrows to set the order on the Projects page."
              : "The star puts a project on home (up to 4)."}
          </p>
        </div>

        <Toast toast={toast} />

        {shown.length === 0 ? (
          <p className="text-base text-muted">No projects yet.</p>
        ) : (
          <ol className="flex flex-col gap-3" aria-busy={pending}>
            {shown.map((row, index) => (
              <li
                key={row.id}
                className={`mi-row flex flex-col gap-3 rounded-[18px] p-4 ${
                  row.is_published
                    ? "border border-line bg-surface"
                    : "border-[1.5px] border-dashed border-line"
                }`}
              >
                <div className="flex items-start gap-3">
                  <span className="w-7 pt-0.5 text-[15px] font-bold text-muted">
                    {index + 1}
                  </span>
                  <div className="flex flex-1 flex-col gap-1.5">
                    <Link
                      href={`/admin/projects/${row.id}`}
                      className="text-lg font-bold"
                    >
                      {row.title}
                    </Link>
                    <div className="flex flex-wrap gap-2">
                      <PublishBadge published={row.is_published} />
                      {row.is_published ? (
                        <StatusBadge status={row.status} />
                      ) : null}
                    </div>
                    {row.is_published ? null : (
                      <span className="text-sm text-muted">
                        Only you can see drafts.
                      </span>
                    )}
                  </div>
                  {row.is_published ? (
                    <button
                      type="button"
                      aria-pressed={row.is_featured}
                      aria-label={`Featured on home: ${row.title}`}
                      disabled={pending}
                      onClick={() =>
                        run(() => setProjectFeatured(row.id, !row.is_featured))
                      }
                      className={`${iconButton} ${
                        row.is_featured ? "bg-accent-fill text-on-accent" : ""
                      }`}
                    >
                      <StarIcon filled={row.is_featured} />
                    </button>
                  ) : null}
                </div>
                <div className="flex items-center justify-between pl-10">
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      aria-label={`Move ${row.title} up`}
                      disabled={pending || index === 0}
                      onClick={() => move(row, true)}
                      className={iconButton}
                    >
                      <UpIcon />
                    </button>
                    <button
                      type="button"
                      aria-label={`Move ${row.title} down`}
                      disabled={pending || index === shown.length - 1}
                      onClick={() => move(row, false)}
                      className={iconButton}
                    >
                      <DownIcon />
                    </button>
                  </div>
                  <Link
                    href={`/admin/projects/${row.id}`}
                    className="flex min-h-11 items-center text-[15px] font-semibold underline"
                    aria-label={`Edit ${row.title}`}
                  >
                    Edit
                  </Link>
                </div>
              </li>
            ))}
          </ol>
        )}
      </main>
      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-surface">
        <div className="mx-auto flex max-w-[560px] gap-2.5 px-4 pt-3 pb-6">
          <Link
            href="/admin/projects/new"
            className={`${primaryButton} flex-1`}
          >
            <PlusIcon />
            New project
          </Link>
        </div>
      </div>
    </>
  );
}
