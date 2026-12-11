export function OrpLogo({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <rect width="32" height="32" rx="8" className="fill-zinc-950 dark:fill-zinc-900" />
      <rect
        x="0.75"
        y="0.75"
        width="30.5"
        height="30.5"
        rx="7.25"
        className="stroke-zinc-800"
        strokeWidth="1.5"
      />
      <path
        d="M7 10.5H13.5L17.5 16L13.5 21.5H7"
        stroke="#e4e4e7"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M17.5 16H25" stroke="#10b981" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="24" cy="16" r="2.5" fill="#10b981" />
      <circle cx="8" cy="10.5" r="1.5" fill="#e4e4e7" />
      <circle cx="8" cy="21.5" r="1.5" fill="#e4e4e7" />
    </svg>
  );
}
