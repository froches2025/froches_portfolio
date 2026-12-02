"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ComponentProps,
} from "react";
import { ConfirmDialog } from "./confirm-dialog";

// FR-6.8: leaving a form with unsaved changes asks first. Three ways out are
// covered while the form is dirty:
// - links inside the app use GuardedLink, whose onNavigate cancels the
//   client navigation and asks;
// - the browser's back button: the guard catches the history pop before the
//   router does, steps forward again and asks; "Leave" then goes back;
// - reload, close and typed addresses get the browser's own beforeunload
//   prompt (browsers allow no custom text there).

type Guard = { leave: (go: () => void) => void; dirty: boolean };
const GuardContext = createContext<Guard>({
  leave: (go) => go(),
  dirty: false,
});

export function UnsavedGuard({
  dirty,
  name,
  onDiscard,
  children,
}: {
  dirty: boolean;
  /** Runs when Favour chooses "Leave without saving" (cleans up uploads). */
  onDiscard?: () => void;
  /** The project's name, as in "Your changes to AidReady will be lost." */
  name: string;
  children: React.ReactNode;
}) {
  const [pending, setPending] = useState<(() => void) | null>(null);
  const leave = useCallback(
    (go: () => void) => {
      if (dirty) setPending(() => go);
      else go();
    },
    [dirty],
  );

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Older browsers need returnValue set to show the prompt.
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  useEffect(() => {
    if (!dirty) return;
    // Runs before Next.js's own popstate listener (capture listeners fire
    // first at the target), so Back can be undone before the router moves.
    let restoring = false;
    let leaving = false;
    const onPopState = (event: PopStateEvent) => {
      if (leaving) return;
      event.stopImmediatePropagation();
      if (restoring) {
        restoring = false;
        return;
      }
      restoring = true;
      window.history.forward();
      setPending(() => () => {
        leaving = true;
        window.history.back();
      });
    };
    window.addEventListener("popstate", onPopState, { capture: true });
    return () =>
      window.removeEventListener("popstate", onPopState, { capture: true });
  }, [dirty]);

  return (
    <GuardContext.Provider value={{ leave, dirty }}>
      {children}
      <ConfirmDialog
        open={pending !== null}
        tone="leave"
        title="Leave without saving?"
        description={`Your changes to ${name} will be lost.`}
        cancelLabel="Keep editing"
        confirmLabel="Leave without saving"
        onCancel={() => setPending(null)}
        onConfirm={() => {
          const go = pending;
          setPending(null);
          onDiscard?.();
          go?.();
        }}
      />
    </GuardContext.Provider>
  );
}

export function useUnsavedGuard() {
  return useContext(GuardContext);
}

// A Link that asks before leaving a dirty form. Outside an UnsavedGuard it is
// a plain Link.
export function GuardedLink({
  href,
  ...props
}: ComponentProps<typeof Link> & { href: string }) {
  const { leave, dirty } = useUnsavedGuard();
  const router = useRouter();
  return (
    <Link
      href={href}
      {...props}
      onNavigate={(event) => {
        if (!dirty) return;
        event.preventDefault();
        leave(() => router.push(href));
      }}
    />
  );
}
