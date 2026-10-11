"use client";

import QRCode from "qrcode";
import * as React from "react";
import { useLang } from "@/components/i18n/lang-provider";
import { cn } from "@/lib/utils";

/**
 * A QR code drawn as one crisp SVG path, worked out while rendering (no canvas, no effect). Always dark on white,
 * whatever the theme, so every phone camera reads it.
 */
export function Qr({ value, size = 160, className, label }: { value: string; size?: number; className?: string; label?: string }) {
  const lang = useLang();
  const { path, count } = React.useMemo(() => {
    const modules = QRCode.create(value, { errorCorrectionLevel: "M" }).modules;
    let d = "";
    for (let y = 0; y < modules.size; y++)
      for (let x = 0; x < modules.size; x++) if (modules.get(y, x)) d += `M${x + 2} ${y + 2}h1v1h-1z`;
    return { path: d, count: modules.size + 4 };
  }, [value]);
  return (
    <svg
      viewBox={`0 0 ${count} ${count}`}
      width={size}
      height={size}
      role="img"
      aria-label={label ?? (lang === "fa" ? "کد QR" : "QR code")}
      shapeRendering="crispEdges"
      className={cn("rounded-xl bg-white", className)}
    >
      <path d={path} fill="#0a0a0a" />
    </svg>
  );
}
