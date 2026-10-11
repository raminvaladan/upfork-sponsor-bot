"use client";

import { Trash2 } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { useLang } from "@/components/i18n/lang-provider";
import { Button } from "@/components/ui/button";
import { DayPicker } from "@/components/ui/date-picker";
import { Dialog, DialogClose, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { api, ApiError, errorMessage } from "@/lib/api";
import { defaultCards, useAdShopMutation, type CardRef, type PatternInput, type PatternRow } from "@/lib/ad-shop";
import { addDays, clockList, dayKey, dayOf, formatDay, isoWeekday, monthDay, parseDayKey, weekdayName, weekdaysLabel } from "@/lib/calendar";
import { count, plural } from "@/lib/format";
import { digits, type Copy } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { PickChips, Stepper, TimeChips, WeekdayPicker } from "./parts";

export interface PatternPreset {
  weekdays: number[];
  times: number[];
  capacity: number;
  cards: string[];
  startsOn?: string;
}

const COPY: Copy<{
  saved: string;
  added: string;
  inCalendar: (slots: number, booked: number) => string;
  title: string;
  newTitle: string;
  description: string;
  days: string;
  times: string;
  timesHint: string;
  perSlot: string;
  perSlotHint: string;
  ads: (n: number) => string;
  firstLast: string;
  noEnd: string;
  for: string;
  forHint: string;
  cardFirst: string;
  twoWeeks: string;
  noSlots: string;
  summary: (days: string, times: string, perWeek: number, places: number, b: (text: string) => React.ReactNode) => React.ReactNode;
  lastOn: (day: string) => string;
  deleted: string;
  deletedHint: string;
  delete: string;
  cancel: string;
  save: string;
  add: string;
}> = {
  en: {
    saved: "Weekly pattern saved",
    added: "Weekly pattern added",
    inCalendar: (slots, booked) => `${plural(slots, "slot", undefined, "en")} in the calendar up to the booking horizon${booked ? `, ${booked} booked` : ""}.`,
    title: "Weekly pattern",
    newTitle: "New weekly pattern",
    description: "The same times every week, turned into slots up to your booking horizon. Changes leave booked slots where they are.",
    days: "Days",
    times: "Times",
    timesHint: "In your workspace’s time.",
    perSlot: "Ads in each slot",
    perSlotHint: "More than one: they go out one after the other.",
    ads: (n) => (n === 1 ? "ad" : "ads"),
    firstLast: "First and last day",
    noEnd: "No end",
    for: "For",
    forHint: "The rate cards these slots can be booked for. Cards sharing a slot share its places.",
    cardFirst: "Make a rate card first.",
    twoWeeks: "The next two weeks",
    noSlots: "No slots: pick days and times",
    summary: (days, times, perWeek, places, b) => (
      <>
        {days} at {times} · {b(plural(perWeek, "slot", undefined, "en"))} a week, {plural(places, "place", undefined, "en")}
      </>
    ),
    lastOn: (day) => `Last slots on ${day}.`,
    deleted: "Weekly pattern deleted",
    deletedHint: "Its booked slots stay, as slots of their own.",
    delete: "Delete",
    cancel: "Cancel",
    save: "Save",
    add: "Add the pattern",
  },
  fa: {
    saved: "الگوی هفتگی ذخیره شد",
    added: "الگوی هفتگی اضافه شد",
    inCalendar: (slots, booked) => `${count(slots, "fa")} جایگاه در تقویم تا مرز رزرو${booked ? `، ${count(booked, "fa")} رزروشده` : ""}.`,
    title: "الگوی هفتگی",
    newTitle: "الگوی هفتگی جدید",
    description: "زمان‌های ثابت هر هفته، که تا مرز رزرو به جایگاه تبدیل می‌شوند. تغییرها جایگاه‌های رزروشده را سر جایشان می‌گذارند.",
    days: "روزها",
    times: "ساعت‌ها",
    timesHint: "به وقت فضای کاری شما.",
    perSlot: "تبلیغ در هر جایگاه",
    perSlotHint: "بیش از یکی: پشت سر هم منتشر می‌شوند.",
    ads: () => "تبلیغ",
    firstLast: "اولین و آخرین روز",
    noEnd: "بدون پایان",
    for: "برای",
    forHint: "تعرفه‌هایی که این جایگاه‌ها برایشان رزرو می‌شوند. تعرفه‌هایی که یک جایگاه مشترک دارند، جاهایش را هم با هم شریک‌اند.",
    cardFirst: "اول یک تعرفه بسازید.",
    twoWeeks: "دو هفتهٔ آینده",
    noSlots: "جایگاهی نیست: روزها و ساعت‌ها را انتخاب کنید",
    summary: (days, times, perWeek, places, b) => (
      <>
        {days}، ساعت {times} · {b(`${count(perWeek, "fa")} جایگاه`)} در هفته، {count(places, "fa")} جا
      </>
    ),
    lastOn: (day) => `آخرین جایگاه‌ها در ${day}.`,
    deleted: "الگوی هفتگی حذف شد",
    deletedHint: "جایگاه‌های رزروشده‌اش می‌مانند، به‌صورت جایگاه‌های جدا.",
    delete: "حذف",
    cancel: "انصراف",
    save: "ذخیره",
    add: "افزودن الگو",
  },
};

/** The next two weeks as the pattern would fill them: a column a day, a dot a slot. */
function TwoWeeks({ weekdays, times, startsOn, endsOn, timeZone }: { weekdays: number[]; times: number[]; startsOn: string | null; endsOn: string | null; timeZone: string }) {
  const lang = useLang();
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
            <span className={cn("font-mono text-[9.5px] uppercase", i === 0 ? "text-blue-text" : "text-subtle")}>{weekdayName(isoWeekday(day), lang, "letter")}</span>
            <span className="font-display tabular text-[13px] leading-none">{digits(lang, monthDay(day, lang))}</span>
            <span className="flex min-h-[22px] flex-col items-center gap-[3px] pt-0.5">
              {Array.from({ length: Math.min(n, 5) }, (_, j) => (
                <span key={j} className="size-[5px] rounded-full bg-blue" />
              ))}
              {n > 5 && <span className="font-mono text-[8.5px] text-blue-text">+{digits(lang, n - 5)}</span>}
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
  const lang = useLang();
  const t = COPY[lang];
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
          toast.success(editing ? t.saved : t.added, { description: t.inCalendar(row.slotsAhead, row.booked) });
          onOpenChange(false);
        },
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        wide
        title={editing ? t.title : t.newTitle}
        description={t.description}
      >
        <form id="pattern-form" noValidate onSubmit={submit} className="-mx-6 grid grid-cols-[minmax(0,1fr)] max-h-[64vh] gap-5 overflow-y-auto px-6 pb-1">
          <Field label={t.days} error={fields.weekdays}>
            <WeekdayPicker value={weekdays} onChange={setWeekdays} />
          </Field>
          <Field label={t.times} error={fields.times} hint={t.timesHint}>
            <TimeChips value={times} onChange={setTimes} />
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label={t.perSlot} error={fields.capacity} hint={t.perSlotHint}>
              <Stepper value={capacity} onChange={setCapacity} min={1} max={20} label={t.perSlot} suffix={t.ads} />
            </Field>
            <Field label={t.firstLast} error={fields.startsOn ?? fields.endsOn}>
              <div className="grid grid-cols-2 gap-2">
                <DayPicker value={startsOn} onChange={(v) => setStartsOn(v ?? today)} timeZone={timeZone} min={editing && editing.startsOn < today ? editing.startsOn : today} />
                <DayPicker value={endsOn} onChange={setEndsOn} timeZone={timeZone} min={startsOn ?? today} placeholder={t.noEnd} clearable />
              </div>
            </Field>
          </div>
          <Field label={t.for} error={fields.cards} hint={t.forHint}>
            {cards.length === 0 ? (
              <p className="text-[13px] text-muted-foreground">{t.cardFirst}</p>
            ) : (
              <PickChips value={cardIds} onChange={setCardIds} options={cards.map((c) => ({ value: c.id, label: c.name, muted: !c.active }))} />
            )}
          </Field>
          <div className="grid gap-3 rounded-xl border border-border bg-muted/30 px-4 py-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-mono text-[11px] tracking-wide text-subtle uppercase">{t.twoWeeks}</span>
              <span className="text-[12.5px] text-muted-foreground">
                {perWeek === 0
                  ? t.noSlots
                  : t.summary(weekdaysLabel(weekdays, lang), clockList(times, lang), perWeek, perWeek * capacity, (text) => (
                      <span className="font-medium text-foreground">{text}</span>
                    ))}
              </span>
            </div>
            <TwoWeeks weekdays={weekdays} times={times} startsOn={startsOn} endsOn={endsOn} timeZone={timeZone} />
            {endsOn && <p className="text-[12px] text-muted-foreground">{t.lastOn(formatDay(parseDayKey(endsOn), { weekday: "long", month: "long", day: "numeric" }, lang))}</p>}
          </div>
          {generalError && <p className="text-[13px] text-rose-text">{generalError}</p>}
        </form>
        <DialogFooter className="items-center">
          {editing && (
            <Button
              variant="danger-ghost"
              className="me-auto"
              loading={remove.isPending}
              onClick={() =>
                remove.mutate(undefined, {
                  onSuccess: () => {
                    toast.success(t.deleted, { description: editing.booked ? t.deletedHint : undefined });
                    onOpenChange(false);
                  },
                  onError: (e) => toast.error(errorMessage(e)),
                })
              }
            >
              <Trash2 /> {t.delete}
            </Button>
          )}
          <DialogClose asChild>
            <Button variant="ghost">{t.cancel}</Button>
          </DialogClose>
          <Button type="submit" form="pattern-form" loading={save.isPending} disabled={cards.length === 0}>
            {editing ? t.save : t.add}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
