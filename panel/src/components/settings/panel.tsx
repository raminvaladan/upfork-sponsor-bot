"use client";

import * as React from "react";
import { useLang } from "@/components/i18n/lang-provider";
import { Button } from "@/components/ui/button";
import { Corners } from "@/components/ui/marks";

/** A bordered settings block: a heading, rows, and a footer that saves. */
export function Panel({
  id,
  title,
  description,
  children,
  footer,
  aside,
}: {
  id: string;
  title: string;
  description: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  aside?: React.ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="relative scroll-mt-24 border border-border">
      <Corners />
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border px-6 py-5 sm:px-8">
        <div className="min-w-0">
          <h2 id={`${id}-title`} className="font-display text-[24px] font-medium">
            {title}
          </h2>
          <p className="mt-1 text-[13.5px] text-muted-foreground">{description}</p>
        </div>
        {aside}
      </div>
      <div className="divide-y divide-border">{children}</div>
      {footer && (
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border bg-muted/40 px-6 py-3.5 sm:px-8">{footer}</div>
      )}
    </section>
  );
}

export function SaveFooter({ dirty, saving, onSave, note }: { dirty: boolean; saving: boolean; onSave: () => void; note?: string }) {
  const fa = useLang() === "fa";
  return (
    <>
      <span className="text-[12.5px] text-muted-foreground">
        {note ?? (dirty ? (fa ? "تغییرهای ذخیره‌نشده دارید." : "You have unsaved changes.") : fa ? "همه‌چیز ذخیره شده است." : "Everything is saved.")}
      </span>
      <Button size="sm" onClick={onSave} disabled={!dirty} loading={saving}>
        {fa ? "ذخیرهٔ تغییرها" : "Save changes"}
      </Button>
    </>
  );
}
