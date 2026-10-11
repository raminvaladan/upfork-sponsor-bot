"use client";

import { AnimatePresence, motion } from "motion/react";
import * as React from "react";
import { useLang } from "@/components/i18n/lang-provider";
import { count } from "@/lib/format";
import { LOCALE, rtl, type Lang } from "@/lib/i18n";

const HEIGHT = 220;

export interface DayValue {
  /** yyyy-mm-dd in the workspace's time zone. */
  day: string;
  count: number;
}

/** A day's label: "Oct 9", or "۱۷ مهر" kept in Persian order on the left-to-right axis. */
function label(day: string, lang: Lang) {
  const [y, m, d] = day.split("-").map(Number);
  const text = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(LOCALE[lang], { month: "short", day: "numeric", timeZone: "UTC" });
  return lang === "fa" ? rtl(text) : text;
}

/**
 * A blue line with a soft fill that draws itself in, one point per day. Hovering shows the day's number. When every
 * day is zero the line still runs along the bottom: a true picture, with a note on top saying what will fill it. Time
 * runs left to right in either language; the labels are the page's.
 */
export function ActivityChart({
  series,
  unit,
  emptyTitle,
  emptyText,
}: {
  series: DayValue[];
  unit: [one: string, many: string];
  emptyTitle: string;
  emptyText: string;
}) {
  const lang = useLang();
  const ref = React.useRef<HTMLDivElement>(null);
  const [width, setWidth] = React.useState(900);
  const [hover, setHover] = React.useState<number | null>(null);
  React.useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(240, entry.contentRect.width)));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  const data = series.length > 1 ? series : [{ day: "", count: 0 }, { day: "", count: 0 }];
  const max = Math.max(4, ...data.map((d) => d.count));
  const niceMax = Math.ceil(max / 4) * 4;
  const padX = 8;
  const top = 16;
  const bottom = HEIGHT - 30;
  const step = (width - padX * 2) / (data.length - 1);
  const points = data.map((d, i) => [padX + i * step, bottom - (d.count / niceMax) * (bottom - top)] as const);

  // A gentle curve through the points.
  const line = points
    .map(([x, y], i) => {
      if (i === 0) return `M${x.toFixed(1)},${y.toFixed(1)}`;
      const [px, py] = points[i - 1];
      const cx = (px + x) / 2;
      return `C${cx.toFixed(1)},${py.toFixed(1)} ${cx.toFixed(1)},${y.toFixed(1)} ${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  const area = `${line} L${points.at(-1)![0].toFixed(1)},${bottom} L${padX},${bottom} Z`;
  const empty = data.every((d) => d.count === 0);
  // A date label needs about 52 px: label every few days so they never run into each other.
  const every = Math.max(2, Math.ceil((data.length * 52) / width));

  const onMove = (event: React.PointerEvent<SVGSVGElement>) => {
    if (empty) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * width;
    setHover(Math.max(0, Math.min(data.length - 1, Math.round((x - padX) / step))));
  };

  const hovered = hover !== null && hover < data.length ? { point: points[hover], value: data[hover] } : null;
  const at = hovered ? hovered.point[0] / width : 0;

  return (
    <div ref={ref} className="relative w-full">
      <svg
        direction="ltr"
        width="100%"
        height={HEIGHT}
        viewBox={`0 0 ${width} ${HEIGHT}`}
        role="img"
        aria-label={`${unit[1]} ${lang === "fa" ? "در روز" : "per day"}: ${data
          .filter((d) => d.day)
          .map((d) => `${label(d.day, lang)} ${count(d.count, lang)}`)
          .join(lang === "fa" ? "، " : ", ")}`}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
        className="touch-none"
      >
        <defs>
          <linearGradient id="activity-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--blue)" stopOpacity="0.16" />
            <stop offset="100%" stopColor="var(--blue)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 1, 2, 3, 4].map((i) => {
          const y = top + ((bottom - top) / 4) * i;
          return (
            <g key={i}>
              <line x1={0} x2={width} y1={y} y2={y} stroke="var(--border)" strokeDasharray={i === 4 ? undefined : "3 5"} />
              {!empty && i < 4 && (
                <text x={width - 2} y={y - 4} textAnchor="end" className="fill-subtle font-mono text-[10px]">
                  {count(Math.round(niceMax - (niceMax / 4) * i), lang)}
                </text>
              )}
            </g>
          );
        })}
        <motion.path
          key={`area-${empty}`}
          d={area}
          fill="url(#activity-fill)"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.9, duration: 0.6 }}
        />
        <motion.path
          key={`line-${empty}`}
          d={line}
          fill="none"
          stroke="var(--blue)"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 1.4, ease: "easeOut" }}
        />
        {points.map(([x], i) =>
          (data.length - 1 - i) % every === 0 && data[i].day ? (
            <text
              key={i}
              x={x}
              y={HEIGHT - 8}
              textAnchor={i === 0 ? "start" : i === data.length - 1 ? "end" : "middle"}
              className="fill-subtle font-mono text-[10.5px]"
            >
              {label(data[i].day, lang)}
            </text>
          ) : null,
        )}
        {hovered && (
          <g>
            <line x1={hovered.point[0]} x2={hovered.point[0]} y1={top} y2={bottom} stroke="var(--border-strong)" />
            <circle cx={hovered.point[0]} cy={hovered.point[1]} r={5} fill="var(--card)" stroke="var(--blue)" strokeWidth={2} />
          </g>
        )}
      </svg>

      <AnimatePresence>
        {hovered && (
          <motion.div
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12 }}
            className="pointer-events-none absolute -top-2 rounded-lg bg-[#0a0a0a] px-2.5 py-1.5 text-xs whitespace-nowrap text-white shadow-lift dark:bg-[#fafafa] dark:text-[#0a0a0a]"
            style={{ left: `${at * 100}%`, translate: at > 0.85 ? "-100% 0" : at < 0.15 ? "0 0" : "-50% 0" }}
          >
            <span className="font-medium">{count(hovered.value.count, lang)}</span>{" "}
            {hovered.value.count === 1 ? unit[0] : unit[1]} · {label(hovered.value.day, lang)}
          </motion.div>
        )}
      </AnimatePresence>

      {empty && (
        <div className="pointer-events-none absolute inset-x-0 top-[28%] text-center">
          <div className="font-display text-[22px] font-medium">{emptyTitle}</div>
          <p className="mt-1 text-[13px] text-muted-foreground">{emptyText}</p>
        </div>
      )}
    </div>
  );
}
