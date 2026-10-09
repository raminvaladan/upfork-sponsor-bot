"use client";

import { Eye, EyeOff } from "lucide-react";
import * as React from "react";
import { cn } from "@/lib/utils";
import { useField } from "./field";

export const fieldControl = [
  "w-full min-w-0 rounded-lg border border-border-strong bg-card text-sm text-foreground",
  "shadow-[0_1px_1px_rgb(0_0_0/0.03)] transition-[border-color,box-shadow] duration-150",
  "placeholder:text-subtle hover:border-[color-mix(in_srgb,var(--border-strong)_60%,var(--muted-foreground))]",
  "focus-visible:border-blue focus-visible:ring-4 focus-visible:ring-(--ring) focus-visible:outline-none",
  "aria-invalid:border-rose aria-invalid:focus-visible:ring-rose/15",
  "disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground",
].join(" ");

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  /** An icon or short text inside the left edge. */
  leading?: React.ReactNode;
  /** Something inside the right edge: a unit, a button. */
  trailing?: React.ReactNode;
}

export function Input({ className, leading, trailing, ...props }: InputProps) {
  const field = useField();
  if (!leading && !trailing)
    return <input className={cn(fieldControl, "h-10 px-3", className)} {...field} {...props} />;
  return (
    <div className="relative">
      {leading && (
        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted-foreground [&_svg]:size-4">
          {leading}
        </span>
      )}
      <input
        className={cn(fieldControl, "h-10 px-3", leading && "pl-9", trailing && "pr-11", className)}
        {...field}
        {...props}
      />
      {trailing && <span className="absolute inset-y-0 right-1 flex items-center">{trailing}</span>}
    </div>
  );
}

export function PasswordInput(props: Omit<InputProps, "type" | "trailing">) {
  const [shown, setShown] = React.useState(false);
  return (
    <Input
      {...props}
      type={shown ? "text" : "password"}
      trailing={
        <button
          type="button"
          onClick={() => setShown((s) => !s)}
          className="focus-ring grid size-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          aria-label={shown ? "Hide password" : "Show password"}
          tabIndex={-1}
        >
          {shown ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      }
    />
  );
}

export function Textarea({ className, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const field = useField();
  return (
    <textarea className={cn(fieldControl, "min-h-24 px-3 py-2.5 leading-relaxed", className)} {...field} {...props} />
  );
}
