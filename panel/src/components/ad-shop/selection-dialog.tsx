"use client";

import { Ban, CalendarPlus, Repeat } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Switch } from "@/components/ui/toggle";
import { api, ApiError, errorMessage } from "@/lib/api";
import { defaultCards, useAdShopMutation, type BlockRow, type CardRef, type PatternRow, type SlotRow } from "@/lib/ad-shop";
import { addDays, at, clockLabel, compareDays, dayKey, dayLabel, dayOf, dayStart, isoWeekday, rangeLabel, weekdaysLabel } from "@/lib/calendar";
import { plural } from "@/lib/format";
import { PickChips, Stepper, TimeChips } from "./parts";
import type { Selection } from "./week-grid";

type Mode = "slots" | "block";

/** Times to start with: every hour across a dragged range, or the one time clicked. */
function startingTimes(selection: Selection) {
  if (selection.source === "month") return [600];
  if (selection.to - selection.from < 120) return [selection.from];
  const times: number[] = [];
  for (let t = selection.from; t < selection.to; t += 60) times.push(t);
  return times;
}

/**
 * What to do with days (and a time range) picked on the calendar: add slots there, make them a weekly pattern, or block
 * the time so nothing can be booked in it.
 */
export function SelectionDialog({
  selection,
  open,
  onOpenChange,
  cards,
  timeZone,
  filterCard,
  now: nowDate,
}: {
  /** The last thing picked; kept while the dialog closes, so it doesn't empty on its way out. */
  selection: Selection | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cards: CardRef[];
  timeZone: string;
  filterCard: string | null;
  now: Date;
}) {
  const [loaded, setLoaded] = React.useState<Selection | null>(null);
  const [mode, setMode] = React.useState<Mode>("slots");
  const [times, setTimes] = React.useState<number[]>([]);
  const [capacity, setCapacity] = React.useState(1);
  const [cardIds, setCardIds] = React.useState<string[]>([]);
  const [weekly, setWeekly] = React.useState(false);
  const [scope, setScope] = React.useState<"time" | "day">("day");
  const [note, setNote] = React.useState("");
  const [error, setError] = React.useState<{ fields: Record<string, string>; message: string | null } | null>(null);

  if (selection !== loaded) {
    setLoaded(selection);
    if (selection) {
      setMode("slots");
      setTimes(startingTimes(selection));
      setCapacity(1);
      setCardIds(filterCard ? [filterCard] : defaultCards(cards));
      setWeekly(false);
      setScope(selection.source === "week" && !(selection.from === 0 && selection.to === 1440) ? "time" : "day");
      setNote("");
      setError(null);
    }
  }

  const today = dayOf(nowDate, timeZone);
  const days = selection?.days ?? [];
  const first = days[0];
  const last = days[days.length - 1];
  const now = nowDate.getTime();
  const starts = days.flatMap((day) => times.map((t) => at(day, t, timeZone))).filter((d) => d.getTime() > now);
  const all = days.length * times.length;
  const weekdays = [...new Set(days.map(isoWeekday))].sort();
  const firstFuture = days.find((d) => compareDays(d, today) >= 0) ?? today;

  const run = useAdShopMutation<void, string>(async () => {
    if (mode === "block") {
      const ranges =
        scope === "day"
          ? [{ startsAt: dayStart(first, timeZone), endsAt: dayStart(addDays(last, 1), timeZone) }]
          : days.map((day) => ({
              startsAt: at(day, selection!.from, timeZone),
              endsAt: selection!.to >= 1440 ? dayStart(addDays(day, 1), timeZone) : at(day, selection!.to, timeZone),
            }));
      const future = ranges.filter((r) => r.endsAt.getTime() > now);
      for (const r of future)
        await api<BlockRow>("/ad-shop/blocks", { method: "POST", body: { startsAt: r.startsAt.toISOString(), endsAt: r.endsAt.toISOString(), note: note.trim() || null } });
      return future.length === 1 ? "Time blocked" : `${future.length} stretches blocked`;
    }
    if (weekly) {
      const row = await api<PatternRow>("/ad-shop/patterns", {
        method: "POST",
        body: { weekdays, times, capacity, cards: cardIds, startsOn: dayKey(firstFuture), endsOn: null },
      });
      return `Weekly pattern added: ${plural(row.slotsAhead, "slot")} so far`;
    }
    const result = await api<{ added: SlotRow[]; skipped: number }>("/ad-shop/slots", {
      method: "POST",
      body: { starts: starts.map((d) => d.toISOString()), capacity, cards: cardIds },
    });
    return result.skipped
      ? `${plural(result.added.length, "slot")} added; ${result.skipped} already had one for these cards`
      : `${plural(result.added.length, "slot")} added`;
  });

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    run.mutate(undefined, {
      onSuccess: (message) => {
        toast.success(message);
        onOpenChange(false);
      },
      onError: (e) =>
        setError(e instanceof ApiError && Object.keys(e.fields).length ? { fields: e.fields, message: null } : { fields: {}, message: errorMessage(e) }),
    });
  };

  if (!selection || !first) return null;
  const title =
    days.length === 1 ? dayLabel(first) : `${rangeLabel(first, last)} · ${days.length} days`;
  const timeText = selection.source === "week" ? `${clockLabel(selection.from)}–${clockLabel(Math.min(selection.to, 1440))}` : null;
  const fields = error?.fields ?? {};
  const nothing = mode === "slots" && !weekly && starts.length === 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={title}
        description={timeText ? `${timeText} on ${days.length === 1 ? "this day" : "each of these days"}, your workspace’s time.` : "Your workspace’s time."}
      >
        <form id="selection-form" noValidate onSubmit={submit} className="-mx-6 grid grid-cols-[minmax(0,1fr)] max-h-[62vh] gap-5 overflow-y-auto px-6 pb-1">
          <Segmented<Mode>
            label="What to do"
            value={mode}
            onChange={setMode}
            options={[
              { value: "slots", label: "Add slots", icon: <CalendarPlus /> },
              { value: "block", label: "Block", icon: <Ban /> },
            ]}
          />

          {mode === "slots" ? (
            <>
              <Field label="At" error={fields.starts ?? fields.times}>
                <TimeChips value={times} onChange={setTimes} />
              </Field>
              <Field label="Ads in each slot" error={fields.capacity}>
                <Stepper value={capacity} onChange={setCapacity} min={1} max={20} label="Ads in each slot" suffix={(n) => (n === 1 ? "ad" : "ads")} />
              </Field>
              <Field label="For" error={fields.cards}>
                <PickChips value={cardIds} onChange={setCardIds} options={cards.map((c) => ({ value: c.id, label: c.name, muted: !c.active }))} />
              </Field>
              <label className="flex items-start gap-3 rounded-xl border border-border px-3.5 py-3 text-[13.5px]">
                <Switch checked={weekly} onCheckedChange={setWeekly} className="mt-0.5" />
                <span>
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <Repeat className="size-3.5" /> Every week from now on
                  </span>
                  <span className="block text-[12.5px] text-muted-foreground">
                    {weekly
                      ? `A weekly pattern: ${weekdaysLabel(weekdays)} at ${[...times].sort((a, b) => a - b).map(clockLabel).join(", ")}.`
                      : "Off: just these days."}
                  </span>
                </span>
              </label>
              {!weekly && (
                <p className="text-[12.5px] text-muted-foreground">
                  {starts.length === all
                    ? `${plural(starts.length, "slot")}, ${plural(starts.length * capacity, "place")}.`
                    : `${plural(starts.length, "slot")}; ${all - starts.length} of the times are already past.`}
                </p>
              )}
            </>
          ) : (
            <>
              {selection.source === "week" && (
                <Segmented<"time" | "day">
                  label="Block"
                  value={scope}
                  onChange={setScope}
                  options={[
                    { value: "time", label: `Only ${timeText}` },
                    { value: "day", label: days.length === 1 ? "The whole day" : "The whole days" },
                  ]}
                />
              )}
              <Field label="Why" hint="Only you see this." error={fields.note}>
                <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="Holiday, a launch of your own, a quiet week…" />
              </Field>
              <p className="rounded-xl border border-rose/20 bg-rose-soft px-3.5 py-3 text-[12.5px] leading-relaxed text-rose-text">
                Nothing can be booked {scope === "time" && timeText ? `${timeText} ` : ""}
                {days.length === 1 ? `on ${dayLabel(first)}` : `from ${dayLabel(first)} to ${dayLabel(last)}`}. Bookings already there stay.
              </p>
            </>
          )}
          {(error?.message || fields.endsAt) && <p className="text-[13px] text-rose-text">{error?.message ?? fields.endsAt}</p>}
        </form>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">Cancel</Button>
          </DialogClose>
          <Button type="submit" form="selection-form" variant={mode === "block" ? "danger" : "primary"} loading={run.isPending} disabled={nothing || (mode === "slots" && (times.length === 0 || cardIds.length === 0))}>
            {mode === "block" ? "Block it" : weekly ? "Add the weekly pattern" : `Add ${plural(starts.length, "slot")}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
