import * as React from "react";
import { cn } from "@/lib/utils";

/** A 10×10 "+" drawn in hairlines. Sits on the corners of grids, frames and dividers. */
export function Crosshair({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <span aria-hidden className={cn("pointer-events-none absolute z-10 size-2.5", className)} style={style}>
      <span className="absolute top-1/2 inset-s-0 h-px w-full -translate-y-1/2 bg-border-strong" />
      <span className="absolute top-0 left-1/2 h-full w-px -translate-x-1/2 bg-border-strong" />
    </span>
  );
}

/** Crosshairs on all four outer corners of the nearest positioned parent. */
export function Corners({ className }: { className?: string }) {
  return (
    <>
      <Crosshair className={cn("-top-[5px] -inset-s-[5px]", className)} />
      <Crosshair className={cn("-top-[5px] -inset-e-[5px]", className)} />
      <Crosshair className={cn("-bottom-[5px] -inset-s-[5px]", className)} />
      <Crosshair className={cn("-inset-e-[5px] -bottom-[5px]", className)} />
    </>
  );
}

/** The signature separator: a band of 45° hairlines between rules, with crosshairs at its corners. */
export function HatchDivider({ className, size = "md" }: { className?: string; size?: "sm" | "md" }) {
  return (
    <div
      aria-hidden
      className={cn("relative border-y border-border bg-hatch", size === "md" ? "h-12" : "h-6", className)}
    >
      <Corners />
    </div>
  );
}

/** A small square tile holding an icon, with tiny ticks at its corners (the mega-menu tile from Vertex). */
export function IconTile({
  children,
  className,
  tone = "neutral",
}: {
  children: React.ReactNode;
  className?: string;
  tone?: "neutral" | "blue" | "green" | "amber" | "rose" | "violet";
}) {
  const tones = {
    neutral: "text-foreground bg-card",
    blue: "text-blue-text bg-blue-soft",
    green: "text-green-text bg-green-soft",
    amber: "text-amber-text bg-amber-soft",
    rose: "text-rose-text bg-rose-soft",
    violet: "text-violet-text bg-violet-soft",
  } as const;
  return (
    <span
      className={cn(
        "relative grid size-9 shrink-0 place-items-center rounded-lg border border-border [&_svg]:size-[17px]",
        tones[tone],
        className,
      )}
    >
      {children}
      <span aria-hidden className="absolute -top-px -inset-s-px size-1.5 border-t border-s border-border-strong" />
      <span aria-hidden className="absolute -inset-e-px -bottom-px size-1.5 border-e border-b border-border-strong" />
    </span>
  );
}
