import { SkipLink } from "@/components/public/skip-link";

// Phone first (FR-6.7); on wide screens every admin screen sits in the same
// centred column. Not part of the admin layout, because the preview must
// render the case study at its public width, inside the public shell.
export function AdminColumn({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative isolate mx-auto flex w-full max-w-[560px] flex-1 flex-col">
      <SkipLink />
      {children}
    </div>
  );
}
