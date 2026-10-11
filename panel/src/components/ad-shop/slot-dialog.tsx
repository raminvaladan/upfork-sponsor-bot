"use client";

import { ArrowUpRight, CalendarClock, Repeat, RotateCcw, Trash2, X } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";
import { useLang } from "@/components/i18n/lang-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DateTimePicker } from "@/components/ui/date-picker";
import { Dialog, DialogClose, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { api, ApiError, errorMessage } from "@/lib/api";
import { stateFills, stateLabel, stateTones, useAdShopMutation, type CardRef, type PatternRow, type SlotRow } from "@/lib/ad-shop";
import { clockLabel, clockList, dayLabel, dayOf, minutesOf, weekdaysLabel } from "@/lib/calendar";
import { digits, type Copy } from "@/lib/i18n";
import { dateTime, fromNow } from "@/lib/time";
import { cn } from "@/lib/utils";
import { CapacityBar, PickChips, Stepper } from "./parts";
import { slotStanding, type Standing } from "./week-grid";

const standingTones: Record<Standing | "open", "blue" | "amber" | "neutral" | "rose" | "outline"> = {
  open: "blue",
  "too soon": "amber",
  "not open yet": "neutral",
  blocked: "rose",
  removed: "outline",
  past: "neutral",
  full: "neutral",
};

const COPY: Copy<{
  standing: Record<Standing | "open", string>;
  moved: string;
  saved: string;
  movedHint: string;
  fromPattern: (days: string, times: string, edited: boolean) => string;
  ownSlot: string;
  booked: (taken: number, capacity: number) => string;
  deletedCard: string;
  places: string;
  order: (n: number) => string;
  heldUntil: (when: string, from: string) => string;
  freed: string;
  freeIt: string;
  card: string;
  whoFor: string;
  cancel: string;
  reserved: string;
  reservedHint: string;
  reserveIt: string;
  free: string;
  reserveByHand: string;
  changeIt: string;
  adsInIt: string;
  when: string;
  bookedStay: string;
  movingLeaves: string;
  for: string;
  saveChanges: string;
  putBack: string;
  putItBack: string;
  removed: string;
  removedHint: string;
  remove: string;
  thePattern: string;
  done: string;
}> = {
  en: {
    standing: {
      open: "Open for booking",
      "too soon": "Too soon to sell",
      "not open yet": "Beyond the horizon",
      blocked: "Blocked",
      removed: "Removed",
      past: "Past",
      full: "Fully booked",
    },
    moved: "Slot moved",
    saved: "Slot saved",
    movedHint: "It left its weekly pattern; the old time stays free of it.",
    fromPattern: (days, times, edited) => `From the weekly pattern ${days.toLowerCase()} at ${times}${edited ? ", changed by hand" : ""}.`,
    ownSlot: "A slot of its own.",
    booked: (taken, capacity) => `${taken} of ${capacity} booked`,
    deletedCard: "Deleted card",
    places: "Places",
    order: (n) => `Order #${n}`,
    heldUntil: (when, from) => `held until ${when} (${from})`,
    freed: "Place freed",
    freeIt: "Free it",
    card: "Card",
    whoFor: "Who it’s for (only you see this)",
    cancel: "Cancel",
    reserved: "Place reserved",
    reservedHint: "It’s yours: the shop won’t sell it.",
    reserveIt: "Reserve it",
    free: "Free",
    reserveByHand: "Reserve by hand",
    changeIt: "Change it",
    adsInIt: "Ads in it",
    when: "When",
    bookedStay: "Booked slots stay at their time.",
    movingLeaves: "Moving it takes it out of its weekly pattern.",
    for: "For",
    saveChanges: "Save changes",
    putBack: "Slot put back",
    putItBack: "Put it back",
    removed: "Slot removed",
    removedHint: "Its weekly pattern won’t put it back.",
    remove: "Remove",
    thePattern: "The weekly pattern",
    done: "Done",
  },
  fa: {
    standing: {
      open: "آزاد برای رزرو",
      "too soon": "برای فروش خیلی نزدیک است",
      "not open yet": "بیرون از بازهٔ رزرو",
      blocked: "مسدود",
      removed: "حذف‌شده",
      past: "گذشته",
      full: "کامل رزرو شده",
    },
    moved: "جایگاه جابه‌جا شد",
    saved: "جایگاه ذخیره شد",
    movedHint: "از الگوی هفتگی‌اش بیرون آمد؛ زمان قبلی از آن خالی می‌ماند.",
    fromPattern: (days, times, edited) => `از الگوی هفتگی «${days}، ساعت ${times}»${edited ? "، با تغییر دستی" : ""}.`,
    ownSlot: "یک جایگاه مستقل.",
    booked: (taken, capacity) => digits("fa", `${taken} از ${capacity} رزرو شده`),
    deletedCard: "تعرفهٔ حذف‌شده",
    places: "جاها",
    order: (n) => `سفارش #${digits("fa", n)}`,
    heldUntil: (when, from) => `نگه‌داشته تا ${when} (${from})`,
    freed: "جا آزاد شد",
    freeIt: "آزادش کن",
    card: "تعرفه",
    whoFor: "برای چه کسی است (فقط شما می‌بینید)",
    cancel: "انصراف",
    reserved: "جا رزرو شد",
    reservedHint: "مال شماست: فروشگاه آن را نمی‌فروشد.",
    reserveIt: "رزروش کن",
    free: "آزاد",
    reserveByHand: "رزرو دستی",
    changeIt: "تغییر",
    adsInIt: "تبلیغ در آن",
    when: "زمان",
    bookedStay: "جایگاه‌های رزروشده در زمان خودشان می‌مانند.",
    movingLeaves: "جابه‌جا کردنش آن را از الگوی هفتگی بیرون می‌برد.",
    for: "برای",
    saveChanges: "ذخیرهٔ تغییرها",
    putBack: "جایگاه برگشت",
    putItBack: "برگرداندن",
    removed: "جایگاه حذف شد",
    removedHint: "الگوی هفتگی‌اش آن را برنمی‌گرداند.",
    remove: "حذف",
    thePattern: "الگوی هفتگی",
    done: "تمام",
  },
};

/** One slot: its places and who holds them, reserving one by hand, and changing, moving or removing the slot. */
export function SlotDialog({
  slot,
  open,
  onOpenChange,
  cards,
  patterns,
  timeZone,
  now,
  leadEnd,
  horizonEnd,
  canManage,
  onEditPattern,
}: {
  slot: SlotRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cards: CardRef[];
  patterns: PatternRow[];
  timeZone: string;
  now: Date;
  leadEnd: Date;
  horizonEnd: Date;
  canManage: boolean;
  onEditPattern: (pattern: PatternRow) => void;
}) {
  const lang = useLang();
  const t = COPY[lang];
  const [loaded, setLoaded] = React.useState<string | null>(null);
  const [capacity, setCapacity] = React.useState(1);
  const [cardIds, setCardIds] = React.useState<string[]>([]);
  const [startsAt, setStartsAt] = React.useState<Date | null>(null);
  const [reserving, setReserving] = React.useState(false);
  const [reserveCard, setReserveCard] = React.useState<string | undefined>();
  const [note, setNote] = React.useState("");

  // Fresh values when another slot opens, or this one changed on the server.
  const key = open && slot ? `${slot.id}:${slot.capacity}:${slot.cards.join()}:${slot.startsAt}` : null;
  if (key !== loaded) {
    setLoaded(key);
    if (key && slot) {
      setCapacity(slot.capacity);
      setCardIds(slot.cards);
      setStartsAt(new Date(slot.startsAt));
      setReserving(false);
      setReserveCard(slot.cards[0]);
      setNote("");
    }
  }

  const update = useAdShopMutation<Record<string, unknown>, SlotRow>((body) => api<SlotRow>(`/ad-shop/slots/${slot?.id}`, { method: "PUT", body }));
  const remove = useAdShopMutation<void, void>(() => api<void>(`/ad-shop/slots/${slot?.id}`, { method: "DELETE" }));
  const reserve = useAdShopMutation<{ cardId: string; note: string | null }, SlotRow>((body) =>
    api<SlotRow>(`/ad-shop/slots/${slot?.id}/reserve`, { method: "POST", body }),
  );
  const free = useAdShopMutation<string, void>((id) => api<void>(`/ad-shop/bookings/${id}`, { method: "DELETE" }));
  const fields = update.error instanceof ApiError ? update.error.fields : {};

  if (!slot) return null;
  const cardsById = new Map(cards.map((c) => [c.id, c]));
  const pattern = slot.patternId ? patterns.find((p) => p.id === slot.patternId) : undefined;
  const standing = slotStanding(slot, now, leadEnd, horizonEnd);
  const badge = { tone: standingTones[standing.note ?? "open"], label: t.standing[standing.note ?? "open"] };
  const past = new Date(slot.startsAt).getTime() <= now.getTime();
  const editable = canManage && !past && !slot.removed;
  const dirty =
    capacity !== slot.capacity ||
    cardIds.slice().sort().join() !== slot.cards.slice().sort().join() ||
    (startsAt !== null && startsAt.getTime() !== new Date(slot.startsAt).getTime());
  const free_ = slot.capacity - slot.bookings.length;

  const saveChanges = () => {
    const body: Record<string, unknown> = {};
    if (capacity !== slot.capacity) body.capacity = capacity;
    if (cardIds.slice().sort().join() !== slot.cards.slice().sort().join()) body.cards = cardIds;
    if (startsAt && startsAt.getTime() !== new Date(slot.startsAt).getTime()) body.startsAt = startsAt.toISOString();
    update.mutate(body, {
      onSuccess: (row) => toast.success(row.id !== slot.id ? t.moved : t.saved, { description: row.id !== slot.id ? t.movedHint : undefined }),
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        wide
        title={
          <span className="flex flex-wrap items-baseline gap-x-2">
            {dayLabel(dayOf(slot.startsAt, timeZone), lang)}
            <span className="font-mono text-[18px] text-muted-foreground">{clockLabel(minutesOf(slot.startsAt, timeZone), lang)}</span>
          </span>
        }
        description={pattern ? t.fromPattern(weekdaysLabel(pattern.weekdays, lang), clockList(pattern.times, lang), slot.edited) : t.ownSlot}
      >
        <div className="-mx-6 grid grid-cols-[minmax(0,1fr)] max-h-[64vh] gap-6 overflow-y-auto px-6 pb-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={badge.tone} dot>
              {badge.label}
            </Badge>
            <Badge tone="outline">{t.booked(slot.taken, slot.capacity)}</Badge>
            {slot.cards.map((id) => (
              <Badge key={id} tone="neutral">
                {cardsById.get(id)?.name ?? t.deletedCard}
              </Badge>
            ))}
          </div>

          <section className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-mono text-[11px] tracking-wide text-subtle uppercase">{t.places}</h3>
              <CapacityBar capacity={slot.capacity} bookings={slot.bookings} className="w-24 sm:w-40" />
            </div>
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
              {slot.bookings.map((booking) => (
                <li key={booking.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border px-3.5 py-2.5">
                  <span className={cn("h-8 w-1 shrink-0 rounded-full", stateFills[booking.state])} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-[13.5px] font-medium">{cardsById.get(booking.rateCardId)?.name ?? t.deletedCard}</span>
                      <Badge tone={stateTones[booking.state]}>{stateLabel(booking.state, lang)}</Badge>
                    </span>
                    <span className="mt-0.5 block text-[12.5px] leading-snug text-muted-foreground">
                      {booking.orderId ? (
                        <Link href={`/ad-shop/orders/${booking.orderId}`} className="inline-flex items-center gap-0.5 font-medium text-blue-text hover:underline">
                          {t.order(booking.orderNumber ?? 0)} <ArrowUpRight className="size-3" />
                        </Link>
                      ) : (
                        booking.note
                      )}
                      {booking.holdUntil && (
                        <span className="text-amber-text">
                          {booking.note || booking.orderId ? " · " : ""}
                          {t.heldUntil(dateTime(booking.holdUntil, timeZone, lang), fromNow(booking.holdUntil, now.getTime(), lang))}
                        </span>
                      )}
                    </span>
                  </span>
                  {canManage && booking.state === "reserved" && (
                    <Button
                      size="sm"
                      variant="ghost"
                      loading={free.isPending && free.variables === booking.id}
                      onClick={() => free.mutate(booking.id, { onSuccess: () => toast.success(t.freed), onError: (e) => toast.error(errorMessage(e)) })}
                    >
                      <X /> {t.freeIt}
                    </Button>
                  )}
                </li>
              ))}
              {Array.from({ length: Math.max(0, free_) }, (_, i) =>
                i === 0 && reserving ? (
                  <li key="reserve" className="grid gap-3 rounded-xl border border-blue/40 bg-blue-soft/40 px-3.5 py-3">
                    <div className="grid gap-3 sm:grid-cols-[200px_minmax(0,1fr)]">
                      <Select value={reserveCard} onValueChange={setReserveCard} options={slot.cards.map((id) => ({ value: id, label: cardsById.get(id)?.name ?? t.card }))} />
                      <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder={t.whoFor} />
                    </div>
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="ghost" onClick={() => setReserving(false)}>
                        {t.cancel}
                      </Button>
                      <Button
                        size="sm"
                        loading={reserve.isPending}
                        disabled={!reserveCard}
                        onClick={() =>
                          reserve.mutate(
                            { cardId: reserveCard!, note: note.trim() || null },
                            {
                              onSuccess: () => {
                                toast.success(t.reserved, { description: t.reservedHint });
                                setReserving(false);
                                setNote("");
                              },
                              onError: (e) => toast.error(errorMessage(e)),
                            },
                          )
                        }
                      >
                        {t.reserveIt}
                      </Button>
                    </div>
                  </li>
                ) : (
                  <li key={`free-${i}`} className="flex items-center gap-3 rounded-xl border border-dashed border-border-strong px-3.5 py-2.5">
                    <span className="h-8 w-1 shrink-0 rounded-full bg-border-strong/60" />
                    <span className="flex-1 text-[13px] text-muted-foreground">{t.free}</span>
                    {i === 0 && editable && !slot.blocked && (
                      <Button size="sm" variant="secondary" onClick={() => setReserving(true)}>
                        {t.reserveByHand}
                      </Button>
                    )}
                  </li>
                ),
              )}
            </ul>
          </section>

          {editable && (
            <section className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 border-t border-border pt-5">
              <h3 className="font-mono text-[11px] tracking-wide text-subtle uppercase">{t.changeIt}</h3>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t.adsInIt} error={fields.capacity}>
                  <Stepper value={capacity} onChange={setCapacity} min={Math.max(1, slot.taken)} max={20} label={t.adsInIt} />
                </Field>
                <Field label={t.when} error={fields.startsAt} hint={slot.taken > 0 ? t.bookedStay : slot.patternId ? t.movingLeaves : undefined}>
                  <DateTimePicker value={startsAt} onChange={setStartsAt} timeZone={timeZone} min={now} disabled={slot.taken > 0} />
                </Field>
              </div>
              <Field label={t.for} error={fields.cards}>
                <PickChips value={cardIds} onChange={setCardIds} options={cards.map((c) => ({ value: c.id, label: c.name, muted: !c.active }))} />
              </Field>
              {update.error && Object.keys(fields).length === 0 && <p className="text-[13px] text-rose-text">{errorMessage(update.error)}</p>}
              <div className="flex justify-end">
                <Button size="sm" disabled={!dirty} loading={update.isPending} onClick={saveChanges}>
                  {t.saveChanges}
                </Button>
              </div>
            </section>
          )}
        </div>
        <DialogFooter className="flex-wrap items-center">
          {canManage && !past && (slot.removed ? (
            <Button
              variant="secondary"
              className="me-auto"
              loading={update.isPending}
              onClick={() => update.mutate({ restore: true }, { onSuccess: () => toast.success(t.putBack) })}
            >
              <RotateCcw /> {t.putItBack}
            </Button>
          ) : (
            <Button
              variant="danger-ghost"
              className="me-auto"
              disabled={slot.taken > 0}
              loading={remove.isPending}
              onClick={() =>
                remove.mutate(undefined, {
                  onSuccess: () => {
                    toast.success(t.removed, { description: slot.patternId ? t.removedHint : undefined });
                    onOpenChange(false);
                  },
                  onError: (e) => toast.error(errorMessage(e)),
                })
              }
            >
              <Trash2 /> {t.remove}
            </Button>
          ))}
          {pattern && canManage && (
            <Button variant="ghost" onClick={() => onEditPattern(pattern)}>
              <Repeat /> {t.thePattern}
            </Button>
          )}
          <DialogClose asChild>
            <Button variant="secondary">
              <CalendarClock /> {t.done}
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
