export function OrpLogo({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <rect width="32" height="32" rx="8" className="fill-zinc-100 dark:fill-zinc-900" />
      <rect
        x="0.75"
        y="0.75"
        width="30.5"
        height="30.5"
        rx="7.25"
        className="stroke-zinc-300 dark:stroke-zinc-800"
        strokeWidth="1.5"
      />
      <path
        d="M7 10.5H13.5L17.5 16L13.5 21.5H7"
        className="stroke-zinc-800 dark:stroke-zinc-200"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M17.5 16H25"
        className="stroke-emerald-600 dark:stroke-emerald-500"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <circle cx="24" cy="16" r="2.5" className="fill-emerald-600 dark:fill-emerald-500" />
      <circle cx="8" cy="10.5" r="1.5" className="fill-zinc-800 dark:fill-zinc-200" />
      <circle cx="8" cy="21.5" r="1.5" className="fill-zinc-800 dark:fill-zinc-200" />
    </svg>
  );
}
