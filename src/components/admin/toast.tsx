"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertIcon, CheckIcon } from "./icons";

export type ToastState = { kind: "saved" | "error"; message: string } | null;

// Messages after a save (AdminDialogs). Both live regions are always in the
// page, so screen readers announce the text when it changes.
export function Toast({ toast }: { toast: ToastState }) {
  return (
    <>
      <div role="status" className="empty:hidden">
        {toast?.kind === "saved" ? (
          <p className="flex items-center gap-2.5 rounded-md bg-ink px-4 py-3.5 text-[15px] font-semibold text-ground shadow-toast">
            <CheckIcon />
            <span>{toast.message}</span>
          </p>
        ) : null}
      </div>
      <div role="alert" className="empty:hidden">
        {toast?.kind === "error" ? (
          <p className="flex items-start gap-2.5 rounded-md bg-danger-bg px-4 py-3.5 text-[15px] leading-[1.4] font-semibold text-danger">
            <AlertIcon className="flex-none" />
            <span>{toast.message}</span>
          </p>
        ) : null}
      </div>
    </>
  );
}

// Saved messages fade after a while; errors stay until the next attempt.
export function useToast(): [ToastState, (next: ToastState) => void] {
  const [toast, setToast] = useState<ToastState>(null);
  useEffect(() => {
    if (toast?.kind !== "saved") return;
    const timer = window.setTimeout(() => setToast(null), 8000);
    return () => window.clearTimeout(timer);
  }, [toast]);
  const show = useCallback((next: ToastState) => setToast(next), []);
  return [toast, show];
}
