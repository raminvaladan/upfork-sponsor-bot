"use client";

import * as React from "react";
import { useLang } from "@/components/i18n/lang-provider";
import { weekdayName, weekOrder } from "@/lib/calendar";
import { count } from "@/lib/format";
import { digits, type Lang } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const longWeekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const hourLabel = (h: number, lang: Lang) => digits(lang, `${String(h).padStart(2, "0")}:00`);

/** A cell's colour: solid, mixed from the card colour towards blue, so nothing see-through sits on the page. */
function shade(value: number, max: number) {
  if (value === 0 || max === 0) return undefined;
  const strength = 14 + Math.round(Math.sqrt(value / max) * 86);
  return { backgroundColor: `color-mix(in oklab, var(--blue) ${strength}%, var(--card))` };
}

/**
 * Weekday by hour of the workspace's day: 7 rows of 24 cells, darker where more happened. Hovering (or focusing) a
 * cell reads it out above the grid; otherwise the busiest hour is shown there. The values come Monday first; the rows
 * go in the week's order on screen (Saturday first in Persian), and the hours run left to right in either language,
 * like the Overview's day.
 */
export function Heatmap({ values, unit }: { values: number[]; unit: [one: string, many: string] }) {
  const lang = useLang();
  const fa = lang === "fa";
  const [active, setActive] = React.useState<number | null>(null);
  const max = Math.max(0, ...values);
  const busiest = max > 0 ? values.indexOf(max) : -1;
  const shown = active ?? busiest;
  const dayName = (weekday: number) => (fa ? weekdayName(weekday, lang) : longWeekdays[weekday - 1]);
  const describe = (i: number) => {
    const h = i % 24;
    return `${dayName(Math.floor(i / 24) + 1)} · ${hourLabel(h, lang)}–${hourLabel(h + 1 === 24 ? 0 : h + 1, lang)}`;
  };
  const amount = (i: number) => `${count(values[i], lang)} ${values[i] === 1 ? unit[0] : unit[1]}`;

  return (
    <div>
      <div className="mb-4 flex min-h-5 flex-wrap items-baseline gap-x-2 text-[13px]" aria-live="polite">
        {shown < 0 ? (
          <span className="text-muted-foreground">
            {fa ? "در این روزها هنوز چیزی نیست: ساعت‌های شلوغ با آمدن مردم روشن می‌شوند." : "Nothing in these days yet: the busy hours light up as people come."}
          </span>
        ) : (
          <>
            <span className="font-mono text-[11px] tracking-wide text-subtle uppercase">{active === null ? (fa ? "شلوغ‌ترین" : "Busiest") : fa ? "ساعت" : "Hour"}</span>
            <span className="font-medium">{describe(shown)}</span>
            <span className="text-muted-foreground">{amount(shown)}</span>
          </>
        )}
      </div>

      <div dir="ltr" className="overflow-x-auto pb-1">
        <div className="min-w-[620px]" onPointerLeave={() => setActive(null)}>
          <div className={cn("grid gap-[3px]", fa ? "grid-cols-[56px_repeat(24,minmax(0,1fr))]" : "grid-cols-[40px_repeat(24,minmax(0,1fr))]")}>
            <span />
            {Array.from({ length: 24 }, (_, h) => (
              <span key={h} className="h-5 font-mono text-[10px] leading-5 text-subtle">
                {h % 3 === 0 ? digits(lang, String(h).padStart(2, "0")) : ""}
              </span>
            ))}
            {weekOrder(lang).map((weekday) => (
              <React.Fragment key={weekday}>
                <span dir={fa ? "rtl" : undefined} className="flex h-7 items-center font-mono text-[10.5px] text-subtle uppercase">
                  {fa ? weekdayName(weekday, lang) : longWeekdays[weekday - 1].slice(0, 3)}
                </span>
                {Array.from({ length: 24 }, (_, h) => {
                  const i = (weekday - 1) * 24 + h;
                  return (
                    <button
                      key={h}
                      type="button"
                      aria-label={`${describe(i)}: ${amount(i)}`}
                      onPointerEnter={() => setActive(i)}
                      onFocus={() => setActive(i)}
                      onBlur={() => setActive(null)}
                      className={cn(
                        "focus-ring h-7 rounded-[4px] transition-[box-shadow,transform] duration-150",
                        values[i] === 0 && "bg-muted",
                        active === i && "relative z-[1] scale-110 shadow-soft ring-1 ring-foreground/70",
                      )}
                      style={shade(values[i], max)}
                    />
                  );
                })}
              </React.Fragment>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-end gap-1.5 font-mono text-[10.5px] text-subtle">
            {fa ? "کمتر" : "Less"}
            {[0, 0.15, 0.4, 0.7, 1].map((level) => (
              <span key={level} className={cn("size-3 rounded-[3px]", level === 0 && "bg-muted")} style={level ? shade(level * 100, 100) : undefined} />
            ))}
            {fa ? "بیشتر" : "More"}
          </div>
        </div>
      </div>
    </div>
  );
}
