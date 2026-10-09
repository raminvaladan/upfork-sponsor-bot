"use client";

import { motion } from "motion/react";
import * as React from "react";
import { partsIn } from "@/lib/time";

const DAYS = 14;
const HEIGHT = 200;

/**
 * Deliveries per day over the last two weeks, in the workspace's time zone. Until phase 2 there is nothing to count,
 * so the line runs flat along zero: a true picture, not a placeholder.
 */
export function ActivityChart({ timeZone, now, values }: { timeZone: string; now: Date; values?: number[] }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [width, setWidth] = React.useState(900);
  React.useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(240, entry.contentRect.width)));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  const data = values ?? Array.from({ length: DAYS }, () => 0);
  const max = Math.max(4, ...data);
  const padX = 8;
  const top = 12;
  const bottom = HEIGHT - 28;
  const step = (width - padX * 2) / (data.length - 1);
  const points = data.map((v, i) => [padX + i * step, bottom - (v / max) * (bottom - top)] as const);
  const line = points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${line} L${points.at(-1)![0].toFixed(1)},${bottom} L${padX},${bottom} Z`;
  const empty = data.every((v) => v === 0);

  const labels = data.map((_, i) => partsIn(timeZone, new Date(now.getTime() - (data.length - 1 - i) * 86_400_000)));

  return (
    <div ref={ref} className="relative w-full">
      <svg width="100%" height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} role="img" aria-label="Deliveries per day, last 14 days">
        <defs>
          <linearGradient id="activity-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--blue)" stopOpacity="0.14" />
            <stop offset="100%" stopColor="var(--blue)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 1, 2, 3].map((i) => {
          const y = top + ((bottom - top) / 3) * i;
          return <line key={i} x1={0} x2={width} y1={y} y2={y} stroke="var(--border)" strokeDasharray={i === 3 ? undefined : "3 5"} />;
        })}
        <motion.path
          d={area}
          fill="url(#activity-fill)"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1.1, duration: 0.6 }}
        />
        <motion.path
          d={line}
          fill="none"
          stroke="var(--blue)"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 1.6, ease: "easeOut" }}
        />
        {points.map(([x], i) =>
          // Every second day on wide screens, every fourth on narrow ones, always ending on today.
          (data.length - 1 - i) % (width < 640 ? 4 : 2) === 0 ? (
            <text key={i} x={x} y={HEIGHT - 8} textAnchor={i === 0 ? "start" : i === data.length - 1 ? "end" : "middle"} className="fill-subtle font-mono text-[10.5px]">
              {labels[i].month} {labels[i].day}
            </text>
          ) : null,
        )}
      </svg>
      {empty && (
        <div className="pointer-events-none absolute inset-x-0 top-[28%] text-center">
          <div className="font-display text-[22px] font-medium">No deliveries yet</div>
          <p className="mt-1 text-[13px] text-muted-foreground">The line starts climbing once your first bot hands out content.</p>
        </div>
      )}
    </div>
  );
}
