"use client";

import * as React from "react";
import { count } from "@/lib/format";
import { cn } from "@/lib/utils";

const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const hourLabel = (h: number) => `${String(h).padStart(2, "0")}:00`;

/** A cell's colour: solid, mixed from the card colour towards blue, so nothing see-through sits on the page. */
function shade(value: number, max: number) {
  if (value === 0 || max === 0) return undefined;
  const strength = 14 + Math.round(Math.sqrt(value / max) * 86);
  return { backgroundColor: `color-mix(in oklab, var(--blue) ${strength}%, var(--card))` };
}

/**
 * Weekday by hour of the workspace's day: 7 rows of 24 cells, darker where more happened. Hovering (or focusing) a
 * cell reads it out above the grid; otherwise the busiest hour is shown there.
 */
export function Heatmap({ values, unit }: { values: number[]; unit: [one: string, many: string] }) {
  const [active, setActive] = React.useState<number | null>(null);
  const max = Math.max(0, ...values);
  const busiest = max > 0 ? values.indexOf(max) : -1;
  const shown = active ?? busiest;
  const describe = (i: number) =>
    `${weekdays[Math.floor(i / 24)]} · ${hourLabel(i % 24)}–${hourLabel((i % 24) + 1 === 24 ? 0 : (i % 24) + 1)}`;

  return (
    <div>
      <div className="mb-4 flex min-h-5 flex-wrap items-baseline gap-x-2 text-[13px]" aria-live="polite">
        {shown < 0 ? (
          <span className="text-muted-foreground">Nothing in these days yet: the busy hours light up as people come.</span>
        ) : (
          <>
            <span className="font-mono text-[11px] tracking-wide text-subtle uppercase">{active === null ? "Busiest" : "Hour"}</span>
            <span className="font-medium">{describe(shown)}</span>
            <span className="text-muted-foreground">
              {count(values[shown])} {values[shown] === 1 ? unit[0] : unit[1]}
            </span>
          </>
        )}
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="min-w-[620px]" onPointerLeave={() => setActive(null)}>
          <div className="grid grid-cols-[40px_repeat(24,minmax(0,1fr))] gap-[3px]">
            <span />
            {Array.from({ length: 24 }, (_, h) => (
              <span key={h} className="h-5 font-mono text-[10px] leading-5 text-subtle">
                {h % 3 === 0 ? String(h).padStart(2, "0") : ""}
              </span>
            ))}
            {weekdays.map((day, d) => (
              <React.Fragment key={day}>
                <span className="flex h-7 items-center font-mono text-[10.5px] text-subtle uppercase">{day.slice(0, 3)}</span>
                {Array.from({ length: 24 }, (_, h) => {
                  const i = d * 24 + h;
                  return (
                    <button
                      key={h}
                      type="button"
                      aria-label={`${describe(i)}: ${count(values[i])} ${values[i] === 1 ? unit[0] : unit[1]}`}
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
            Less
            {[0, 0.15, 0.4, 0.7, 1].map((level) => (
              <span key={level} className={cn("size-3 rounded-[3px]", level === 0 && "bg-muted")} style={level ? shade(level * 100, 100) : undefined} />
            ))}
            More
          </div>
        </div>
      </div>
    </div>
  );
}
