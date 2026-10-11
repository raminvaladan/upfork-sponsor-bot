"use client";

import { ArrowUpRight, CalendarClock, Repeat, RotateCcw, Trash2, X } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DateTimePicker } from "@/components/ui/date-picker";
import { Dialog, DialogClose, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { api, ApiError, errorMessage } from "@/lib/api";
import { stateFills, stateLabels, stateTones, useAdShopMutation, type CardRef, type PatternRow, type SlotRow } from "@/lib/ad-shop";
import { clockLabel, dayLabel, dayOf, minutesOf, weekdaysLabel } from "@/lib/calendar";
import { dateTime, fromNow } from "@/lib/time";
import { cn } from "@/lib/utils";
import { CapacityBar, PickChips, Stepper } from "./parts";
import { slotStanding } from "./week-grid";

const standingBadges: Record<string, { tone: "blue" | "amber" | "neutral" | "rose" | "outline"; label: string }> = {
  open: { tone: "blue", label: "Open for booking" },
  "too soon": { tone: "amber", label: "Too soon to sell" },
  "not open yet": { tone: "neutral", label: "Beyond the horizon" },
  blocked: { tone: "rose", label: "Blocked" },
  removed: { tone: "outline", label: "Removed" },
  past: { tone: "neutral", label: "Past" },
  full: { tone: "neutral", label: "Fully booked" },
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
  const badge = standingBadges[standing.note ?? "open"];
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
      onSuccess: (row) => toast.success(row.id !== slot.id ? "Slot moved" : "Slot saved", { description: row.id !== slot.id ? "It left its weekly pattern; the old time stays free of it." : undefined }),
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        wide
        title={
          <span className="flex flex-wrap items-baseline gap-x-2">
            {dayLabel(dayOf(slot.startsAt, timeZone))}
            <span className="font-mono text-[18px] text-muted-foreground">{clockLabel(minutesOf(slot.startsAt, timeZone))}</span>
          </span>
        }
        description={
          pattern
            ? `From the weekly pattern ${weekdaysLabel(pattern.weekdays).toLowerCase()} at ${pattern.times.map(clockLabel).join(", ")}${slot.edited ? ", changed by hand" : ""}.`
            : "A slot of its own."
        }
      >
        <div className="-mx-6 grid grid-cols-[minmax(0,1fr)] max-h-[64vh] gap-6 overflow-y-auto px-6 pb-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={badge.tone} dot>
              {badge.label}
            </Badge>
            <Badge tone="outline">
              {slot.taken} of {slot.capacity} booked
            </Badge>
            {slot.cards.map((id) => (
              <Badge key={id} tone="neutral">
                {cardsById.get(id)?.name ?? "Deleted card"}
              </Badge>
            ))}
          </div>

          <section className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-mono text-[11px] tracking-wide text-subtle uppercase">Places</h3>
              <CapacityBar capacity={slot.capacity} bookings={slot.bookings} className="w-24 sm:w-40" />
            </div>
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
              {slot.bookings.map((booking) => (
                <li key={booking.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border px-3.5 py-2.5">
                  <span className={cn("h-8 w-1 shrink-0 rounded-full", stateFills[booking.state])} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-[13.5px] font-medium">{cardsById.get(booking.rateCardId)?.name ?? "Deleted card"}</span>
                      <Badge tone={stateTones[booking.state]}>{stateLabels[booking.state]}</Badge>
                    </span>
                    <span className="mt-0.5 block text-[12.5px] leading-snug text-muted-foreground">
                      {booking.orderId ? (
                        <Link href={`/ad-shop/orders/${booking.orderId}`} className="inline-flex items-center gap-0.5 font-medium text-blue-text hover:underline">
                          Order #{booking.orderNumber} <ArrowUpRight className="size-3" />
                        </Link>
                      ) : (
                        booking.note
                      )}
                      {booking.holdUntil && (
                        <span className="text-amber-text">
                          {booking.note || booking.orderId ? " · " : ""}held until {dateTime(booking.holdUntil, timeZone)} ({fromNow(booking.holdUntil)})
                        </span>
                      )}
                    </span>
                  </span>
                  {canManage && booking.state === "reserved" && (
                    <Button
                      size="sm"
                      variant="ghost"
                      loading={free.isPending && free.variables === booking.id}
                      onClick={() => free.mutate(booking.id, { onSuccess: () => toast.success("Place freed"), onError: (e) => toast.error(errorMessage(e)) })}
                    >
                      <X /> Free it
                    </Button>
                  )}
                </li>
              ))}
              {Array.from({ length: Math.max(0, free_) }, (_, i) =>
                i === 0 && reserving ? (
                  <li key="reserve" className="grid gap-3 rounded-xl border border-blue/40 bg-blue-soft/40 px-3.5 py-3">
                    <div className="grid gap-3 sm:grid-cols-[200px_minmax(0,1fr)]">
                      <Select value={reserveCard} onValueChange={setReserveCard} options={slot.cards.map((id) => ({ value: id, label: cardsById.get(id)?.name ?? "Card" }))} />
                      <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="Who it’s for (only you see this)" />
                    </div>
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="ghost" onClick={() => setReserving(false)}>
                        Cancel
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
                                toast.success("Place reserved", { description: "It’s yours: the shop won’t sell it." });
                                setReserving(false);
                                setNote("");
                              },
                              onError: (e) => toast.error(errorMessage(e)),
                            },
                          )
                        }
                      >
                        Reserve it
                      </Button>
                    </div>
                  </li>
                ) : (
                  <li key={`free-${i}`} className="flex items-center gap-3 rounded-xl border border-dashed border-border-strong px-3.5 py-2.5">
                    <span className="h-8 w-1 shrink-0 rounded-full bg-border-strong/60" />
                    <span className="flex-1 text-[13px] text-muted-foreground">Free</span>
                    {i === 0 && editable && !slot.blocked && (
                      <Button size="sm" variant="secondary" onClick={() => setReserving(true)}>
                        Reserve by hand
                      </Button>
                    )}
                  </li>
                ),
              )}
            </ul>
          </section>

          {editable && (
            <section className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 border-t border-border pt-5">
              <h3 className="font-mono text-[11px] tracking-wide text-subtle uppercase">Change it</h3>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Ads in it" error={fields.capacity}>
                  <Stepper value={capacity} onChange={setCapacity} min={Math.max(1, slot.taken)} max={20} label="Ads in it" />
                </Field>
                <Field
                  label="When"
                  error={fields.startsAt}
                  hint={slot.taken > 0 ? "Booked slots stay at their time." : slot.patternId ? "Moving it takes it out of its weekly pattern." : undefined}
                >
                  <DateTimePicker value={startsAt} onChange={setStartsAt} timeZone={timeZone} min={now} disabled={slot.taken > 0} />
                </Field>
              </div>
              <Field label="For" error={fields.cards}>
                <PickChips value={cardIds} onChange={setCardIds} options={cards.map((c) => ({ value: c.id, label: c.name, muted: !c.active }))} />
              </Field>
              {update.error && Object.keys(fields).length === 0 && <p className="text-[13px] text-rose-text">{errorMessage(update.error)}</p>}
              <div className="flex justify-end">
                <Button size="sm" disabled={!dirty} loading={update.isPending} onClick={saveChanges}>
                  Save changes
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
              onClick={() => update.mutate({ restore: true }, { onSuccess: () => toast.success("Slot put back") })}
            >
              <RotateCcw /> Put it back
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
                    toast.success("Slot removed", { description: slot.patternId ? "Its weekly pattern won’t put it back." : undefined });
                    onOpenChange(false);
                  },
                  onError: (e) => toast.error(errorMessage(e)),
                })
              }
            >
              <Trash2 /> Remove
            </Button>
          ))}
          {pattern && canManage && (
            <Button variant="ghost" onClick={() => onEditPattern(pattern)}>
              <Repeat /> The weekly pattern
            </Button>
          )}
          <DialogClose asChild>
            <Button variant="secondary">
              <CalendarClock /> Done
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
