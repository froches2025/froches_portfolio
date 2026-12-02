import Link from "next/link";

// AdminHome header: the screen name and a way back to the public site.
export function AdminHeader({ title }: { title: string }) {
  return (
    <header className="flex items-center gap-3 border-b border-line bg-ground px-4 py-3">
      <h1 className="flex-1 truncate text-xl font-bold tracking-[-0.01em]">
        {title}
      </h1>
      <Link
        href="/"
        className="mi-btn flex h-11 items-center gap-1.5 rounded-sm border border-line px-3.5 text-[15px] font-semibold"
      >
        View site
        <svg
          aria-hidden="true"
          focusable="false"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
        </svg>
      </Link>
    </header>
  );
}
