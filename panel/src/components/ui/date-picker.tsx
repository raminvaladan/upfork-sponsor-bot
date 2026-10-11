"use client";

import { CalendarDays, ChevronLeft, ChevronRight, X } from "lucide-react";
import { Popover } from "radix-ui";
import * as React from "react";
import { useLang } from "@/components/i18n/lang-provider";
import { calendarFor, leadingBlanks, type CalendarSystem, type GDay, type MonthView } from "@/lib/calendar-system";
import { LOCALE, digits, type Copy, type Lang } from "@/lib/i18n";
import { dateTime, wallClock, zonedInstant, type WallClock } from "@/lib/time";
import { cn } from "@/lib/utils";
import { useField } from "./field";
import { fieldControl } from "./input";
import { Select } from "./select";

const COPY: Copy<{
  previous: string;
  next: string;
  pickDate: string;
  pickDay: string;
  clearDate: string;
  clearDay: string;
  time: string;
  zone: string;
  done: string;
}> = {
  en: {
    previous: "Previous month",
    next: "Next month",
    pickDate: "Pick a date",
    pickDay: "Pick a day",
    clearDate: "Clear the date",
    clearDay: "Clear the day",
    time: "Time",
    zone: "your workspace’s time",
    done: "Done",
  },
  fa: {
    previous: "ماه قبل",
    next: "ماه بعد",
    pickDate: "انتخاب تاریخ",
    pickDay: "انتخاب روز",
    clearDate: "پاک کردن تاریخ",
    clearDay: "پاک کردن روز",
    time: "ساعت",
    zone: "به وقت فضای کاری شما",
    done: "تأیید",
  },
};

/** Every half hour of a day: its value always "09:30", its label in the page's digits. */
function timesIn(lang: Lang) {
  return Array.from({ length: 48 }, (_, i) => {
    const value = `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`;
    return { value, label: digits(lang, value) };
  });
}

const key = (d: GDay) => d.year * 10_000 + d.month * 100 + d.day;

/**
 * A month's header (name and arrows) over its days, in the page's calendar (lib/calendar-system.ts): Gregorian and
 * Monday first in English, Saturday first in Persian (in Persian months when CALENDAR.fa is "persian"). Shared by the date-time and the day
 * pickers; days go in and out as Gregorian dates.
 */
function MonthDays({
  calendar,
  view,
  onShift,
  isSelected,
  todayKey,
  minKey,
  onPick,
}: {
  calendar: CalendarSystem;
  view: MonthView;
  onShift: (step: number) => void;
  isSelected: (k: number) => boolean;
  todayKey: number;
  minKey: number | null;
  onPick: (day: GDay) => void;
}) {
  const t = COPY[useLang()];
  const days = calendar.days(view);
  const lead = days.length ? leadingBlanks(calendar, days[0]) : 0;
  return (
    <>
      <div className="flex items-center justify-between px-1 pb-2">
        <div className="font-display text-[18px] font-medium">{calendar.title(view)}</div>
        <div className="flex gap-0.5">
          <button type="button" aria-label={t.previous} onClick={() => onShift(-1)} className="focus-ring grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground">
            <ChevronLeft className="size-4" />
          </button>
          <button type="button" aria-label={t.next} onClick={() => onShift(1)} className="focus-ring grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground">
            <ChevronRight className="size-4" />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-7 gap-0.5">
        {calendar.weekdays.map((d) => (
          <div key={d} className="grid h-7 place-items-center font-mono text-[10.5px] text-subtle uppercase">
            {d}
          </div>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`lead-${i}`} />
        ))}
        {days.map((day, i) => {
          const k = key(day);
          const selected = isSelected(k);
          const isToday = todayKey === k;
          const blocked = minKey !== null && k < minKey;
          return (
            <button
              key={k}
              type="button"
              disabled={blocked}
              onClick={() => onPick(day)}
              className={cn(
                "focus-ring relative grid h-9 place-items-center rounded-lg text-[13px] tabular transition-colors",
                selected ? "bg-foreground font-medium text-background" : "hover:bg-muted",
                isToday && !selected && "font-semibold text-blue-text",
                blocked && "pointer-events-none text-border-strong",
              )}
            >
              {calendar.dayNumber(i)}
              {isToday && <span className={cn("absolute bottom-1 size-1 rounded-full", selected ? "bg-background" : "bg-blue")} />}
            </button>
          );
        })}
      </div>
    </>
  );
}

/** The month on show, in the page's calendar: shown for a day, or stepped to the one before or after. */
function useMonthView(calendar: CalendarSystem, initial: GDay) {
  const [view, setView] = React.useState<MonthView>(() => calendar.monthOf(initial));
  const shift = (step: number) => setView((v) => calendar.shift(v, step));
  const show = (day: GDay) => setView(calendar.monthOf(day));
  return [view, show, shift] as const;
}

/**
 * A date (and time) in the workspace's time zone, picked from a month calendar in a popover: never the browser's
 * native picker. The value is an instant; what's shown and picked is the workspace's wall clock.
 */
export function DateTimePicker({
  value,
  onChange,
  timeZone,
  min,
  placeholder,
  clearable,
  className,
  disabled,
}: {
  value: Date | null;
  onChange: (value: Date | null) => void;
  timeZone: string;
  /** Days that end before this can't be picked. */
  min?: Date;
  placeholder?: string;
  clearable?: boolean;
  className?: string;
  disabled?: boolean;
}) {
  const lang = useLang();
  const t = COPY[lang];
  const calendar = calendarFor(lang);
  const field = useField();
  const [open, setOpen] = React.useState(false);
  const now = wallClock(timeZone, new Date());
  const selected = value ? wallClock(timeZone, value) : null;
  const [view, show, shift] = useMonthView(calendar, selected ?? now);
  const minWall = min ? wallClock(timeZone, min) : null;

  const pick = (wall: WallClock) => onChange(zonedInstant(timeZone, wall));
  const minKey = minWall ? key(minWall) : null;
  const time = selected ? `${String(selected.hour).padStart(2, "0")}:${selected.minute < 30 ? "00" : "30"}` : undefined;

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) show(selected ?? now);
      }}
    >
      <div className={cn("relative", className)}>
        <Popover.Trigger asChild disabled={disabled}>
          <button
            type="button"
            {...field}
            className={cn(fieldControl, "flex h-10 items-center gap-2.5 px-3 text-start", !value && "text-subtle", clearable && value && "pe-9")}
          >
            <CalendarDays className="size-4 shrink-0 text-muted-foreground" />
            <span className="truncate">{value ? dateTime(value, timeZone, lang) : (placeholder ?? t.pickDate)}</span>
          </button>
        </Popover.Trigger>
        {clearable && value && !disabled && (
          <button
            type="button"
            aria-label={t.clearDate}
            onClick={() => onChange(null)}
            className="focus-ring absolute inset-y-0 inset-e-1.5 my-auto grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-3.5" />
          </button>
        )}
      </div>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          collisionPadding={12}
          className="z-50 w-[300px] rounded-xl border border-border bg-card p-3 shadow-lift data-[state=open]:animate-[menu-in_140ms_cubic-bezier(0.16,1,0.3,1)]"
        >
          <MonthDays
            calendar={calendar}
            view={view}
            onShift={shift}
            isSelected={(k) => !!selected && key(selected) === k}
            todayKey={key(now)}
            minKey={minKey}
            onPick={(day) => pick({ ...day, hour: selected?.hour ?? 12, minute: selected?.minute ?? 0 })}
          />
          <div className="mt-3 flex items-center gap-2 border-t border-border pt-3">
            <div className="w-[110px]">
              <Select
                value={time}
                placeholder={t.time}
                disabled={!selected}
                onValueChange={(next) => {
                  if (!selected) return;
                  const [hour, minute] = next.split(":").map(Number);
                  pick({ ...selected, hour, minute });
                }}
                options={timesIn(lang)}
                className="h-9"
              />
            </div>
            <span className="text-[11.5px] text-muted-foreground">{t.zone}</span>
            <Popover.Close asChild>
              <button type="button" className="focus-ring ms-auto h-8 rounded-lg bg-foreground px-3 text-[13px] font-medium text-background">
                {t.done}
              </button>
            </Popover.Close>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function dayText(value: string, lang: Lang) {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(LOCALE[lang], { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/**
 * A day on the workspace's calendar ("2026-10-12"), picked from a month in a popover. For dates without a time: when a
 * weekly pattern starts and ends.
 */
export function DayPicker({
  value,
  onChange,
  timeZone,
  min,
  placeholder,
  clearable,
  className,
  disabled,
}: {
  value: string | null;
  onChange: (value: string | null) => void;
  timeZone: string;
  /** The first day that can be picked, as "yyyy-mm-dd". */
  min?: string;
  placeholder?: string;
  clearable?: boolean;
  className?: string;
  disabled?: boolean;
}) {
  const lang = useLang();
  const t = COPY[lang];
  const calendar = calendarFor(lang);
  const field = useField();
  const [open, setOpen] = React.useState(false);
  const now = wallClock(timeZone, new Date());
  const selected = value ? value.split("-").map(Number) : null;
  const start: GDay = selected ? { year: selected[0], month: selected[1], day: selected[2] } : now;
  const [view, show, shift] = useMonthView(calendar, start);
  const minKey = min ? Number(min.replaceAll("-", "")) : null;

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) show(start);
      }}
    >
      <div className={cn("relative", className)}>
        <Popover.Trigger asChild disabled={disabled}>
          <button
            type="button"
            {...field}
            className={cn(fieldControl, "flex h-10 items-center gap-2.5 px-3 text-start", !value && "text-subtle", clearable && value && "pe-9")}
          >
            <CalendarDays className="size-4 shrink-0 text-muted-foreground" />
            <span className="truncate">{value ? dayText(value, lang) : (placeholder ?? t.pickDay)}</span>
          </button>
        </Popover.Trigger>
        {clearable && value && !disabled && (
          <button
            type="button"
            aria-label={t.clearDay}
            onClick={() => onChange(null)}
            className="focus-ring absolute inset-y-0 inset-e-1.5 my-auto grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-3.5" />
          </button>
        )}
      </div>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          collisionPadding={12}
          className="z-50 w-[300px] rounded-xl border border-border bg-card p-3 shadow-lift data-[state=open]:animate-[menu-in_140ms_cubic-bezier(0.16,1,0.3,1)]"
        >
          <MonthDays
            calendar={calendar}
            view={view}
            onShift={shift}
            isSelected={(k) => !!selected && key(start) === k}
            todayKey={key(now)}
            minKey={minKey}
            onPick={(day) => {
              onChange(`${day.year}-${String(day.month).padStart(2, "0")}-${String(day.day).padStart(2, "0")}`);
              setOpen(false);
            }}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
