"use client";

import { useRouter } from "next/navigation";
import * as React from "react";
import { cn } from "@/lib/utils";

/** Hairline tables. Rows with an href are clickable as a whole and reachable by keyboard. */
export function Table({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("w-full overflow-x-auto", className)}>
      <table className="w-full border-collapse text-left text-sm">{children}</table>
    </div>
  );
}

export function THead({ children }: { children: React.ReactNode }) {
  return (
    <thead className="sticky top-0 z-[1] bg-background/95 backdrop-blur-sm">
      <tr className="border-b border-border">{children}</tr>
    </thead>
  );
}

export function TH({ children, className, align = "left" }: { children?: React.ReactNode; className?: string; align?: "left" | "right" }) {
  return (
    <th
      scope="col"
      className={cn(
        "h-10 px-4 text-[11.5px] font-medium tracking-[0.06em] whitespace-nowrap text-subtle uppercase first:pl-6 last:pr-6",
        align === "right" && "text-right",
        className,
      )}
    >
      {children}
    </th>
  );
}

export function TRow({ href, onClick, children, className }: { href?: string; onClick?: () => void; children: React.ReactNode; className?: string }) {
  const router = useRouter();
  const interactive = !!(href || onClick);
  const go = () => (href ? router.push(href) : onClick?.());
  return (
    <tr
      className={cn(
        "border-b border-border transition-colors last:border-b-0",
        interactive && "focus-ring cursor-pointer hover:bg-muted/60 focus-visible:bg-muted/60",
        className,
      )}
      tabIndex={interactive ? 0 : undefined}
      role={interactive ? "link" : undefined}
      onClick={interactive ? go : undefined}
      onKeyDown={
        interactive
          ? (e) => {
              if (e.key === "Enter") go();
            }
          : undefined
      }
    >
      {children}
    </tr>
  );
}

export function TD({ children, className, align = "left" }: { children?: React.ReactNode; className?: string; align?: "left" | "right" }) {
  return (
    <td className={cn("h-14 px-4 align-middle first:pl-6 last:pr-6", align === "right" && "text-right", className)}>{children}</td>
  );
}
