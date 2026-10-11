"use client";

import { CalendarRange, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { Popover } from "radix-ui";
import * as React from "react";
import { useLang } from "@/components/i18n/lang-provider";
import { Button } from "@/components/ui/button";
import { calendarFor, leadingBlanks, type CalendarSystem, type MonthView } from "@/lib/calendar-system";
import { count, plural } from "@/lib/format";
import { LOCALE, type Copy } from "@/lib/i18n";
import { addDays, dayKey, daysBetween, parseDay, presetLabel, presetOf, presetRange, presets, rangeLabel, type StatsRange } from "@/lib/statistics";
import { cn } from "@/lib/utils";

export const maxDays = 1100;

const COPY: Copy<{
  earlier: string;
  later: string;
  pickFirst: string;
  pickLast: string;
  atMost: string;
  days: (n: number) => string;
  cancel: string;
  apply: string;
}> = {
  en: {
    earlier: "Earlier months",
    later: "Later months",
    pickFirst: "Pick the first day",
    pickLast: "Now the last day",
    atMost: `At most ${maxDays} days`,
    days: (n) => plural(n, "day", undefined, "en"),
    cancel: "Cancel",
    apply: "Apply",
  },
  fa: {
    earlier: "ماه‌های قبل",
    later: "ماه‌های بعد",
    pickFirst: "روز اول را انتخاب کنید",
    pickLast: "حالا روز آخر را",
    atMost: `حداکثر ${count(maxDays, "fa")} روز`,
    days: (n) => `${count(n, "fa")} روز`,
    cancel: "انصراف",
    apply: "اعمال",
  },
};

/**
 * One month of days in the page's calendar (lib/calendar-system.ts: Monday first in English, Saturday first and right
 * to left in Persian), with the picked range drawn as one continuous band.
 */
function RangeMonth({
  calendar,
  view,
  from,
  to,
  today,
  onPick,
  onHover,
}: {
  calendar: CalendarSystem;
  view: MonthView;
  from: string | null;
  to: string | null;
  today: string;
  onPick: (day: string) => void;
  onHover: (day: string | null) => void;
}) {
  const lang = useLang();
  const days = calendar.days(view);
  const lead = days.length ? leadingBlanks(calendar, days[0]) : 0;
  const [low, high] = from && to ? (from <= to ? [from, to] : [to, from]) : [from, from];

  return (
    <div className="w-[252px]">
      <div className="grid grid-cols-7">
        {calendar.weekdays.map((d, i) => (
          <div key={i} className="grid h-7 place-items-center font-mono text-[10.5px] text-subtle uppercase">
            {d}
          </div>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`lead-${i}`} />
        ))}
        {days.map((g, i) => {
          const day = dayKey(g.year, g.month, g.day);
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
                banded && (day === high || column === 6 || i === days.length - 1) && "rounded-e-lg",
              )}
            >
              <button
                type="button"
                disabled={future}
                onClick={() => onPick(day)}
                onPointerEnter={() => onHover(day)}
                onFocus={() => onHover(day)}
                aria-pressed={isEdge}
                aria-label={new Date(Date.UTC(g.year, g.month - 1, g.day)).toLocaleDateString(LOCALE[lang], {
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                  year: "numeric",
                  timeZone: "UTC",
                })}
                className={cn(
                  "focus-ring relative grid size-full place-items-center rounded-lg text-[13px] tabular transition-colors",
                  isEdge ? "bg-foreground font-medium text-background" : inside ? "text-blue-text hover:bg-blue/10" : "hover:bg-muted",
                  day === today && !isEdge && "font-semibold text-blue-text",
                  future && "pointer-events-none text-border-strong",
                )}
              >
                {calendar.dayNumber(i)}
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
  const lang = useLang();
  const t = COPY[lang];
  const calendar = calendarFor(lang);
  const monthBefore = (day: string) => calendar.shift(calendar.monthOf(parseDay(day)), -1);
  const [open, setOpen] = React.useState(false);
  const [start, setStart] = React.useState<string | null>(null);
  const [end, setEnd] = React.useState<string | null>(null);
  const [hover, setHover] = React.useState<string | null>(null);
  const [view, setView] = React.useState(() => monthBefore(value.to));
  const preset = presetOf(value, today);

  const reset = () => {
    setStart(value.from);
    setEnd(value.to);
    setHover(null);
    setView(monthBefore(value.to));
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
  const second = calendar.shift(view, 1);
  const secondFirst = calendar.days(second)[0];
  const canForward = !!secondFirst && dayKey(secondFirst.year, secondFirst.month, secondFirst.day) <= today;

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
          <span className="tabular">{rangeLabel(value, lang)}</span>
          {preset && <span className="hidden font-normal text-muted-foreground sm:inline">· {presetLabel(preset, lang)}</span>}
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
                    {presetLabel(p, lang)}
                  </button>
                </li>
              ))}
            </ul>

            <div className="p-3" onPointerLeave={() => setHover(null)}>
              <div className="flex items-center justify-between px-1 pb-1">
                <button
                  type="button"
                  aria-label={t.earlier}
                  onClick={() => setView((v) => calendar.shift(v, -1))}
                  className="focus-ring grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <ChevronLeft className="size-4" />
                </button>
                <div className="flex flex-1 justify-around font-display text-[17px] font-medium">
                  <span>{calendar.title(view)}</span>
                  <span className="hidden md:inline">{calendar.title(second)}</span>
                </div>
                <button
                  type="button"
                  aria-label={t.later}
                  disabled={!canForward}
                  onClick={() => setView((v) => calendar.shift(v, 1))}
                  className="focus-ring grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
                >
                  <ChevronRight className="size-4" />
                </button>
              </div>
              <div className="flex gap-6">
                <RangeMonth calendar={calendar} view={view} from={low} to={high} today={today} onPick={pick} onHover={setHover} />
                <div className="hidden md:block">
                  <RangeMonth calendar={calendar} view={second} from={low} to={high} today={today} onPick={pick} onHover={setHover} />
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-border pt-3">
                <span className={cn("text-[12.5px]", tooLong ? "text-rose-text" : "text-muted-foreground")}>
                  {!start ? t.pickFirst : !end ? t.pickLast : tooLong ? t.atMost : `${rangeLabel({ from: low!, to: high! }, lang)} · ${t.days(length)}`}
                </span>
                <div className="ms-auto flex gap-2">
                  <Popover.Close asChild>
                    <Button size="sm" variant="ghost">
                      {t.cancel}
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
                    {t.apply}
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
