export function DocuMindLogo({ className = 'w-8 h-8' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="36" height="36" rx="9" className="fill-indigo-950 dark:fill-indigo-600" />
      <path
        d="M11 8.5H20.5L25 13V26.5C25 27.0523 24.5523 27.5 24 27.5H11C10.4477 27.5 10 27.0523 10 26.5V9.5C10 8.94772 10.4477 8.5 11 8.5Z"
        className="stroke-indigo-200 dark:stroke-indigo-100"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M20 8.5V13.5H25"
        className="stroke-indigo-200 dark:stroke-indigo-100"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <circle cx="15" cy="18.5" r="1.6" className="fill-sky-400 dark:fill-sky-200" />
      <circle cx="20.5" cy="17" r="1.4" className="fill-indigo-300 dark:fill-white" />
      <circle cx="19.5" cy="22.5" r="1.4" className="fill-sky-300 dark:fill-sky-100" />
      <path
        d="M15 18.5L20.5 17M15 18.5L19.5 22.5M20.5 17L19.5 22.5"
        className="stroke-sky-300/80 dark:stroke-white/80"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  );
}
