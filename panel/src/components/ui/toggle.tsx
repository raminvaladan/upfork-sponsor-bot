"use client";

import { Check } from "lucide-react";
import { Checkbox as C, Switch as S } from "radix-ui";
import * as React from "react";
import { cn } from "@/lib/utils";

export function Switch({ className, ...props }: React.ComponentProps<typeof S.Root>) {
  return (
    <S.Root
      className={cn(
        "focus-ring relative inline-flex h-[22px] w-[38px] shrink-0 cursor-pointer items-center rounded-full border border-transparent bg-border-strong transition-colors duration-200",
        "data-[state=checked]:bg-blue disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <S.Thumb className="block size-[18px] translate-x-px rounded-full bg-white shadow-[0_1px_2px_rgb(0_0_0/0.2),0_1px_6px_rgb(0_0_0/0.08)] transition-transform duration-200 ease-[cubic-bezier(0.34,1.4,0.64,1)] data-[state=checked]:translate-x-[17px] rtl:-translate-x-px rtl:data-[state=checked]:-translate-x-[17px]" />
    </S.Root>
  );
}

export function Checkbox({ className, ...props }: React.ComponentProps<typeof C.Root>) {
  return (
    <C.Root
      className={cn(
        "focus-ring grid size-[18px] shrink-0 place-items-center rounded-[5px] border border-border-strong bg-card transition-colors",
        "data-[state=checked]:border-foreground data-[state=checked]:bg-foreground data-[state=checked]:text-background",
        className,
      )}
      {...props}
    >
      <C.Indicator>
        <Check className="size-3.5" strokeWidth={3} />
      </C.Indicator>
    </C.Root>
  );
}
