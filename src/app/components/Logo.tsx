/** Distill mark: three linked concepts over a highlighter stroke. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="8" fill="var(--ink)" />
      <path d="M6.5 20.5 25.5 11.5" stroke="var(--marker)" strokeWidth="7" strokeLinecap="round" />
      <path d="M10 10.5 21.5 13.5M10 10.5 15.5 22M21.5 13.5 15.5 22" stroke="var(--sheet)" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="10" cy="10.5" r="3" fill="var(--sheet)" />
      <circle cx="21.5" cy="13.5" r="2.4" fill="var(--sheet)" />
      <circle cx="15.5" cy="22" r="2.4" fill="var(--sheet)" />
    </svg>
  );
}
