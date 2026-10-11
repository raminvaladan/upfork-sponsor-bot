"use client";

import { Ban, CalendarPlus, Repeat } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { useLang } from "@/components/i18n/lang-provider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Switch } from "@/components/ui/toggle";
import { api, ApiError, errorMessage } from "@/lib/api";
import { defaultCards, useAdShopMutation, type BlockRow, type CardRef, type PatternRow, type SlotRow } from "@/lib/ad-shop";
import { addDays, at, clockLabel, clockList, compareDays, dayKey, dayLabel, dayOf, dayStart, isoWeekday, rangeLabel, weekdaysLabel } from "@/lib/calendar";
import { count, plural } from "@/lib/format";
import { type Copy } from "@/lib/i18n";
import { PickChips, Stepper, TimeChips } from "./parts";
import type { Selection } from "./week-grid";

type Mode = "slots" | "block";

const COPY: Copy<{
  blockedOne: string;
  blockedMany: (n: number) => string;
  patternAdded: (slots: number) => string;
  added: (n: number, skipped: number) => string;
  daysTitle: (range: string, days: number) => string;
  onDays: (time: string, one: boolean) => string;
  yourTime: string;
  whatToDo: string;
  addSlots: string;
  block: string;
  at: string;
  perSlot: string;
  ads: (n: number) => string;
  for: string;
  everyWeek: string;
  pattern: (days: string, times: string) => string;
  justThese: string;
  count: (slots: number, places: number) => string;
  somePast: (slots: number, past: number) => string;
  only: (time: string) => string;
  wholeDay: (one: boolean) => string;
  why: string;
  whyHint: string;
  whyPlaceholder: string;
  nothing: (time: string | null, first: string, last: string | null) => string;
  cancel: string;
  blockIt: string;
  addPattern: string;
  addN: (n: number) => string;
}> = {
  en: {
    blockedOne: "Time blocked",
    blockedMany: (n) => `${n} stretches blocked`,
    patternAdded: (slots) => `Weekly pattern added: ${plural(slots, "slot", undefined, "en")} so far`,
    added: (n, skipped) =>
      skipped ? `${plural(n, "slot", undefined, "en")} added; ${skipped} already had one for these cards` : `${plural(n, "slot", undefined, "en")} added`,
    daysTitle: (range, days) => `${range} · ${days} days`,
    onDays: (time, one) => `${time} on ${one ? "this day" : "each of these days"}, your workspace’s time.`,
    yourTime: "Your workspace’s time.",
    whatToDo: "What to do",
    addSlots: "Add slots",
    block: "Block",
    at: "At",
    perSlot: "Ads in each slot",
    ads: (n) => (n === 1 ? "ad" : "ads"),
    for: "For",
    everyWeek: "Every week from now on",
    pattern: (days, times) => `A weekly pattern: ${days} at ${times}.`,
    justThese: "Off: just these days.",
    count: (slots, places) => `${plural(slots, "slot", undefined, "en")}, ${plural(places, "place", undefined, "en")}.`,
    somePast: (slots, past) => `${plural(slots, "slot", undefined, "en")}; ${past} of the times are already past.`,
    only: (time) => `Only ${time}`,
    wholeDay: (one) => (one ? "The whole day" : "The whole days"),
    why: "Why",
    whyHint: "Only you see this.",
    whyPlaceholder: "Holiday, a launch of your own, a quiet week…",
    nothing: (time, first, last) => `Nothing can be booked ${time ? `${time} ` : ""}${last ? `from ${first} to ${last}` : `on ${first}`}. Bookings already there stay.`,
    cancel: "Cancel",
    blockIt: "Block it",
    addPattern: "Add the weekly pattern",
    addN: (n) => `Add ${plural(n, "slot", undefined, "en")}`,
  },
  fa: {
    blockedOne: "زمان مسدود شد",
    blockedMany: (n) => `${count(n, "fa")} بازه مسدود شد`,
    patternAdded: (slots) => `الگوی هفتگی اضافه شد: تا اینجا ${count(slots, "fa")} جایگاه`,
    added: (n, skipped) =>
      skipped
        ? `${count(n, "fa")} جایگاه اضافه شد؛ ${count(skipped, "fa")} زمان از قبل برای این تعرفه‌ها جایگاه داشت`
        : `${count(n, "fa")} جایگاه اضافه شد`,
    daysTitle: (range, days) => `${range} · ${count(days, "fa")} روز`,
    onDays: (time, one) => `ساعت ${time} ${one ? "در این روز" : "در هر کدام از این روزها"}، به وقت فضای کاری شما.`,
    yourTime: "به وقت فضای کاری شما.",
    whatToDo: "چه کنیم",
    addSlots: "افزودن جایگاه",
    block: "مسدود کردن",
    at: "ساعت",
    perSlot: "تبلیغ در هر جایگاه",
    ads: () => "تبلیغ",
    for: "برای",
    everyWeek: "از این به بعد هر هفته",
    pattern: (days, times) => `یک الگوی هفتگی: ${days}، ساعت ${times}.`,
    justThese: "خاموش: فقط همین روزها.",
    count: (slots, places) => `${count(slots, "fa")} جایگاه، ${count(places, "fa")} جا.`,
    somePast: (slots, past) => `${count(slots, "fa")} جایگاه؛ ${count(past, "fa")} زمان گذشته است.`,
    only: (time) => `فقط ${time}`,
    wholeDay: (one) => (one ? "تمام روز" : "تمام روزها"),
    why: "دلیل",
    whyHint: "فقط شما این را می‌بینید.",
    whyPlaceholder: "تعطیلی، معرفی محصول خودتان، یک هفتهٔ آرام…",
    nothing: (time, first, last) => `${last ? `از ${first} تا ${last}` : `در ${first}`}${time ? `، ساعت ${time}،` : ""} چیزی رزرو نمی‌شود. رزروهای قبلی می‌مانند.`,
    cancel: "انصراف",
    blockIt: "مسدودش کن",
    addPattern: "افزودن الگوی هفتگی",
    addN: (n) => `افزودن ${count(n, "fa")} جایگاه`,
  },
};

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
  const lang = useLang();
  const t = COPY[lang];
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
      return future.length === 1 ? t.blockedOne : t.blockedMany(future.length);
    }
    if (weekly) {
      const row = await api<PatternRow>("/ad-shop/patterns", {
        method: "POST",
        body: { weekdays, times, capacity, cards: cardIds, startsOn: dayKey(firstFuture), endsOn: null },
      });
      return t.patternAdded(row.slotsAhead);
    }
    const result = await api<{ added: SlotRow[]; skipped: number }>("/ad-shop/slots", {
      method: "POST",
      body: { starts: starts.map((d) => d.toISOString()), capacity, cards: cardIds },
    });
    return t.added(result.added.length, result.skipped);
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
  const title = days.length === 1 ? dayLabel(first, lang) : t.daysTitle(rangeLabel(first, last, lang), days.length);
  const timeText = selection.source === "week" ? `${clockLabel(selection.from, lang)}–${clockLabel(Math.min(selection.to, 1440), lang)}` : null;
  const fields = error?.fields ?? {};
  const nothing = mode === "slots" && !weekly && starts.length === 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={title}
        description={timeText ? t.onDays(timeText, days.length === 1) : t.yourTime}
      >
        <form id="selection-form" noValidate onSubmit={submit} className="-mx-6 grid grid-cols-[minmax(0,1fr)] max-h-[62vh] gap-5 overflow-y-auto px-6 pb-1">
          <Segmented<Mode>
            label={t.whatToDo}
            value={mode}
            onChange={setMode}
            options={[
              { value: "slots", label: t.addSlots, icon: <CalendarPlus /> },
              { value: "block", label: t.block, icon: <Ban /> },
            ]}
          />

          {mode === "slots" ? (
            <>
              <Field label={t.at} error={fields.starts ?? fields.times}>
                <TimeChips value={times} onChange={setTimes} />
              </Field>
              <Field label={t.perSlot} error={fields.capacity}>
                <Stepper value={capacity} onChange={setCapacity} min={1} max={20} label={t.perSlot} suffix={t.ads} />
              </Field>
              <Field label={t.for} error={fields.cards}>
                <PickChips value={cardIds} onChange={setCardIds} options={cards.map((c) => ({ value: c.id, label: c.name, muted: !c.active }))} />
              </Field>
              <label className="flex items-start gap-3 rounded-xl border border-border px-3.5 py-3 text-[13.5px]">
                <Switch checked={weekly} onCheckedChange={setWeekly} className="mt-0.5" />
                <span>
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <Repeat className="size-3.5" /> {t.everyWeek}
                  </span>
                  <span className="block text-[12.5px] text-muted-foreground">{weekly ? t.pattern(weekdaysLabel(weekdays, lang), clockList(times, lang)) : t.justThese}</span>
                </span>
              </label>
              {!weekly && (
                <p className="text-[12.5px] text-muted-foreground">
                  {starts.length === all ? t.count(starts.length, starts.length * capacity) : t.somePast(starts.length, all - starts.length)}
                </p>
              )}
            </>
          ) : (
            <>
              {selection.source === "week" && (
                <Segmented<"time" | "day">
                  label={t.block}
                  value={scope}
                  onChange={setScope}
                  options={[
                    { value: "time", label: t.only(timeText ?? "") },
                    { value: "day", label: t.wholeDay(days.length === 1) },
                  ]}
                />
              )}
              <Field label={t.why} hint={t.whyHint} error={fields.note}>
                <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder={t.whyPlaceholder} />
              </Field>
              <p className="rounded-xl border border-rose/20 bg-rose-soft px-3.5 py-3 text-[12.5px] leading-relaxed text-rose-text">
                {t.nothing(scope === "time" ? timeText : null, dayLabel(first, lang), days.length === 1 ? null : dayLabel(last, lang))}
              </p>
            </>
          )}
          {(error?.message || fields.endsAt) && <p className="text-[13px] text-rose-text">{error?.message ?? fields.endsAt}</p>}
        </form>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">{t.cancel}</Button>
          </DialogClose>
          <Button type="submit" form="selection-form" variant={mode === "block" ? "danger" : "primary"} loading={run.isPending} disabled={nothing || (mode === "slots" && (times.length === 0 || cardIds.length === 0))}>
            {mode === "block" ? t.blockIt : weekly ? t.addPattern : t.addN(starts.length)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
