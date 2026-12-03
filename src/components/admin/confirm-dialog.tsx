"use client";

import { AlertDialog } from "radix-ui";
import { dangerButton, primaryButton, secondaryButton } from "./admin-header";

// The two confirmations in AdminDialogs. Radix gives the modal semantics,
// focus trap, Escape to close and focus return. The safe choice comes first
// in "leave" (Keep editing), and Cancel is the focused default in "delete".
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  tone,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
  tone: "leave" | "danger";
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const cancel = (
    <AlertDialog.Cancel
      className={tone === "leave" ? primaryButton : secondaryButton}
    >
      {cancelLabel}
    </AlertDialog.Cancel>
  );
  const confirm = (
    <AlertDialog.Action
      className={tone === "danger" ? dangerButton : secondaryButton}
      onClick={onConfirm}
    >
      {confirmLabel}
    </AlertDialog.Action>
  );
  return (
    <AlertDialog.Root open={open} onOpenChange={(next) => !next && onCancel()}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-40 bg-scrim" />
        <AlertDialog.Content className="fixed inset-x-4 top-1/2 z-50 mx-auto flex max-w-[480px] -translate-y-1/2 flex-col gap-3.5 rounded-[22px] border border-line bg-surface px-5 py-[22px] text-ink shadow-dialog">
          <AlertDialog.Title className="text-[22px] leading-[1.2] font-extrabold tracking-[-0.02em]">
            {title}
          </AlertDialog.Title>
          <AlertDialog.Description className="text-base leading-normal text-muted">
            {description}
          </AlertDialog.Description>
          <div className="mt-1 flex flex-col gap-2.5">
            {tone === "leave" ? (
              <>
                {cancel}
                {confirm}
              </>
            ) : (
              <>
                {confirm}
                {cancel}
              </>
            )}
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
