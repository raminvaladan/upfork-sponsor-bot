"use client";

import { Check, DoorOpen, Megaphone, Minus, Plus, Send, X } from "lucide-react";
import * as React from "react";
import { useLang } from "@/components/i18n/lang-provider";
import { IconTile } from "@/components/ui/marks";
import { Select } from "@/components/ui/select";
import { stateFills, stateLabel, stateOrder, type AdKind, type BookingRow, type BookingState } from "@/lib/ad-shop";
import { clockLabel, parseClock, timeOptions, weekdayName, weekdayPresets, weekOrder } from "@/lib/calendar";
import { count } from "@/lib/format";
import { digits } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const kindIcons: Record<AdKind, React.ComponentType<{ className?: string }>> = {
  channelPost: Megaphone,
  gateSponsorship: DoorOpen,
  broadcast: Send,
};

export const kindTones: Record<AdKind, "blue" | "violet" | "green"> = {
  channelPost: "blue",
  gateSponsorship: "violet",
  broadcast: "green",
};

export function KindTile({ kind, className }: { kind: AdKind; className?: string }) {
  const Icon = kindIcons[kind];
  return (
    <IconTile tone={kindTones[kind]} className={className}>
      <Icon />
    </IconTile>
  );
}

/**
 * A slot's places as a row of short bars: each booked place in its booking's colour, free ones as hairline outlines.
 * The same picture everywhere a slot shows, so "how full" reads at a glance.
 */
export function CapacityBar({
  capacity,
  bookings,
  className,
  size = "md",
}: {
  capacity: number;
  bookings: Pick<BookingRow, "state">[];
  className?: string;
  size?: "sm" | "md";
}) {
  const lang = useLang();
  const sorted = [...bookings].sort((a, b) => stateOrder.indexOf(b.state) - stateOrder.indexOf(a.state));
  const shown = Math.min(capacity, 10);
  const label = lang === "fa" ? digits(lang, `${bookings.length} از ${capacity} رزرو شده`) : `${bookings.length} of ${capacity} booked`;
  return (
    <span className={cn("flex items-center gap-[3px]", className)} aria-label={label}>
      {Array.from({ length: shown }, (_, i) => {
        const booking = sorted[i];
        return (
          <span
            key={i}
            className={cn(
              "flex-1 rounded-full",
              size === "sm" ? "h-[3px] min-w-[6px]" : "h-[5px] min-w-[10px]",
              booking ? stateFills[booking.state] : "bg-border-strong/70",
            )}
          />
        );
      })}
      {capacity > shown && <span className="font-mono text-[9.5px] text-subtle">+{digits(lang, capacity - shown)}</span>}
    </span>
  );
}

/** The booking states and their colours. */
export function StateLegend({ className, counts }: { className?: string; counts?: Partial<Record<BookingState, number>> }) {
  const lang = useLang();
  return (
    <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-muted-foreground", className)}>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-[5px] w-3 rounded-full bg-border-strong/70" /> {lang === "fa" ? "آزاد" : "Free"}
      </span>
      {stateOrder.map((state) => (
        <span key={state} className="inline-flex items-center gap-1.5">
          <span className={cn("h-[5px] w-3 rounded-full", stateFills[state])} />
          {stateLabel(state, lang)}
          {counts?.[state] ? <span className="font-mono text-[11px] text-foreground">{count(counts[state], lang)}</span> : null}
        </span>
      ))}
    </div>
  );
}

/** Round chips to pick several of a few things (rate cards, bots), with a tick on the picked ones. */
export function PickChips<T extends string>({
  options,
  value,
  onChange,
  atLeastOne = true,
  className,
}: {
  options: { value: T; label: React.ReactNode; icon?: React.ReactNode; muted?: boolean }[];
  value: T[];
  onChange: (value: T[]) => void;
  atLeastOne?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap gap-1.5", className)}>
      {options.map((option) => {
        const on = value.includes(option.value);
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? (atLeastOne && value.length === 1 ? value : value.filter((v) => v !== option.value)) : [...value, option.value])}
            className={cn(
              "focus-ring inline-flex h-8 max-w-full items-center gap-1.5 rounded-full border px-3 text-[12.5px] transition-colors",
              option.icon && "ps-1",
              on ? "border-foreground bg-foreground text-background" : "border-border bg-card text-muted-foreground hover:border-border-strong hover:text-foreground",
              option.muted && !on && "opacity-60",
            )}
          >
            {option.icon}
            <span className="truncate">{option.label}</span>
            {on && <Check className="size-3 shrink-0" strokeWidth={3} />}
          </button>
        );
      })}
    </div>
  );
}

/** Times of day as removable chips, plus a themed picker to add one. */
export function TimeChips({ value, onChange, max = 24, step = 15 }: { value: number[]; onChange: (value: number[]) => void; max?: number; step?: number }) {
  const lang = useLang();
  const sorted = [...new Set(value)].sort((a, b) => a - b);
  const options = React.useMemo(() => timeOptions(step, lang), [step, lang]);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {sorted.map((t) => (
        <span key={t} className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-card pe-1 ps-2.5 font-mono text-[12.5px]">
          {clockLabel(t, lang)}
          <button
            type="button"
            aria-label={lang === "fa" ? `حذف ${clockLabel(t, lang)}` : `Remove ${clockLabel(t, lang)}`}
            onClick={() => onChange(sorted.filter((x) => x !== t))}
            className="focus-ring grid size-6 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-3" />
          </button>
        </span>
      ))}
      {sorted.length < max && (
        // Keyed by the times, so the picker is back on "+ Time" after each pick.
        <div key={sorted.join()} className="w-[112px]">
          <Select
            value={undefined}
            placeholder={lang === "fa" ? "+ ساعت" : "+ Time"}
            options={options.filter((o) => !sorted.includes(parseClock(o.value) ?? -1))}
            onValueChange={(v) => {
              const minutes = parseClock(v);
              if (minutes !== null) onChange([...sorted, minutes]);
            }}
            className="h-8 font-mono text-[12.5px]"
          />
        </div>
      )}
    </div>
  );
}

/**
 * Seven day toggles in the week's order (Monday first in English, Saturday first in Persian), with quick picks for
 * every day, the working week and the weekend.
 */
export function WeekdayPicker({ value, onChange }: { value: number[]; onChange: (value: number[]) => void }) {
  const lang = useLang();
  const set = new Set(value);
  const presets = weekdayPresets(lang);
  return (
    <div className="grid gap-2">
      <div className="flex gap-1.5">
        {weekOrder(lang).map((day) => {
          const on = set.has(day);
          return (
            <button
              key={day}
              type="button"
              aria-pressed={on}
              aria-label={weekdayName(day, lang)}
              onClick={() => onChange(on ? value.filter((d) => d !== day) : [...value, day].sort())}
              className={cn(
                "focus-ring grid size-9 place-items-center rounded-lg border text-[13px] font-medium transition-colors",
                on ? "border-foreground bg-foreground text-background" : "border-border bg-card text-muted-foreground hover:border-border-strong hover:text-foreground",
              )}
            >
              {weekdayName(day, lang, "letter")}
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {presets.map((preset) => (
          <button
            key={preset.label}
            type="button"
            onClick={() => onChange(preset.days)}
            className="focus-ring rounded text-[12px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            {preset.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** A small number with − and + either side. */
export function Stepper({
  value,
  onChange,
  min = 1,
  max = 20,
  label,
  suffix,
}: {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  label: string;
  suffix?: (value: number) => string;
}) {
  const lang = useLang();
  const button = "focus-ring grid size-9 place-items-center text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40";
  return (
    <div className="inline-flex items-center gap-3">
      <div role="group" aria-label={label} className="inline-flex items-center overflow-hidden rounded-lg border border-border-strong bg-card shadow-[0_1px_1px_rgb(0_0_0/0.03)]">
        <button type="button" aria-label={lang === "fa" ? "کمتر" : "Fewer"} disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))} className={button}>
          <Minus className="size-3.5" />
        </button>
        <span className="w-9 text-center font-display tabular text-[19px] leading-none" aria-live="polite">
          {digits(lang, value)}
        </span>
        <button type="button" aria-label={lang === "fa" ? "بیشتر" : "More"} disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))} className={button}>
          <Plus className="size-3.5" />
        </button>
      </div>
      {suffix && <span className="text-[13px] text-muted-foreground">{suffix(value)}</span>}
    </div>
  );
}
