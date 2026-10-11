"use client";

import { motion, useInView, useMotionValue, useTransform, animate } from "motion/react";
import * as React from "react";
import { count as formatCount } from "@/lib/format";
import { cn, initials, tintFor, type Tint } from "@/lib/utils";

/* ── Stat cell: a number with a 1px accent bar down its left edge ─────────────────────────────────── */

const barTones = {
  neutral: "bg-foreground",
  blue: "bg-blue",
  green: "bg-green",
  amber: "bg-amber",
  rose: "bg-rose",
  violet: "bg-violet",
} as const;

export function Stat({
  label,
  value,
  also,
  hint,
  delta,
  tone = "neutral",
  className,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  /** A second figure under the value: a sum's other coin ("+ 90 TRX"). */
  also?: React.ReactNode;
  hint?: React.ReactNode;
  delta?: { value: string; direction: "up" | "down" | "flat" };
  tone?: keyof typeof barTones;
  className?: string;
}) {
  return (
    <div className={cn("relative ps-4", className)}>
      <span aria-hidden className={cn("absolute top-0.5 bottom-0.5 inset-s-0 w-px", barTones[tone])} />
      <div className="text-[13px] text-muted-foreground">{label}</div>
      <div className="mt-2 flex items-baseline gap-2">
        <span className="font-display tabular text-[38px] font-medium">{value}</span>
        {delta && (
          <span
            className={cn(
              "font-mono text-xs",
              delta.direction === "up" && "text-green-text",
              delta.direction === "down" && "text-rose-text",
              delta.direction === "flat" && "text-muted-foreground",
            )}
          >
            {delta.direction === "up" ? "↑" : delta.direction === "down" ? "↓" : "→"} {delta.value}
          </span>
        )}
      </div>
      {also && <div className="-mt-0.5 font-display tabular text-[17px] text-muted-foreground">{also}</div>}
      {hint && <div className="mt-1.5 text-[12.5px] leading-snug text-muted-foreground">{hint}</div>}
    </div>
  );
}

/** Counts up to a number the first time it scrolls into view. */
export function CountUp({ to, format = (n) => formatCount(Math.round(n)) }: { to: number; format?: (n: number) => string }) {
  const ref = React.useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const count = useMotionValue(0);
  const text = useTransform(count, (n) => format(n));
  React.useEffect(() => {
    if (!inView) return;
    const controls = animate(count, to, { duration: 1.1, ease: [0.16, 1, 0.3, 1] });
    return () => controls.stop();
  }, [count, inView, to]);
  return <motion.span ref={ref}>{text}</motion.span>;
}

/* ── Segmented progress: short dashes, the first ones green, a dot where you are ─────────────────── */

export function ProgressDashes({
  total,
  done,
  className,
  label,
}: {
  total: number;
  done: number;
  className?: string;
  label?: string;
}) {
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={done}
      aria-label={label}
      className={cn("flex items-center gap-1", className)}
    >
      {Array.from({ length: total }, (_, i) => (
        <React.Fragment key={i}>
          {i === done && done < total ? (
            <span className="size-2 shrink-0 rounded-full border-2 border-green bg-card" />
          ) : null}
          <span
            className={cn(
              "h-[3px] flex-1 rounded-full transition-colors duration-500",
              i < done ? "bg-green" : "bg-border-strong",
            )}
            style={{ transitionDelay: `${i * 40}ms` }}
          />
        </React.Fragment>
      ))}
    </div>
  );
}

/* ── Mini calendar chip: a weekday strip over a big day number ───────────────────────────────────── */

const chipStrips: Record<Tint | "neutral", string> = {
  neutral: "bg-foreground text-background",
  blue: "bg-blue text-white",
  green: "bg-green text-white",
  violet: "bg-violet text-white",
  amber: "bg-amber text-white",
  rose: "bg-rose text-white",
};

export function CalendarChip({ weekday, day, tone = "rose", className }: { weekday: string; day: string | number; tone?: Tint | "neutral"; className?: string }) {
  return (
    <span className={cn("inline-flex w-11 shrink-0 flex-col overflow-hidden rounded-lg border border-border bg-card text-center shadow-[0_1px_2px_rgb(0_0_0/0.05)]", className)}>
      <span className={cn("py-[2px] text-[9px] font-semibold tracking-[0.12em] uppercase", chipStrips[tone])}>{weekday}</span>
      <span className="font-display tabular py-1 text-[19px] font-medium">{day}</span>
    </span>
  );
}

/* ── Avatar: initials on a tint that is stable per name ──────────────────────────────────────────── */

const avatarTints: Record<Tint, string> = {
  blue: "bg-blue-soft text-blue-text",
  green: "bg-green-soft text-green-text",
  violet: "bg-violet-soft text-violet-text",
  amber: "bg-amber-soft text-amber-text",
  rose: "bg-rose-soft text-rose-text",
};

export function Avatar({ name, size = 32, className }: { name: string; size?: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("grid shrink-0 place-items-center rounded-full font-medium ring-1 ring-border", avatarTints[tintFor(name)], className)}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}
    >
      {initials(name)}
    </span>
  );
}

/* ── Empty state: says what this place is for and what to do next ───────────────────────────────── */

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon: React.ReactNode;
  title: React.ReactNode;
  description: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center px-6 py-14 text-center", className)}>
      <div className="relative mb-5 grid size-14 place-items-center rounded-2xl border border-border bg-card text-foreground shadow-soft [&_svg]:size-6">
        {icon}
        <span aria-hidden className="absolute -top-px -inset-s-px size-2 border-t border-s border-border-strong" />
        <span aria-hidden className="absolute -inset-e-px -bottom-px size-2 border-e border-b border-border-strong" />
      </div>
      <h3 className="font-display text-[24px] font-medium">{title}</h3>
      <p className="mt-2 max-w-[46ch] text-sm leading-relaxed text-muted-foreground">{description}</p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
