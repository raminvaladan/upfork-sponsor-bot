"use client";

import { CalendarRange, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { Popover } from "radix-ui";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { plural } from "@/lib/format";
import {
  addDays,
  dayKey,
  daysBetween,
  parseDay,
  presetLabels,
  presetOf,
  presetRange,
  rangeLabel,
  type Preset,
  type StatsRange,
} from "@/lib/statistics";
import { cn } from "@/lib/utils";

const weekdays = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const presets = Object.keys(presetLabels) as Preset[];
export const maxDays = 1100;

function monthName(year: number, month: number) {
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

function shiftMonth(view: { year: number; month: number }, step: number) {
  const index = view.year * 12 + (view.month - 1) + step;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/** One month of days, Monday first, with the picked range drawn as one continuous band. */
function RangeMonth({
  view,
  from,
  to,
  today,
  onPick,
  onHover,
}: {
  view: { year: number; month: number };
  from: string | null;
  to: string | null;
  today: string;
  onPick: (day: string) => void;
  onHover: (day: string | null) => void;
}) {
  const first = new Date(Date.UTC(view.year, view.month - 1, 1)).getUTCDay();
  const lead = (first + 6) % 7;
  const days = new Date(Date.UTC(view.year, view.month, 0)).getUTCDate();
  const [low, high] = from && to ? (from <= to ? [from, to] : [to, from]) : [from, from];

  return (
    <div className="w-[252px]">
      <div className="grid grid-cols-7">
        {weekdays.map((d) => (
          <div key={d} className="grid h-7 place-items-center font-mono text-[10.5px] text-subtle uppercase">
            {d}
          </div>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`lead-${i}`} />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const day = dayKey(view.year, view.month, i + 1);
          const column = (lead + i) % 7;
          const future = day > today;
          const isEdge = day === low || day === high;
          const inside = !!low && !!high && day > low && day < high;
          const banded = !!low && !!high && low !== high && day >= low && day <= high;
          return (
            <div
              key={day}
              className={cn(
                "relative my-0.5 h-9",
                banded && "bg-blue-soft",
                banded && (day === low || column === 0 || i === 0) && "rounded-s-lg",
                banded && (day === high || column === 6 || i === days - 1) && "rounded-e-lg",
              )}
            >
              <button
                type="button"
                disabled={future}
                onClick={() => onPick(day)}
                onPointerEnter={() => onHover(day)}
                onFocus={() => onHover(day)}
                aria-pressed={isEdge}
                aria-label={new Date(Date.UTC(view.year, view.month - 1, i + 1)).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" })}
                className={cn(
                  "focus-ring relative grid size-full place-items-center rounded-lg text-[13px] tabular transition-colors",
                  isEdge ? "bg-foreground font-medium text-background" : inside ? "text-blue-text hover:bg-blue/10" : "hover:bg-muted",
                  day === today && !isEdge && "font-semibold text-blue-text",
                  future && "pointer-events-none text-border-strong",
                )}
              >
                {i + 1}
                {day === today && <span className={cn("absolute bottom-1 size-1 rounded-full", isEdge ? "bg-background" : "bg-blue")} />}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * The range of workspace days the page covers: presets on the left (each applies at once), and two months where a
 * first click starts a range and a second ends it. Days after today can't be picked.
 */
export function RangePicker({ value, onChange, today }: { value: StatsRange; onChange: (range: StatsRange) => void; today: string }) {
  const [open, setOpen] = React.useState(false);
  const [start, setStart] = React.useState<string | null>(null);
  const [end, setEnd] = React.useState<string | null>(null);
  const [hover, setHover] = React.useState<string | null>(null);
  const [view, setView] = React.useState(() => shiftMonth(parseDay(value.to), -1));
  const preset = presetOf(value, today);

  const reset = () => {
    setStart(value.from);
    setEnd(value.to);
    setHover(null);
    setView(shiftMonth(parseDay(value.to), -1));
  };

  const pick = (day: string) => {
    if (!start || end) {
      setStart(day);
      setEnd(null);
      return;
    }
    setEnd(day);
  };

  // While choosing the end, the band follows the pointer.
  const shownEnd = end ?? (start ? hover : null);
  const [low, high] = start && shownEnd ? (start <= shownEnd ? [start, shownEnd] : [shownEnd, start]) : [start, start];
  const length = low && high ? daysBetween(low, high) : 0;
  const tooLong = length > maxDays;
  const second = shiftMonth(view, 1);
  const canForward = dayKey(second.year, second.month, 1) <= today;

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) reset();
      }}
    >
      <Popover.Trigger asChild>
        <button
          type="button"
          className="focus-ring inline-flex h-9 items-center gap-2 rounded-lg border border-border-strong bg-card px-3 text-[13.5px] font-medium shadow-[0_1px_1px_rgb(0_0_0/0.03)] transition-colors hover:bg-muted data-[state=open]:bg-muted"
        >
          <CalendarRange className="size-4 text-muted-foreground" />
          <span className="tabular">{rangeLabel(value)}</span>
          {preset && <span className="hidden font-normal text-muted-foreground sm:inline">· {presetLabels[preset]}</span>}
          <ChevronDown className="size-3.5 text-subtle" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={6}
          collisionPadding={12}
          className="z-50 max-w-[calc(100vw-24px)] rounded-xl border border-border bg-card shadow-lift data-[state=open]:animate-[menu-in_140ms_cubic-bezier(0.16,1,0.3,1)]"
        >
          <div className="flex flex-col sm:flex-row">
            <ul className="flex gap-1 overflow-x-auto border-b border-border p-2 sm:w-[156px] sm:flex-col sm:overflow-visible sm:border-e sm:border-b-0">
              {presets.map((p) => (
                <li key={p}>
                  <button
                    type="button"
                    onClick={() => {
                      onChange(presetRange(p, today));
                      setOpen(false);
                    }}
                    className={cn(
                      "focus-ring flex h-8 w-full items-center rounded-md px-2.5 text-start text-[13px] whitespace-nowrap transition-colors",
                      preset === p ? "bg-foreground font-medium text-background" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    {presetLabels[p]}
                  </button>
                </li>
              ))}
            </ul>

            <div className="p-3" onPointerLeave={() => setHover(null)}>
              <div className="flex items-center justify-between px-1 pb-1">
                <button type="button" aria-label="Earlier months" onClick={() => setView((v) => shiftMonth(v, -1))} className="focus-ring grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground">
                  <ChevronLeft className="size-4" />
                </button>
                <div className="flex flex-1 justify-around font-display text-[17px] font-medium">
                  <span>{monthName(view.year, view.month)}</span>
                  <span className="hidden md:inline">{monthName(second.year, second.month)}</span>
                </div>
                <button
                  type="button"
                  aria-label="Later months"
                  disabled={!canForward}
                  onClick={() => setView((v) => shiftMonth(v, 1))}
                  className="focus-ring grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
                >
                  <ChevronRight className="size-4" />
                </button>
              </div>
              <div className="flex gap-6">
                <RangeMonth view={view} from={low} to={high} today={today} onPick={pick} onHover={setHover} />
                <div className="hidden md:block">
                  <RangeMonth view={second} from={low} to={high} today={today} onPick={pick} onHover={setHover} />
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-border pt-3">
                <span className={cn("text-[12.5px]", tooLong ? "text-rose-text" : "text-muted-foreground")}>
                  {!start
                    ? "Pick the first day"
                    : !end
                      ? "Now the last day"
                      : tooLong
                        ? `At most ${maxDays} days`
                        : `${rangeLabel({ from: low!, to: high! })} · ${plural(length, "day")}`}
                </span>
                <div className="ms-auto flex gap-2">
                  <Popover.Close asChild>
                    <Button size="sm" variant="ghost">
                      Cancel
                    </Button>
                  </Popover.Close>
                  <Button
                    size="sm"
                    disabled={!start || !end || tooLong}
                    onClick={() => {
                      if (!low || !high) return;
                      onChange({ from: low, to: high });
                      setOpen(false);
                    }}
                  >
                    Apply
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** Steps a range back or forward by its own length (never past today). */
export function stepRange(range: StatsRange, step: -1 | 1, today: string): StatsRange | null {
  const length = daysBetween(range.from, range.to);
  const from = addDays(range.from, step * length);
  const to = addDays(range.to, step * length);
  if (step > 0 && from > today) return null;
  return { from, to: to > today ? today : to };
}
