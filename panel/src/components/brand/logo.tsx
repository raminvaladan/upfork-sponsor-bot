import { cn } from "@/lib/utils";

/** The mark: an open gate with the way through it, on a rounded square that follows the theme. */
export function LogoMark({ className, size = 28 }: { className?: string; size?: number }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} className={cn("shrink-0", className)} aria-hidden>
      <rect width="32" height="32" rx="9" className="fill-foreground" />
      <path
        d="M10 23.5V14.5a6 6 0 0 1 12 0v9"
        className="stroke-background"
        strokeWidth="2.2"
        strokeLinecap="round"
        fill="none"
      />
      <path d="M16 23.5v-6.25" className="stroke-background" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="16" cy="14.25" r="1.6" className="fill-background" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    // The mark, then the name, as drawn: on Persian pages too.
    <span dir="ltr" className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      <span className="text-[17px] font-semibold tracking-[-0.02em]">Sponsor Bot</span>
    </span>
  );
}
