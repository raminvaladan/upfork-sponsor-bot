"use client";

import { Check, ChevronRight } from "lucide-react";
import { DropdownMenu as M } from "radix-ui";
import * as React from "react";
import { cn } from "@/lib/utils";

export const Menu = M.Root;
export const MenuTrigger = M.Trigger;
export const MenuGroup = M.Group;
export const MenuSub = M.Sub;
export const MenuRadioGroup = M.RadioGroup;

const surface =
  "z-50 min-w-[200px] overflow-hidden rounded-xl border border-border bg-card p-1 shadow-lift data-[state=open]:animate-[menu-in_140ms_cubic-bezier(0.16,1,0.3,1)]";

const item =
  "relative flex h-9 cursor-default items-center gap-2.5 rounded-lg px-2.5 text-[13.5px] text-foreground outline-none select-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-muted [&_svg]:size-4 [&_svg]:text-muted-foreground";

export function MenuContent({
  children,
  className,
  align = "start",
  side = "bottom",
}: {
  children: React.ReactNode;
  className?: string;
  align?: "start" | "center" | "end";
  side?: "top" | "right" | "bottom" | "left";
}) {
  return (
    <M.Portal>
      <M.Content align={align} side={side} sideOffset={6} collisionPadding={12} className={cn(surface, className)}>
        {children}
      </M.Content>
    </M.Portal>
  );
}

export function MenuItem({
  className,
  tone,
  ...props
}: React.ComponentProps<typeof M.Item> & { tone?: "danger" }) {
  return (
    <M.Item
      className={cn(item, tone === "danger" && "text-rose-text data-[highlighted]:bg-rose-soft [&_svg]:text-rose-text", className)}
      {...props}
    />
  );
}

export function MenuRadioItem({ className, children, ...props }: React.ComponentProps<typeof M.RadioItem>) {
  return (
    <M.RadioItem className={cn(item, "pe-8", className)} {...props}>
      {children}
      <M.ItemIndicator className="absolute inset-e-2.5">
        <Check className="size-4 text-foreground!" />
      </M.ItemIndicator>
    </M.RadioItem>
  );
}

export function MenuSubTrigger({ className, children, ...props }: React.ComponentProps<typeof M.SubTrigger>) {
  return (
    <M.SubTrigger className={cn(item, "data-[state=open]:bg-muted", className)} {...props}>
      {children}
      <ChevronRight className="ms-auto size-4" />
    </M.SubTrigger>
  );
}

export function MenuSubContent({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <M.Portal>
      <M.SubContent sideOffset={6} collisionPadding={12} className={cn(surface, className)}>
        {children}
      </M.SubContent>
    </M.Portal>
  );
}

export function MenuLabel({ className, ...props }: React.ComponentProps<typeof M.Label>) {
  return (
    <M.Label
      className={cn("px-2.5 pt-2 pb-1 text-[11px] font-medium tracking-[0.08em] text-subtle uppercase", className)}
      {...props}
    />
  );
}

export function MenuSeparator({ className }: { className?: string }) {
  return <M.Separator className={cn("-mx-1 my-1 h-px bg-border", className)} />;
}
