"use client";

import { Trash2 } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DayPicker } from "@/components/ui/date-picker";
import { Dialog, DialogClose, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { api, ApiError, errorMessage } from "@/lib/api";
import { defaultCards, useAdShopMutation, type CardRef, type PatternInput, type PatternRow } from "@/lib/ad-shop";
import { addDays, clockLabel, dayKey, dayOf, formatDay, isoWeekday, parseDayKey, weekdayLetters, weekdaysLabel } from "@/lib/calendar";
import { plural } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PickChips, Stepper, TimeChips, WeekdayPicker } from "./parts";

export interface PatternPreset {
  weekdays: number[];
  times: number[];
  capacity: number;
  cards: string[];
  startsOn?: string;
}

/** The next two weeks as the pattern would fill them: a column a day, a dot a slot. */
function TwoWeeks({ weekdays, times, startsOn, endsOn, timeZone }: { weekdays: number[]; times: number[]; startsOn: string | null; endsOn: string | null; timeZone: string }) {
  const today = dayOf(new Date(), timeZone);
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i));
  return (
    <div className="grid gap-1" style={{ gridTemplateColumns: "repeat(14, minmax(0, 1fr))" }}>
      {days.map((day, i) => {
        const key = dayKey(day);
        const on = weekdays.includes(isoWeekday(day)) && (!startsOn || key >= startsOn) && (!endsOn || key <= endsOn);
        const n = on ? times.length : 0;
        return (
          <div key={key} className={cn("grid justify-items-center gap-1 rounded-lg py-1.5", i === 0 && "bg-blue-soft", on && i !== 0 && "bg-muted/60")}>
            <span className={cn("font-mono text-[9.5px] uppercase", i === 0 ? "text-blue-text" : "text-subtle")}>{weekdayLetters[isoWeekday(day) - 1]}</span>
            <span className="font-display tabular text-[13px] leading-none">{day.day}</span>
            <span className="flex min-h-[22px] flex-col items-center gap-[3px] pt-0.5">
              {Array.from({ length: Math.min(n, 5) }, (_, j) => (
                <span key={j} className="size-[5px] rounded-full bg-blue" />
              ))}
              {n > 5 && <span className="font-mono text-[8.5px] text-blue-text">+{n - 5}</span>}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** A weekly pattern: the days and times that become slots every week, how many ads each takes, and for which cards. */
export function PatternDialog({
  open,
  onOpenChange,
  editing,
  preset,
  cards,
  timeZone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: PatternRow | null;
  preset?: PatternPreset | null;
  cards: CardRef[];
  timeZone: string;
}) {
  const today = dayKey(dayOf(new Date(), timeZone));
  const [loaded, setLoaded] = React.useState<string | null>(null);
  const [weekdays, setWeekdays] = React.useState<number[]>([]);
  const [times, setTimes] = React.useState<number[]>([]);
  const [capacity, setCapacity] = React.useState(1);
  const [cardIds, setCardIds] = React.useState<string[]>([]);
  const [startsOn, setStartsOn] = React.useState<string | null>(null);
  const [endsOn, setEndsOn] = React.useState<string | null>(null);

  const key = open ? (editing?.id ?? `new:${JSON.stringify(preset ?? null)}`) : null;
  if (key !== loaded) {
    setLoaded(key);
    if (key) {
      const source = editing ?? preset;
      setWeekdays(source?.weekdays ?? [1, 2, 3, 4, 5, 6, 7]);
      setTimes(source?.times ?? [600, 840, 1260]);
      setCapacity(source?.capacity ?? 1);
      setCardIds(source?.cards ?? defaultCards(cards));
      setStartsOn(editing?.startsOn ?? preset?.startsOn ?? today);
      setEndsOn(editing?.endsOn ?? null);
    }
  }

  const save = useAdShopMutation<PatternInput, PatternRow>((body) =>
    editing ? api<PatternRow>(`/ad-shop/patterns/${editing.id}`, { method: "PUT", body }) : api<PatternRow>("/ad-shop/patterns", { method: "POST", body }),
  );
  const remove = useAdShopMutation<void, void>(() => api<void>(`/ad-shop/patterns/${editing?.id}`, { method: "DELETE" }));
  const fields = save.error instanceof ApiError ? save.error.fields : {};
  const generalError = save.error && Object.keys(fields).length === 0 ? errorMessage(save.error) : null;
  const perWeek = weekdays.length * times.length;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    save.mutate(
      { weekdays, times, capacity, cards: cardIds, startsOn: startsOn ?? undefined, endsOn },
      {
        onSuccess: (row) => {
          toast.success(editing ? "Weekly pattern saved" : "Weekly pattern added", {
            description: `${plural(row.slotsAhead, "slot")} in the calendar up to the booking horizon${row.booked ? `, ${row.booked} booked` : ""}.`,
          });
          onOpenChange(false);
        },
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        wide
        title={editing ? "Weekly pattern" : "New weekly pattern"}
        description="The same times every week, turned into slots up to your booking horizon. Changes leave booked slots where they are."
      >
        <form id="pattern-form" noValidate onSubmit={submit} className="-mx-6 grid grid-cols-[minmax(0,1fr)] max-h-[64vh] gap-5 overflow-y-auto px-6 pb-1">
          <Field label="Days" error={fields.weekdays}>
            <WeekdayPicker value={weekdays} onChange={setWeekdays} />
          </Field>
          <Field label="Times" error={fields.times} hint="In your workspace’s time.">
            <TimeChips value={times} onChange={setTimes} />
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Ads in each slot" error={fields.capacity} hint="More than one: they go out one after the other.">
              <Stepper value={capacity} onChange={setCapacity} min={1} max={20} label="Ads in each slot" suffix={(n) => (n === 1 ? "ad" : "ads")} />
            </Field>
            <Field label="First and last day" error={fields.startsOn ?? fields.endsOn}>
              <div className="grid grid-cols-2 gap-2">
                <DayPicker value={startsOn} onChange={(v) => setStartsOn(v ?? today)} timeZone={timeZone} min={editing && editing.startsOn < today ? editing.startsOn : today} />
                <DayPicker value={endsOn} onChange={setEndsOn} timeZone={timeZone} min={startsOn ?? today} placeholder="No end" clearable />
              </div>
            </Field>
          </div>
          <Field label="For" error={fields.cards} hint="The rate cards these slots can be booked for. Cards sharing a slot share its places.">
            {cards.length === 0 ? (
              <p className="text-[13px] text-muted-foreground">Make a rate card first.</p>
            ) : (
              <PickChips value={cardIds} onChange={setCardIds} options={cards.map((c) => ({ value: c.id, label: c.name, muted: !c.active }))} />
            )}
          </Field>
          <div className="grid gap-3 rounded-xl border border-border bg-muted/30 px-4 py-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-mono text-[11px] tracking-wide text-subtle uppercase">The next two weeks</span>
              <span className="text-[12.5px] text-muted-foreground">
                {perWeek === 0 ? (
                  "No slots: pick days and times"
                ) : (
                  <>
                    {weekdaysLabel(weekdays)} at {[...times].sort((a, b) => a - b).map(clockLabel).join(", ")} ·{" "}
                    <span className="font-medium text-foreground">{plural(perWeek, "slot")}</span> a week, {plural(perWeek * capacity, "place")}
                  </>
                )}
              </span>
            </div>
            <TwoWeeks weekdays={weekdays} times={times} startsOn={startsOn} endsOn={endsOn} timeZone={timeZone} />
            {endsOn && <p className="text-[12px] text-muted-foreground">Last slots on {formatDay(parseDayKey(endsOn), { weekday: "long", month: "long", day: "numeric" })}.</p>}
          </div>
          {generalError && <p className="text-[13px] text-rose-text">{generalError}</p>}
        </form>
        <DialogFooter className="items-center">
          {editing && (
            <Button
              variant="danger-ghost"
              className="mr-auto"
              loading={remove.isPending}
              onClick={() =>
                remove.mutate(undefined, {
                  onSuccess: () => {
                    toast.success("Weekly pattern deleted", { description: editing.booked ? "Its booked slots stay, as slots of their own." : undefined });
                    onOpenChange(false);
                  },
                  onError: (e) => toast.error(errorMessage(e)),
                })
              }
            >
              <Trash2 /> Delete
            </Button>
          )}
          <DialogClose asChild>
            <Button variant="ghost">Cancel</Button>
          </DialogClose>
          <Button type="submit" form="pattern-form" loading={save.isPending} disabled={cards.length === 0}>
            {editing ? "Save" : "Add the pattern"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
