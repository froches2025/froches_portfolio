"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { enableDraftMode } from "@/app/(admin)/admin/actions";

// Once per page load at most: if the browser refuses the cookie (WebKit drops
// Secure cookies on http://localhost), the server keeps rendering this
// component, and without the flag every refresh would trigger another.
let tried = false;

export function DraftModeRefresh() {
  const router = useRouter();
  useEffect(() => {
    if (tried) return;
    tried = true;
    enableDraftMode().then(
      () => router.refresh(),
      // Quietly: the page still works, it is only served without the bypass.
      () => {},
    );
  }, [router]);
  return null;
}
