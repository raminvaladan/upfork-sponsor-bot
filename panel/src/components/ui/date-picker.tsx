"use client";

import { CalendarDays, ChevronLeft, ChevronRight, X } from "lucide-react";
import { Popover } from "radix-ui";
import * as React from "react";
import { dateTime, wallClock, zonedInstant, type WallClock } from "@/lib/time";
import { cn } from "@/lib/utils";
import { useField } from "./field";
import { fieldControl } from "./input";
import { Select } from "./select";

const weekdays = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const times = Array.from({ length: 48 }, (_, i) => {
  const value = `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`;
  return { value, label: value };
});

function monthName(year: number, month: number) {
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

const key = (y: number, m: number, d: number) => y * 10_000 + m * 100 + d;

/** A month's header (name and arrows) over its days, Monday first. Shared by the date-time and the day pickers. */
function MonthDays({
  view,
  onShift,
  isSelected,
  todayKey,
  minKey,
  onPick,
}: {
  view: { year: number; month: number };
  onShift: (step: number) => void;
  isSelected: (k: number) => boolean;
  todayKey: number;
  minKey: number | null;
  onPick: (day: number) => void;
}) {
  const first = new Date(Date.UTC(view.year, view.month - 1, 1)).getUTCDay();
  const lead = (first + 6) % 7;
  const days = new Date(Date.UTC(view.year, view.month, 0)).getUTCDate();
  return (
    <>
      <div className="flex items-center justify-between px-1 pb-2">
        <div className="font-display text-[18px] font-medium">{monthName(view.year, view.month)}</div>
        <div className="flex gap-0.5">
          <button type="button" aria-label="Previous month" onClick={() => onShift(-1)} className="focus-ring grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground">
            <ChevronLeft className="size-4" />
          </button>
          <button type="button" aria-label="Next month" onClick={() => onShift(1)} className="focus-ring grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground">
            <ChevronRight className="size-4" />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-7 gap-0.5">
        {weekdays.map((d) => (
          <div key={d} className="grid h-7 place-items-center font-mono text-[10.5px] text-subtle uppercase">
            {d}
          </div>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`lead-${i}`} />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const day = i + 1;
          const k = key(view.year, view.month, day);
          const selected = isSelected(k);
          const isToday = todayKey === k;
          const blocked = minKey !== null && k < minKey;
          return (
            <button
              key={day}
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
              {day}
              {isToday && <span className={cn("absolute bottom-1 size-1 rounded-full", selected ? "bg-background" : "bg-blue")} />}
            </button>
          );
        })}
      </div>
    </>
  );
}

function useMonthView(initial: { year: number; month: number }) {
  const [view, setView] = React.useState(initial);
  const shift = (step: number) =>
    setView((v) => {
      const month = v.month + step;
      return month < 1 ? { year: v.year - 1, month: 12 } : month > 12 ? { year: v.year + 1, month: 1 } : { year: v.year, month };
    });
  return [view, setView, shift] as const;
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
  placeholder = "Pick a date",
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
  const field = useField();
  const [open, setOpen] = React.useState(false);
  const now = wallClock(timeZone, new Date());
  const selected = value ? wallClock(timeZone, value) : null;
  const [view, setView, shift] = useMonthView({ year: (selected ?? now).year, month: (selected ?? now).month });
  const minWall = min ? wallClock(timeZone, min) : null;

  const pick = (wall: WallClock) => onChange(zonedInstant(timeZone, wall));
  const minKey = minWall ? key(minWall.year, minWall.month, minWall.day) : null;
  const time = selected ? `${String(selected.hour).padStart(2, "0")}:${selected.minute < 30 ? "00" : "30"}` : undefined;

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setView({ year: (selected ?? now).year, month: (selected ?? now).month });
      }}
    >
      <div className={cn("relative", className)}>
        <Popover.Trigger asChild disabled={disabled}>
          <button
            type="button"
            {...field}
            className={cn(fieldControl, "flex h-10 items-center gap-2.5 px-3 text-left", !value && "text-subtle", clearable && value && "pr-9")}
          >
            <CalendarDays className="size-4 shrink-0 text-muted-foreground" />
            <span className="truncate">{value ? dateTime(value, timeZone) : placeholder}</span>
          </button>
        </Popover.Trigger>
        {clearable && value && !disabled && (
          <button
            type="button"
            aria-label="Clear the date"
            onClick={() => onChange(null)}
            className="focus-ring absolute inset-y-0 right-1.5 my-auto grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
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
            view={view}
            onShift={shift}
            isSelected={(k) => !!selected && key(selected.year, selected.month, selected.day) === k}
            todayKey={key(now.year, now.month, now.day)}
            minKey={minKey}
            onPick={(day) => pick({ year: view.year, month: view.month, day, hour: selected?.hour ?? 12, minute: selected?.minute ?? 0 })}
          />
          <div className="mt-3 flex items-center gap-2 border-t border-border pt-3">
            <div className="w-[110px]">
              <Select
                value={time}
                placeholder="Time"
                disabled={!selected}
                onValueChange={(t) => {
                  if (!selected) return;
                  const [hour, minute] = t.split(":").map(Number);
                  pick({ ...selected, hour, minute });
                }}
                options={times}
                className="h-9"
              />
            </div>
            <span className="text-[11.5px] text-muted-foreground">your workspace’s time</span>
            <Popover.Close asChild>
              <button type="button" className="focus-ring ml-auto h-8 rounded-lg bg-foreground px-3 text-[13px] font-medium text-background">
                Done
              </button>
            </Popover.Close>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function dayText(value: string) {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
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
  placeholder = "Pick a day",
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
  const field = useField();
  const [open, setOpen] = React.useState(false);
  const now = wallClock(timeZone, new Date());
  const selected = value ? value.split("-").map(Number) : null;
  const start = selected ? { year: selected[0], month: selected[1] } : { year: now.year, month: now.month };
  const [view, setView, shift] = useMonthView(start);
  const minKey = min ? Number(min.replaceAll("-", "")) : null;

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setView(start);
      }}
    >
      <div className={cn("relative", className)}>
        <Popover.Trigger asChild disabled={disabled}>
          <button
            type="button"
            {...field}
            className={cn(fieldControl, "flex h-10 items-center gap-2.5 px-3 text-left", !value && "text-subtle", clearable && value && "pr-9")}
          >
            <CalendarDays className="size-4 shrink-0 text-muted-foreground" />
            <span className="truncate">{value ? dayText(value) : placeholder}</span>
          </button>
        </Popover.Trigger>
        {clearable && value && !disabled && (
          <button
            type="button"
            aria-label="Clear the day"
            onClick={() => onChange(null)}
            className="focus-ring absolute inset-y-0 right-1.5 my-auto grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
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
            view={view}
            onShift={shift}
            isSelected={(k) => !!selected && key(selected[0], selected[1], selected[2]) === k}
            todayKey={key(now.year, now.month, now.day)}
            minKey={minKey}
            onPick={(day) => {
              onChange(`${view.year}-${String(view.month).padStart(2, "0")}-${String(day).padStart(2, "0")}`);
              setOpen(false);
            }}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
