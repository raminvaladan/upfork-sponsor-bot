"use client";

import { Plus } from "lucide-react";
import * as React from "react";
import { useLang } from "@/components/i18n/lang-provider";
import type { BlockRow, CardRef, SlotRow } from "@/lib/ad-shop";
import {
  clockLabel,
  compareDays,
  dayKey,
  dayOf,
  formatDay,
  minutesOf,
  monthDay,
  monthGrid,
  monthOf,
  sameDay,
  sameMonth,
  weekdayName,
  weekOrder,
  type Day,
} from "@/lib/calendar";
import type { MonthView } from "@/lib/calendar-system";
import { digits } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { CapacityBar } from "./parts";
import { blockOnDay, slotStanding, type Selection } from "./week-grid";

const roseHatch = "bg-[repeating-linear-gradient(-45deg,color-mix(in_srgb,var(--rose)_14%,transparent)_0_1px,transparent_1px_7px)]";

/**
 * A month of the calendar in the page's calendar: Gregorian from Monday in English, Persian from Saturday (right to
 * left) in Persian. Each day lists its slots with their places as bars, says when it is blocked, and fades past the
 * booking horizon. Dragging across days picks them; the + on a day picks just that one.
 */
export function MonthGrid({
  view,
  timeZone,
  slots,
  blocks,
  now,
  leadEnd,
  horizonEnd,
  canManage,
  onSlot,
  onBlock,
  onSelect,
  onOpenDay,
}: {
  /** The month shown, in the page's calendar. */
  view: MonthView;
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
  /** Opens a day in the week view (its "+3 more"). */
  onOpenDay: (day: Day) => void;
}) {
  const lang = useLang();
  const fa = lang === "fa";
  const days = monthGrid(view, lang);
  const today = dayOf(now, timeZone);
  const longDay = (day: Day) => formatDay(day, { month: "long", day: "numeric" }, lang);
  const horizonDay = dayOf(horizonEnd, timeZone);
  const [drag, setDrag] = React.useState<{ a: number; b: number } | null>(null);

  const byDay = new Map<string, SlotRow[]>();
  for (const slot of slots) {
    if (slot.removed) continue;
    const key = dayKey(dayOf(slot.startsAt, timeZone));
    byDay.set(key, [...(byDay.get(key) ?? []), slot]);
  }

  const cellAt = (event: React.PointerEvent) => {
    const el = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-cell]");
    return el ? Number(el.getAttribute("data-cell")) : null;
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!canManage || event.button !== 0) return;
    if ((event.target as HTMLElement).closest("[data-slot],[data-block],[data-more],[data-add]")) return;
    const index = cellAt(event);
    if (index === null) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ a: index, b: index });
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const index = cellAt(event);
    if (index !== null && index !== drag.b) setDrag({ ...drag, b: index });
  };

  const finish = () => {
    if (!drag) return;
    const lo = Math.min(drag.a, drag.b);
    const hi = Math.max(drag.a, drag.b);
    setDrag(null);
    onSelect({ days: days.slice(lo, hi + 1), from: 600, to: 660, source: "month" });
  };

  const lo = drag ? Math.min(drag.a, drag.b) : -1;
  const hi = drag ? Math.max(drag.a, drag.b) : -1;

  return (
    <div>
      <div className="grid grid-cols-7 border-b border-border">
        {weekOrder(lang).map((weekday, i) => (
          <div key={weekday} className={cn("px-2 py-2.5 font-mono text-[10.5px] tracking-[0.12em] text-subtle uppercase sm:px-3", i > 0 && "border-s border-border")}>
            <span className="sm:hidden">{weekdayName(weekday, lang, "letter")}</span>
            <span className="hidden sm:inline">{weekdayName(weekday, lang)}</span>
          </div>
        ))}
      </div>
      <div
        className={cn("grid grid-cols-7 gap-px bg-border select-none", canManage && "touch-pan-y")}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finish}
        onPointerCancel={() => setDrag(null)}
      >
        {days.map((day, index) => {
          const inMonth = sameMonth(monthOf(day, lang), view);
          const date = monthDay(day, lang);
          const isToday = sameDay(day, today);
          const past = compareDays(day, today) < 0;
          const beyond = compareDays(day, horizonDay) > 0;
          const own = (byDay.get(dayKey(day)) ?? []).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
          const spans = blocks.map((b) => ({ block: b, span: blockOnDay(b, day, timeZone)! })).filter((x) => x.span);
          const whole = spans.find((x) => x.span.from === 0 && x.span.to === 1440);
          const selected = index >= lo && index <= hi;
          const shown = own.slice(0, 3);
          return (
            <div
              key={dayKey(day)}
              data-cell={index}
              className={cn(
                "group relative flex min-h-[92px] flex-col gap-1 bg-background p-1.5 transition-colors sm:min-h-[128px] sm:p-2",
                !inMonth && "bg-muted",
                whole && roseHatch,
                canManage && !past && "cursor-pointer hover:bg-muted",
                selected && "bg-blue-soft hover:bg-blue-soft",
              )}
            >
              {beyond && <div aria-hidden className="pointer-events-none absolute inset-0 bg-hatch opacity-70" />}
              {selected && <div aria-hidden className="pointer-events-none absolute inset-0 z-[3] ring-2 ring-blue/60 ring-inset" />}
              <div className="relative z-[1] flex items-center justify-between gap-1">
                <span
                  className={cn(
                    "font-display tabular text-[15px] leading-none font-medium sm:text-[17px]",
                    !inMonth && "text-subtle",
                    past && inMonth && "text-muted-foreground",
                    isToday && "-ms-0.5 rounded-md bg-blue px-1.5 py-1 text-white",
                  )}
                >
                  {date === 1 && !fa ? <span className="hidden sm:inline">{formatDay(day, { month: "short" }, lang)} </span> : null}
                  {digits(lang, date)}
                  {date === 1 && fa ? <span className="hidden sm:inline"> {formatDay(day, { month: "short" }, lang)}</span> : null}
                </span>
                {canManage && !past && (
                  <button
                    type="button"
                    data-add
                    aria-label={fa ? `افزودن جایگاه در ${longDay(day)}` : `Add slots on ${longDay(day)}`}
                    onClick={() => onSelect({ days: [day], from: 600, to: 660, source: "month" })}
                    className="focus-ring hidden size-6 place-items-center rounded-md text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:bg-muted hover:text-foreground focus-visible:opacity-100 sm:grid"
                  >
                    <Plus className="size-3.5" />
                  </button>
                )}
              </div>

              {whole ? (
                <button
                  type="button"
                  data-block
                  onClick={() => onBlock(whole.block)}
                  className="focus-ring relative z-[1] truncate rounded-md px-1 text-start text-[11px] font-medium text-rose-text hover:underline"
                >
                  {fa ? "مسدود" : "Blocked"}
                  {whole.block.note ? ` · ${whole.block.note}` : ""}
                </button>
              ) : (
                spans.map(({ block, span }) => (
                  <button
                    key={block.id}
                    type="button"
                    data-block
                    onClick={() => onBlock(block)}
                    className="focus-ring relative z-[1] hidden h-5 items-center gap-1 truncate rounded-md border border-rose/25 bg-rose-soft px-1.5 text-start font-mono text-[10.5px] text-rose-text sm:flex"
                  >
                    {clockLabel(span.from, lang)}–{clockLabel(span.to, lang)} {fa ? "مسدود" : "blocked"}
                  </button>
                ))
              )}

              {/* Slots: chips on wide screens, dots on phones */}
              <div className="relative z-[1] hidden flex-col gap-0.5 sm:flex">
                {shown.map((slot) => {
                  const standing = slotStanding(slot, now, leadEnd, horizonEnd);
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      data-slot
                      onClick={() => onSlot(slot)}
                      className={cn(
                        "focus-ring flex h-6 items-center gap-2 rounded-md px-1.5 text-start transition-colors hover:bg-card hover:shadow-[0_0_0_1px_var(--border-strong)]",
                        !standing.sellable && standing.note !== "full" && "opacity-60",
                      )}
                    >
                      <span className="font-mono text-[11px] font-medium tabular">{clockLabel(minutesOf(slot.startsAt, timeZone), lang)}</span>
                      <CapacityBar capacity={slot.capacity} bookings={slot.bookings} size="sm" className="flex-1" />
                    </button>
                  );
                })}
                {own.length > shown.length && (
                  <button
                    type="button"
                    data-more
                    onClick={() => onOpenDay(day)}
                    className="focus-ring self-start rounded px-1.5 text-[11px] text-muted-foreground hover:text-foreground hover:underline"
                  >
                    {fa ? `+${digits(lang, own.length - shown.length)} دیگر` : `+${own.length - shown.length} more`}
                  </button>
                )}
              </div>
              {own.length > 0 && (
                <button
                  type="button"
                  data-more
                  aria-label={fa ? `${digits(lang, own.length)} جایگاه در ${longDay(day)}` : `${own.length} slots on ${longDay(day)}`}
                  onClick={() => onOpenDay(day)}
                  className="relative z-[1] mt-auto flex flex-wrap gap-[3px] sm:hidden"
                >
                  {own.slice(0, 8).map((slot) => (
                    <span
                      key={slot.id}
                      className={cn(
                        "size-[7px] rounded-full",
                        slot.taken >= slot.capacity ? "bg-foreground" : slot.taken > 0 ? "bg-blue" : "border border-blue",
                      )}
                    />
                  ))}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
