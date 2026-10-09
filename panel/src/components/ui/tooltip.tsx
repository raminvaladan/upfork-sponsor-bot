"use client";

import { Tooltip as T } from "radix-ui";
import * as React from "react";
import { cn } from "@/lib/utils";

export const TooltipProvider = T.Provider;

/** The dark tooltip with an arrow, in both themes. */
export function Tooltip({
  content,
  children,
  side = "top",
  className,
}: {
  content: React.ReactNode;
  children: React.ReactNode;
  side?: "top" | "right" | "bottom" | "left";
  className?: string;
}) {
  return (
    <T.Root>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content
          side={side}
          sideOffset={6}
          collisionPadding={12}
          className={cn(
            "z-50 max-w-[240px] rounded-lg bg-[#0a0a0a] px-2.5 py-1.5 text-xs leading-snug text-white shadow-lift dark:bg-[#fafafa] dark:text-[#0a0a0a]",
            "origin-(--radix-tooltip-content-transform-origin) data-[state=delayed-open]:animate-[tip-in_140ms_ease-out]",
            className,
          )}
        >
          {content}
          <T.Arrow className="fill-[#0a0a0a] dark:fill-[#fafafa]" width={10} height={5} />
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}
