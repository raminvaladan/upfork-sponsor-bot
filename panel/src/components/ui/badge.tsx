import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex h-[22px] items-center gap-1.5 rounded-full px-2.5 text-xs font-medium whitespace-nowrap [&_svg]:size-3",
  {
    variants: {
      tone: {
        neutral: "bg-muted text-muted-foreground",
        outline: "border border-border bg-card text-foreground",
        blue: "bg-blue-soft text-blue-text",
        green: "bg-green-soft text-green-text",
        amber: "bg-amber-soft text-amber-text",
        rose: "bg-rose-soft text-rose-text",
        violet: "bg-violet-soft text-violet-text",
        solid: "bg-foreground text-background",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

const dotTones = {
  neutral: "bg-subtle",
  outline: "bg-subtle",
  blue: "bg-blue",
  green: "bg-green",
  amber: "bg-amber",
  rose: "bg-rose",
  violet: "bg-violet",
  solid: "bg-background",
} as const;

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {
  dot?: boolean;
  /** A dot that softly pulses: something live. */
  pulse?: boolean;
}

export function Badge({ className, tone, dot, pulse, children, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ tone }), className)} {...props}>
      {(dot || pulse) && (
        <span
          aria-hidden
          className={cn("size-1.5 rounded-full", dotTones[tone ?? "neutral"], pulse && "animate-pulse-dot")}
          style={pulse ? { color: "currentColor" } : undefined}
        />
      )}
      {children}
    </span>
  );
}

/** A bare status dot, for tables and lists. */
export function StatusDot({ tone = "neutral", pulse, className }: { tone?: keyof typeof dotTones; pulse?: boolean; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("inline-block size-2 shrink-0 rounded-full", dotTones[tone], pulse && "animate-pulse-dot", className)}
    />
  );
}
