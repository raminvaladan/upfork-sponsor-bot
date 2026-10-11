"use client";

import { Download } from "lucide-react";
import { useLang } from "@/components/i18n/lang-provider";
import { cn } from "@/lib/utils";
import { buttonVariants } from "./button";

/**
 * Downloads a table as a CSV file. It's a plain link to the API (same origin, so the session cookie goes along),
 * and the server names the file; nothing is built in the browser, so the file has every row, not just this page's.
 */
export function ExportButton({
  href,
  label = "CSV",
  title,
  variant = "ghost",
  className,
}: {
  href: string;
  label?: string;
  title?: string;
  variant?: "ghost" | "secondary";
  className?: string;
}) {
  const fa = useLang() === "fa";
  return (
    <a href={href} download title={title ?? (fa ? "دانلود به صورت فایل CSV" : "Download as a CSV file")} className={cn(buttonVariants({ variant, size: "sm" }), "gap-1.5", className)}>
      <Download className="size-3.5" />
      {label}
    </a>
  );
}
