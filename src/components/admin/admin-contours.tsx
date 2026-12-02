// The sign-in screen's contour lines, from docs/design/source/admin/AdminSignIn.
export function AdminContours() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 390 420"
      preserveAspectRatio="xMidYMax slice"
      fill="none"
      stroke="var(--contour)"
      strokeWidth={1.4}
      className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-[420px] w-full"
    >
      <path d="M-20 380c60-40 120-20 170-60s90-110 160-120 90 20 120 10" />
      <path d="M-20 410c70-30 130-10 190-50s100-100 170-110 70 10 90 5" />
      <path d="M-20 350c50-50 110-40 150-80s80-120 150-130 110 30 150 20" />
      <path d="M-20 320c40-55 100-60 135-100s70-120 140-140 120 30 170 25" />
      <path d="M60 430c20-40 60-60 110-60s80 30 130 20 70-40 110-40" />
    </svg>
  );
}
