"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useEffect,
  useState,
  type ComponentProps,
} from "react";
import { ConfirmDialog } from "./confirm-dialog";

// FR-6.8: leaving a form with unsaved changes asks first. Three ways out are
// covered while the form is dirty:
// - links inside the app use GuardedLink, whose onNavigate cancels the
//   client navigation and asks;
// - the browser's back button: see the history entry below;
// - reload, close and typed addresses get the browser's own beforeunload
//   prompt (browsers allow no custom text there).

const GUARD_KEY = "__adminUnsavedGuard";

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

  const dirtyRef = useRef(dirty);
  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  // The back button. Chromium runs Next.js's popstate listener before any of
  // ours (even a capture listener), so the router cannot be stopped. Instead
  // the screen keeps one extra history entry for its own URL: Back only lands
  // on this same page. Then, with unsaved changes, the entry is restored and
  // Favour is asked; without them, the guard steps back once more at once.
  useEffect(() => {
    const url = window.location.href;
    const pushGuard = () =>
      window.history.pushState(
        { ...window.history.state, [GUARD_KEY]: true },
        "",
        url,
      );
    if (!window.history.state?.[GUARD_KEY]) pushGuard();

    let leaving = false;
    const onPopState = () => {
      // Another page, or forward onto the guard entry: nothing to do.
      if (leaving || window.location.href !== url) return;
      if (window.history.state?.[GUARD_KEY]) return;
      if (dirtyRef.current) {
        pushGuard();
        // Leaving steps over the restored guard entry and this page's own.
        setPending(() => () => {
          leaving = true;
          window.history.go(-2);
        });
      } else {
        leaving = true;
        window.history.back();
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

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
