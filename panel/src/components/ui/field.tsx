"use client";

import { AnimatePresence, motion } from "motion/react";
import * as React from "react";
import { cn } from "@/lib/utils";

interface FieldContextValue {
  id: string;
  describedBy?: string;
  invalid: boolean;
}

const FieldContext = React.createContext<FieldContextValue | null>(null);

/** The id, aria-describedby and aria-invalid a control inside a Field should carry. */
export function useField() {
  const ctx = React.useContext(FieldContext);
  return ctx
    ? { id: ctx.id, "aria-describedby": ctx.describedBy, "aria-invalid": ctx.invalid || undefined }
    : {};
}

/**
 * A settings row: the label and a line of explanation on the left, the control on the right. The row goes by its own
 * width, not the screen's, so a row in a narrow card stacks instead of squeezing the control or pushing it out.
 */
export function FieldRow({
  label,
  description,
  error,
  children,
  className,
}: {
  label: React.ReactNode;
  description?: React.ReactNode;
  error?: string;
  children: React.ReactNode;
  className?: string;
}) {
  const id = React.useId();
  const messageId = `${id}-message`;
  return (
    <FieldContext.Provider value={{ id, describedBy: error ? messageId : undefined, invalid: !!error }}>
      <div className="@container">
        <div
          className={cn(
            "grid gap-3 px-6 py-5 sm:px-8 @min-[640px]:grid-cols-[minmax(200px,280px)_minmax(0,1fr)] @min-[640px]:gap-10",
            className,
          )}
        >
          <div>
            <label htmlFor={id} className="text-[14px] font-medium">
              {label}
            </label>
            {description && <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{description}</p>}
          </div>
          <div className="grid max-w-[520px] min-w-0 content-start gap-1.5">
            {children}
            <AnimatePresence initial={false}>
              {error && (
                <motion.p
                  id={messageId}
                  role="alert"
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16 }}
                  className="text-[12.5px] leading-snug text-rose-text"
                >
                  {error}
                </motion.p>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </FieldContext.Provider>
  );
}

export interface FieldProps {
  label: React.ReactNode;
  /** Shown under the label when there's no error. */
  hint?: React.ReactNode;
  error?: string;
  /** Right side of the label row: a link, a counter. */
  aside?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

export function Field({ label, hint, error, aside, className, children }: FieldProps) {
  const id = React.useId();
  const messageId = `${id}-message`;
  return (
    <FieldContext.Provider value={{ id, describedBy: error || hint ? messageId : undefined, invalid: !!error }}>
      <div className={cn("grid content-start gap-1.5", className)}>
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor={id} className="text-[13px] font-medium text-foreground">
            {label}
          </label>
          {aside && <div className="text-xs text-muted-foreground">{aside}</div>}
        </div>
        {children}
        <AnimatePresence initial={false} mode="popLayout">
          {error ? (
            <motion.p
              key="error"
              id={messageId}
              role="alert"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
              className="text-[12.5px] leading-snug text-rose-text"
            >
              {error}
            </motion.p>
          ) : hint ? (
            <motion.p
              key="hint"
              id={messageId}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="text-[12.5px] leading-snug text-muted-foreground"
            >
              {hint}
            </motion.p>
          ) : null}
        </AnimatePresence>
      </div>
    </FieldContext.Provider>
  );
}
