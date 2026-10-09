import * as React from "react";
import { HatchDivider } from "@/components/ui/marks";
import { cn } from "@/lib/utils";

/** The top of every panel page: an eyebrow, a serif title, one line of explanation, and the page's main actions. */
export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <>
      <header className="flex flex-col gap-6 px-6 pt-10 pb-9 sm:px-8 lg:flex-row lg:items-end lg:justify-between lg:px-10 lg:pt-12">
        <div className="min-w-0">
          {eyebrow && <div className="mb-4 flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">{eyebrow}</div>}
          <h1 className="font-display text-[clamp(34px,4.2vw,48px)] font-medium text-balance">{title}</h1>
          {description && (
            <p className="mt-3 max-w-[64ch] text-[15px] leading-relaxed text-muted-foreground">{description}</p>
          )}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </header>
      <HatchDivider />
    </>
  );
}

/** A band of page content with the panel's side padding. */
export function PageSection({ children, className }: { children: React.ReactNode; className?: string }) {
  return <section className={cn("px-6 py-8 sm:px-8 lg:px-10", className)}>{children}</section>;
}

/** A section title inside a page: small serif heading, optional line and actions. */
export function SectionTitle({
  title,
  description,
  actions,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-5 flex flex-wrap items-end justify-between gap-3", className)}>
      <div>
        <h2 className="font-display text-[24px] font-medium">{title}</h2>
        {description && <p className="mt-1.5 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}
