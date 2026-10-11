"use client";

import { Eye, EyeOff } from "lucide-react";
import * as React from "react";
import { useLang } from "@/components/i18n/lang-provider";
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

/** Fields whose text is always written left to right, on a Persian page too: addresses, passwords, numbers. */
const LEFT_TO_RIGHT = new Set(["email", "password", "url", "tel", "number"]);

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  /** An icon or short text inside the start edge. */
  leading?: React.ReactNode;
  /** Something inside the end edge: a unit, a button. */
  trailing?: React.ReactNode;
}

export function Input({ className, leading, trailing, dir, ...props }: InputProps) {
  const field = useField();
  // An e-mail, a password or a number reads left to right in either language, its icons with it.
  const direction = dir ?? (props.type && LEFT_TO_RIGHT.has(props.type) ? "ltr" : undefined);
  if (!leading && !trailing)
    return <input dir={direction} className={cn(fieldControl, "h-10 px-3", className)} {...field} {...props} />;
  return (
    <div className="relative" dir={direction}>
      {leading && (
        <span className="pointer-events-none absolute inset-y-0 inset-s-3 flex items-center text-muted-foreground [&_svg]:size-4">
          {leading}
        </span>
      )}
      <input
        className={cn(fieldControl, "h-10 px-3", leading && "ps-9", trailing && "pe-11", className)}
        {...field}
        {...props}
      />
      {trailing && <span className="absolute inset-y-0 inset-e-1 flex items-center">{trailing}</span>}
    </div>
  );
}

export function PasswordInput(props: Omit<InputProps, "type" | "trailing">) {
  const [shown, setShown] = React.useState(false);
  const fa = useLang() === "fa";
  return (
    <Input
      {...props}
      type={shown ? "text" : "password"}
      // Shown, it's a text field: still left to right.
      dir="ltr"
      trailing={
        <button
          type="button"
          onClick={() => setShown((s) => !s)}
          className="focus-ring grid size-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          aria-label={shown ? (fa ? "پنهان کردن رمز" : "Hide password") : fa ? "نمایش رمز" : "Show password"}
          tabIndex={-1}
        >
          {shown ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      }
    />
  );
}

export function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  const field = useField();
  return (
    <textarea className={cn(fieldControl, "min-h-24 px-3 py-2.5 leading-relaxed", className)} {...field} {...props} />
  );
}
