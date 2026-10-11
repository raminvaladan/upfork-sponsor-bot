"use client";

import * as React from "react";
import type { BlockRow, CardRef, SlotRow } from "@/lib/ad-shop";
import { addDays, clockLabel, compareDays, dayKey, dayOf, dayStart, minutesOf, sameDay, weekdayShort, type Day } from "@/lib/calendar";
import { cn } from "@/lib/utils";
import { CapacityBar } from "./parts";

/** A stretch the owner picked on the calendar: one or more days, and a time range on them (week view). */
export interface Selection {
  days: Day[];
  from: number;
  to: number;
  source: "week" | "month";
}

const HOUR = 64;
const SLOT_H = 58;
const GUTTER = 56;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Where a block falls on one day, in minutes, or null when it doesn't touch it. */
export function blockOnDay(block: BlockRow, day: Day, timeZone: string) {
  const start = dayStart(day, timeZone).getTime();
  const end = dayStart(addDays(day, 1), timeZone).getTime();
  const s = new Date(block.startsAt).getTime();
  const e = new Date(block.endsAt).getTime();
  if (e <= start || s >= end) return null;
  return { from: s <= start ? 0 : minutesOf(block.startsAt, timeZone), to: e >= end ? 1440 : minutesOf(block.endsAt, timeZone) };
}

interface Placed {
  slot: SlotRow;
  top: number;
  lane: number;
  lanes: number;
}

/** Slots that would overlap on screen go side by side, in as few lanes as each cluster needs. */
function layout(items: { slot: SlotRow; top: number }[]): Placed[] {
  const result: Placed[] = [];
  let cluster: { slot: SlotRow; top: number; lane: number }[] = [];
  let laneEnds: number[] = [];
  let clusterEnd = -Infinity;
  const flush = () => {
    for (const c of cluster) result.push({ ...c, lanes: laneEnds.length });
    cluster = [];
    laneEnds = [];
  };
  for (const item of [...items].sort((a, b) => a.top - b.top)) {
    if (item.top >= clusterEnd) {
      flush();
      clusterEnd = -Infinity;
    }
    let lane = laneEnds.findIndex((end) => end <= item.top);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(0);
    }
    laneEnds[lane] = item.top + SLOT_H;
    cluster.push({ ...item, lane });
    clusterEnd = Math.max(clusterEnd, item.top + SLOT_H);
  }
  flush();
  return result;
}

/** How a slot stands right now, for its accent and its small print. */
export function slotStanding(slot: SlotRow, now: Date, leadEnd: Date, horizonEnd: Date) {
  const at = new Date(slot.startsAt).getTime();
  if (slot.removed) return { accent: "", note: "removed", sellable: false };
  if (at <= now.getTime()) return { accent: "before:bg-border-strong", note: "past", sellable: false };
  if (slot.blocked) return { accent: "before:bg-rose", note: "blocked", sellable: false };
  if (slot.taken >= slot.capacity) return { accent: "before:bg-foreground", note: "full", sellable: false };
  if (at < leadEnd.getTime()) return { accent: "before:bg-amber", note: "too soon", sellable: false };
  if (at > horizonEnd.getTime()) return { accent: "before:bg-border-strong", note: "not open yet", sellable: false };
  return { accent: "before:bg-blue", note: null, sellable: true };
}

export function cardLabel(slot: SlotRow, cards: Map<string, CardRef>) {
  const first = slot.cards.map((id) => cards.get(id)?.name).find(Boolean);
  if (!first) return "No rate card";
  return slot.cards.length > 1 ? `${first} +${slot.cards.length - 1}` : first;
}

/**
 * A week of the calendar on an hour grid, in the workspace's time. Slots sit at their time with their places drawn as
 * bars; blocks and the stretch beyond the booking horizon are hatched; the past is shaded and "now" is a blue line.
 * Dragging across the grid picks days and a time range; a click picks half an hour.
 */
export function WeekGrid({
  start,
  timeZone,
  slots,
  blocks,
  now,
  leadEnd,
  horizonEnd,
  cards,
  canManage,
  onSlot,
  onBlock,
  onSelect,
}: {
  start: Day;
  timeZone: string;
  slots: SlotRow[];
  blocks: BlockRow[];
  now: Date;
  leadEnd: Date;
  horizonEnd: Date;
  cards: Map<string, CardRef>;
  canManage: boolean;
  onSlot: (slot: SlotRow) => void;
  onBlock: (block: BlockRow) => void;
  onSelect: (selection: Selection) => void;
}) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const today = dayOf(now, timeZone);
  const nowMinutes = minutesOf(now, timeZone);
  const horizonDay = dayOf(horizonEnd, timeZone);
  const horizonMinutes = minutesOf(horizonEnd, timeZone);
  const scroller = React.useRef<HTMLDivElement>(null);
  const grid = React.useRef<HTMLDivElement>(null);
  const [drag, setDrag] = React.useState<{ a: { d: number; m: number }; b: { d: number; m: number }; moved: boolean } | null>(null);

  const byDay = new Map<string, SlotRow[]>();
  for (const slot of slots) {
    const key = dayKey(dayOf(slot.startsAt, timeZone));
    byDay.set(key, [...(byDay.get(key) ?? []), slot]);
  }

  // Open each week at the morning, or earlier when a slot starts before it.
  const firstHour = Math.min(8, ...slots.map((s) => Math.floor(minutesOf(s.startsAt, timeZone) / 60)));
  const weekKey = dayKey(start);
  React.useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = Math.max(0, firstHour * HOUR - 16);
    // Only when the week changes: later refreshes shouldn't move what the owner is looking at.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekKey]);

  const point = (event: React.PointerEvent) => {
    const rect = grid.current!.getBoundingClientRect();
    const column = (rect.width - GUTTER) / 7;
    return {
      d: clamp(Math.floor((event.clientX - rect.left - GUTTER) / column), 0, 6),
      raw: clamp(((event.clientY - rect.top) / HOUR) * 60, 0, 1439),
      inGutter: event.clientX - rect.left < GUTTER,
    };
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!canManage || event.button !== 0) return;
    if ((event.target as HTMLElement).closest("[data-slot],[data-block]")) return;
    const p = point(event);
    if (p.inGutter) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const m = Math.round(p.raw / 15) * 15;
    setDrag({ a: { d: p.d, m: Math.floor(p.raw / 30) * 30 }, b: { d: p.d, m }, moved: false });
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const p = point(event);
    const m = Math.round(p.raw / 15) * 15;
    if (p.d === drag.b.d && m === drag.b.m) return;
    const moved = drag.moved || p.d !== drag.a.d || Math.abs(m - drag.a.m) >= 30;
    setDrag({ ...drag, b: { d: p.d, m }, moved });
  };

  const finish = () => {
    if (!drag) return;
    const d1 = Math.min(drag.a.d, drag.b.d);
    const d2 = Math.max(drag.a.d, drag.b.d);
    let from = drag.moved ? Math.min(drag.a.m, drag.b.m) : drag.a.m;
    let to = drag.moved ? Math.max(drag.a.m, drag.b.m) : drag.a.m + 60;
    if (to - from < 30) to = from + 30;
    if (to > 1440) {
      to = 1440;
      from = Math.min(from, 1410);
    }
    setDrag(null);
    onSelect({ days: days.slice(d1, d2 + 1), from, to, source: "week" });
  };

  const selection = drag
    ? {
        d1: Math.min(drag.a.d, drag.b.d),
        d2: Math.max(drag.a.d, drag.b.d),
        from: drag.moved ? Math.min(drag.a.m, drag.b.m) : drag.a.m,
        to: drag.moved ? Math.max(drag.a.m, drag.b.m, Math.min(drag.a.m, drag.b.m) + 15) : drag.a.m + 60,
      }
    : null;

  return (
    <div className="overflow-x-auto">
      <div className="min-w-[780px]">
        {/* Day headings */}
        <div className="grid border-b border-border" style={{ gridTemplateColumns: `${GUTTER}px repeat(7, minmax(0, 1fr))` }}>
          <div className="flex items-end justify-center pb-2 font-mono text-[10px] text-subtle">{timeZone === "UTC" ? "UTC" : ""}</div>
          {days.map((day, i) => {
            const isToday = sameDay(day, today);
            const past = compareDays(day, today) < 0;
            const own = byDay.get(dayKey(day)) ?? [];
            const live = own.filter((s) => !s.removed);
            const taken = live.reduce((n, s) => n + s.taken, 0);
            const capacity = live.reduce((n, s) => n + s.capacity, 0);
            return (
              <div key={dayKey(day)} className={cn("border-s border-border px-3 pt-3 pb-2.5", past && "opacity-55")}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className={cn("font-mono text-[10.5px] tracking-[0.12em] uppercase", isToday ? "text-blue-text" : "text-subtle")}>{weekdayShort[i]}</span>
                  {capacity > 0 && (
                    <span className="font-mono text-[10.5px] text-subtle tabular">
                      {taken}/{capacity}
                    </span>
                  )}
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <span
                    className={cn(
                      "font-display tabular text-[24px] leading-none font-medium",
                      isToday && "-ms-1 rounded-md bg-foreground px-1.5 py-0.5 text-background",
                    )}
                  >
                    {day.day}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* The hour grid */}
        <div ref={scroller} className="relative h-[min(68vh,700px)] overflow-y-auto overscroll-contain">
          <div
            ref={grid}
            className={cn("relative grid select-none", canManage && "cursor-crosshair")}
            style={{ gridTemplateColumns: `${GUTTER}px repeat(7, minmax(0, 1fr))`, height: 24 * HOUR }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={finish}
            onPointerCancel={() => setDrag(null)}
          >
            {/* Hours */}
            <div className="relative">
              {Array.from({ length: 24 }, (_, h) =>
                h === 0 ? null : (
                  <span key={h} className="absolute inset-e-2.5 -translate-y-1/2 font-mono text-[10.5px] text-subtle tabular" style={{ top: h * HOUR }}>
                    {clockLabel(h * 60)}
                  </span>
                ),
              )}
              {days.some((d) => sameDay(d, today)) && (
                <span
                  className="absolute inset-e-1.5 z-20 -translate-y-1/2 rounded bg-blue px-1 font-mono text-[10px] font-medium text-white tabular"
                  style={{ top: (nowMinutes / 60) * HOUR }}
                >
                  {clockLabel(nowMinutes)}
                </span>
              )}
            </div>

            {days.map((day, i) => {
              const isToday = sameDay(day, today);
              const past = compareDays(day, today) < 0;
              const beyond = compareDays(day, horizonDay) > 0;
              const own = byDay.get(dayKey(day)) ?? [];
              const placed = layout(own.map((slot) => ({ slot, top: (minutesOf(slot.startsAt, timeZone) / 60) * HOUR })));
              const dayBlocks = blocks.map((b) => ({ block: b, span: blockOnDay(b, day, timeZone) })).filter((x) => x.span);
              return (
                <div
                  key={dayKey(day)}
                  className="relative border-s border-border"
                  style={{
                    backgroundImage: `linear-gradient(to bottom, var(--border) 1px, transparent 1px), linear-gradient(to bottom, transparent ${HOUR / 2}px, color-mix(in srgb, var(--border) 45%, transparent) ${HOUR / 2}px, color-mix(in srgb, var(--border) 45%, transparent) ${HOUR / 2 + 1}px, transparent ${HOUR / 2 + 1}px)`,
                    backgroundSize: `100% ${HOUR}px`,
                  }}
                >
                  {/* The past, shaded */}
                  {(past || isToday) && (
                    <div className="pointer-events-none absolute inset-x-0 top-0 bg-muted/60" style={{ height: past ? "100%" : (nowMinutes / 60) * HOUR }} />
                  )}
                  {/* Beyond the booking horizon, hatched */}
                  {(beyond || sameDay(day, horizonDay)) && (
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-hatch" style={{ top: beyond ? 0 : (horizonMinutes / 60) * HOUR }}>
                      {(sameDay(day, horizonDay) || (beyond && i === 0)) && (
                        <span className="absolute top-1.5 inset-s-1.5 rounded bg-background/90 px-1.5 py-0.5 text-[10.5px] text-muted-foreground">Not open yet</span>
                      )}
                    </div>
                  )}
                  {/* Blocks */}
                  {dayBlocks.map(({ block, span }) => (
                    <button
                      key={block.id}
                      type="button"
                      data-block
                      onClick={() => onBlock(block)}
                      className="focus-ring absolute inset-x-0 z-[1] flex flex-col justify-start overflow-hidden border-y border-rose/25 bg-[repeating-linear-gradient(-45deg,color-mix(in_srgb,var(--rose)_16%,transparent)_0_1px,transparent_1px_7px)] text-start transition-colors hover:bg-rose-soft/40"
                      style={{ top: (span!.from / 60) * HOUR, height: Math.max(14, ((span!.to - span!.from) / 60) * HOUR) }}
                    >
                      <span className="absolute inset-y-0 inset-s-0 w-[3px] bg-rose/70" />
                      <span className="block truncate px-2.5 pt-1 text-[11px] font-medium text-rose-text">
                        Blocked{block.note ? ` · ${block.note}` : ""}
                      </span>
                    </button>
                  ))}
                  {/* Slots */}
                  {placed.map(({ slot, top, lane, lanes }) => {
                    const standing = slotStanding(slot, now, leadEnd, horizonEnd);
                    const minutes = minutesOf(slot.startsAt, timeZone);
                    return (
                      <button
                        key={slot.id}
                        type="button"
                        data-slot
                        onClick={() => onSlot(slot)}
                        className={cn(
                          "focus-ring group absolute z-[2] overflow-hidden rounded-lg border bg-card py-1.5 pe-2 ps-3 text-start shadow-[0_1px_2px_rgb(0_0_0/0.05)] transition-[transform,box-shadow,border-color] duration-150 hover:z-[3] hover:-translate-y-px hover:border-border-strong hover:shadow-soft",
                          "before:absolute before:inset-y-1.5 before:inset-s-1 before:w-[3px] before:rounded-full",
                          standing.accent,
                          slot.removed ? "border-dashed border-border-strong bg-transparent opacity-60 shadow-none" : "border-border",
                          standing.note === "past" && "opacity-70",
                        )}
                        style={{
                          top: top + 1,
                          height: SLOT_H - 3,
                          left: `calc(${(lane / lanes) * 100}% + 3px)`,
                          width: `calc(${100 / lanes}% - 6px)`,
                        }}
                      >
                        <span className="flex items-center justify-between gap-1">
                          <span className={cn("font-mono text-[11.5px] font-medium tabular", slot.removed && "line-through")}>{clockLabel(minutes)}</span>
                          <span className="truncate font-mono text-[10px] text-subtle tabular">
                            {standing.note && standing.note !== "full" ? standing.note : `${slot.taken}/${slot.capacity}`}
                          </span>
                        </span>
                        {!slot.removed && <CapacityBar capacity={slot.capacity} bookings={slot.bookings} size="sm" className="mt-1.5" />}
                        <span className="mt-1 block truncate text-[10.5px] leading-tight text-muted-foreground">{cardLabel(slot, cards)}</span>
                      </button>
                    );
                  })}
                  {/* Now */}
                  {isToday && (
                    <div className="pointer-events-none absolute inset-x-0 z-[4] h-px bg-blue" style={{ top: (nowMinutes / 60) * HOUR }}>
                      <span className="absolute -top-[3.5px] -inset-s-[4px] size-2 rounded-full bg-blue ring-2 ring-background" />
                    </div>
                  )}
                  {/* What is being picked */}
                  {selection && i >= selection.d1 && i <= selection.d2 && (
                    <div
                      className="pointer-events-none absolute inset-x-1 z-[5] rounded-lg border border-blue/60 bg-blue/10 shadow-[0_0_0_3px_var(--ring)]"
                      style={{ top: (selection.from / 60) * HOUR, height: ((selection.to - selection.from) / 60) * HOUR }}
                    >
                      {i === selection.d1 && (
                        <span className="absolute top-1 inset-s-1.5 rounded bg-blue px-1 font-mono text-[10px] font-medium text-white tabular">
                          {clockLabel(selection.from)}–{clockLabel(Math.min(selection.to, 1440))}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
