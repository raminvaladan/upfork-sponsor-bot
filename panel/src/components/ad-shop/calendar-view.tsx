"use client";

import { AlertTriangle, Ban, CalendarDays, CalendarRange, ChevronLeft, ChevronRight, Plus, Repeat, Settings2, Tags, X } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { useLang } from "@/components/i18n/lang-provider";
import { PageHeader, PageSection } from "@/components/shell/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CalendarChip, Stat } from "@/components/ui/data";
import { Dialog, DialogClose, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Corners } from "@/components/ui/marks";
import { Reveal } from "@/components/ui/reveal";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip } from "@/components/ui/tooltip";
import { api, errorMessage } from "@/lib/api";
import {
  stateLabel,
  stateTones,
  useAdShopMutation,
  useCalendarRange,
  useSchedule,
  type BlockRow,
  type BookingState,
  type CardRef,
  type PatternRow,
  type Schedule,
  type SlotRow,
} from "@/lib/ad-shop";
import {
  addDays,
  addMonths,
  clockLabel,
  dayKey,
  dayOf,
  dayStart,
  formatDay,
  minutesOf,
  monthDay,
  monthGrid,
  monthOf,
  monthTitle,
  rangeLabel,
  sameMonth,
  startOfWeek,
  weekdayName,
  weekdaysLabel,
  weekOrder,
  type Day,
} from "@/lib/calendar";
import { count, plural } from "@/lib/format";
import { digits, type Copy, type Lang } from "@/lib/i18n";
import { useMe } from "@/lib/session";
import { dateTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { MonthGrid } from "./month-grid";
import { StateLegend } from "./parts";
import { PatternDialog, type PatternPreset } from "./pattern-dialog";
import { SelectionDialog } from "./selection-dialog";
import { ShopRulesDialog } from "./shop-rules-dialog";
import { SlotDialog } from "./slot-dialog";
import { WeekGrid, type Selection } from "./week-grid";

/** Hairlines between four stat cells laid out 2×2 on narrow screens and 4 across on wide ones. */
const statCell = ["border-e border-b xl:border-b-0", "border-b xl:border-e xl:border-b-0", "border-e", ""];

type View = "month" | "week";

const COPY: Copy<{
  patterns: string;
  newPattern: string;
  patternsEmpty: string;
  addPattern: string;
  blocked: string;
  blocksEmpty: string;
  comingUp: string;
  comingUpEmpty: string;
  rateCard: string;
  order: (n: number, state: string) => string;
  blockedTime: string;
  blockDescription: (span: string) => string;
  blockFromTo: (from: string, to: string) => string;
  close: string;
  lifted: string;
  liftedHint: string;
  lift: string;
  cardFirstToast: string;
  stats: {
    open30: string;
    openHint: string;
    booked30: string;
    bookedOf: (percent: number, places: number) => string;
    bookedHint: string;
    slots30: string;
    slotsFrom: (patterns: number) => string;
    slotsHint: string;
    window: string;
    days: string;
    closes: (lead: number, max: number | null) => string;
    windowHint: string;
  };
  openNext30: (n: number) => string;
  nothingOpen: string;
  title: string;
  description: string;
  rules: string;
  weeklyPattern: string;
  cardFirst: string;
  cardFirstHint: string;
  openCards: string;
  previous: Record<View, string>;
  next: Record<View, string>;
  back: string;
  forward: string;
  today: string;
  everyCard: string;
  view: string;
  month: string;
  week: string;
  dragHint: string;
  didntLoad: string;
  tryAgain: string;
}> = {
  en: {
    patterns: "Weekly patterns",
    newPattern: "New",
    patternsEmpty: "Most shops sell the same times every week. Add yours once and the calendar fills itself up to your horizon.",
    addPattern: "Add a weekly pattern",
    blocked: "Blocked",
    blocksEmpty: "Nothing blocked. Drag across the calendar and choose Block to keep time free.",
    comingUp: "Coming up",
    comingUpEmpty: "No bookings yet. Orders from the ad shop and your own reservations line up here.",
    rateCard: "Rate card",
    order: (n, state) => `#${n} · ${state}`,
    blockedTime: "Blocked time",
    blockDescription: (span) => `${span}. Nothing can be booked in it; bookings made before stay.`,
    blockFromTo: (from, to) => `From ${from} to ${to}, your workspace’s time.`,
    close: "Close",
    lifted: "Block lifted",
    liftedHint: "Its slots are on sale again.",
    lift: "Lift the block",
    cardFirstToast: "Make a rate card first: every slot is for one or more of them.",
    stats: {
      open30: "Open, 30 days",
      openHint: "Places advertisers can book now",
      booked30: "Booked, 30 days",
      bookedOf: (percent, places) => `${percent}% of ${plural(places, "place", undefined, "en")}`,
      bookedHint: "Held, paid or reserved",
      slots30: "Slots, 30 days",
      slotsFrom: (patterns) => `From ${plural(patterns, "weekly pattern", undefined, "en")} and your own`,
      slotsHint: "Times ads can start",
      window: "Booking window",
      days: "days",
      closes: (lead, max) => `Closes ${lead} h before · ${max === null ? "any number" : `up to ${max}`} an order`,
      windowHint: "How far ahead people book",
    },
    openNext30: (n) => `${count(n, "en")} places open in the next 30 days`,
    nothingOpen: "Nothing open in the next 30 days",
    title: "Calendar",
    description: "When ads can run. Weekly patterns fill it up to your booking horizon; add slots of your own, block days off, and see every booking by its state.",
    rules: "Booking rules",
    weeklyPattern: "Weekly pattern",
    cardFirst: "Make a rate card first.",
    cardFirstHint: "Every slot is for one or more rate cards: what’s sold, and at what price.",
    openCards: "Open rate cards",
    previous: { month: "Previous month", week: "Previous week" },
    next: { month: "Next month", week: "Next week" },
    back: "Back",
    forward: "Forward",
    today: "Today",
    everyCard: "Every rate card",
    view: "View",
    month: "Month",
    week: "Week",
    dragHint: "Drag across the calendar to add slots or block time",
    didntLoad: "The calendar didn’t load.",
    tryAgain: "Try again",
  },
  fa: {
    patterns: "الگوهای هفتگی",
    newPattern: "جدید",
    patternsEmpty: "بیشتر فروشگاه‌ها هر هفته همان زمان‌ها را می‌فروشند. یک بار زمان‌های خودتان را اضافه کنید تا تقویم تا مرز رزرو خودش پر شود.",
    addPattern: "افزودن الگوی هفتگی",
    blocked: "مسدود",
    blocksEmpty: "چیزی مسدود نیست. روی تقویم بکشید و «مسدود کردن» را بزنید تا زمانی آزاد بماند.",
    comingUp: "پیش رو",
    comingUpEmpty: "هنوز رزروی نیست. سفارش‌های فروشگاه تبلیغات و رزروهای خودتان اینجا ردیف می‌شوند.",
    rateCard: "تعرفه",
    order: (n, state) => `#${digits("fa", n)} · ${state}`,
    blockedTime: "زمان مسدود",
    blockDescription: (span) => `${span}. چیزی در آن رزرو نمی‌شود؛ رزروهای قبلی می‌مانند.`,
    blockFromTo: (from, to) => `از ${from} تا ${to}، به وقت فضای کاری شما.`,
    close: "بستن",
    lifted: "مسدودی برداشته شد",
    liftedHint: "جایگاه‌هایش دوباره در فروش است.",
    lift: "برداشتن مسدودی",
    cardFirstToast: "اول یک تعرفه بسازید: هر جایگاه برای یک یا چند تعرفه است.",
    stats: {
      open30: "آزاد، 30 روز",
      openHint: "جاهایی که تبلیغ‌دهنده‌ها همین حالا می‌توانند رزرو کنند",
      booked30: "رزروشده، 30 روز",
      bookedOf: (percent, places) => `${digits("fa", `${percent}%`)} از ${count(places, "fa")} جا`,
      bookedHint: "نگه‌داشته، پرداخت‌شده یا رزروشده",
      slots30: "جایگاه‌ها، 30 روز",
      slotsFrom: (patterns) => `از ${count(patterns, "fa")} الگوی هفتگی و جایگاه‌های خودتان`,
      slotsHint: "زمان‌هایی که تبلیغ می‌تواند شروع شود",
      window: "بازهٔ رزرو",
      days: "روز",
      closes: (lead, max) => `${digits("fa", lead)} ساعت پیش از زمان بسته می‌شود · ${max === null ? "هر تعداد" : `تا ${digits("fa", max)}`} در هر سفارش`,
      windowHint: "تا چند روز جلوتر رزرو می‌شود",
    },
    openNext30: (n) => `${count(n, "fa")} جای آزاد در 30 روز آینده`,
    nothingOpen: "در 30 روز آینده جای آزادی نیست",
    title: "تقویم",
    description: "زمان‌هایی که تبلیغ می‌تواند اجرا شود. الگوهای هفتگی آن را تا مرز رزرو پر می‌کنند؛ جایگاه‌های خودتان را اضافه کنید، روزهایی را مسدود کنید، و هر رزرو را با وضعیتش ببینید.",
    rules: "قوانین رزرو",
    weeklyPattern: "الگوی هفتگی",
    cardFirst: "اول یک تعرفه بسازید.",
    cardFirstHint: "هر جایگاه برای یک یا چند تعرفه است: چه چیزی فروخته می‌شود، و با چه قیمتی.",
    openCards: "باز کردن تعرفه‌ها",
    previous: { month: "ماه قبل", week: "هفتهٔ قبل" },
    next: { month: "ماه بعد", week: "هفتهٔ بعد" },
    back: "قبلی",
    forward: "بعدی",
    today: "امروز",
    everyCard: "همهٔ تعرفه‌ها",
    view: "نما",
    month: "ماه",
    week: "هفته",
    dragHint: "برای افزودن جایگاه یا مسدود کردن زمان، روی تقویم بکشید",
    didntLoad: "تقویم بارگذاری نشد.",
    tryAgain: "دوباره امتحان کنید",
  },
};

function useNow() {
  const [now, setNow] = React.useState(() => new Date());
  React.useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

function RailSection({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="bg-background">
      <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-3">
        <h2 className="font-mono text-xs tracking-wide text-subtle uppercase">{title}</h2>
        {action}
      </div>
      <div className="px-3 pb-4">{children}</div>
    </section>
  );
}

/** The weekly patterns: their days as a strip of letters, their times, and how much of them is booked. */
function Patterns({ patterns, cards, canCreate, onOpen, onNew }: { patterns: PatternRow[]; cards: Map<string, CardRef>; canCreate: boolean; onOpen: (p: PatternRow) => void; onNew: () => void }) {
  const lang = useLang();
  const t = COPY[lang];
  return (
    <RailSection
      title={t.patterns}
      action={
        canCreate && (
          <Button size="sm" variant="ghost" onClick={onNew}>
            <Plus /> {t.newPattern}
          </Button>
        )
      }
    >
      {patterns.length === 0 ? (
        <div className="px-2 py-2 text-[13px] leading-relaxed text-muted-foreground">
          {t.patternsEmpty}
          {canCreate && (
            <Button size="sm" className="mt-3" onClick={onNew}>
              <Repeat /> {t.addPattern}
            </Button>
          )}
        </div>
      ) : (
        <ul className="grid gap-1">
          {patterns.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => onOpen(p)} className="focus-ring grid w-full grid-cols-[minmax(0,1fr)] gap-2 rounded-xl px-2.5 py-2.5 text-start transition-colors hover:bg-muted/60">
                <span className="flex items-center justify-between gap-2">
                  <span className="flex gap-[3px]" aria-label={weekdaysLabel(p.weekdays, lang)}>
                    {weekOrder(lang).map((weekday) => (
                      <span
                        key={weekday}
                        className={cn(
                          "grid size-[18px] place-items-center rounded-[5px] font-mono text-[9.5px] font-medium",
                          p.weekdays.includes(weekday) ? "bg-foreground text-background" : "bg-muted text-subtle",
                        )}
                      >
                        {weekdayName(weekday, lang, "letter")}
                      </span>
                    ))}
                  </span>
                  <span className="font-mono text-[10.5px] text-subtle">×{digits(lang, p.capacity)}</span>
                </span>
                <span className="flex flex-wrap gap-1">
                  {p.times.slice(0, 6).map((time) => (
                    <span key={time} className="rounded-md border border-border bg-card px-1.5 py-0.5 font-mono text-[11px]">
                      {clockLabel(time, lang)}
                    </span>
                  ))}
                  {p.times.length > 6 && <span className="px-1 text-[11px] text-subtle">+{digits(lang, p.times.length - 6)}</span>}
                </span>
                <span className="flex items-center justify-between gap-2 text-[12px] text-muted-foreground">
                  <span dir="auto" className="truncate">
                    {p.cards.map((id) => cards.get(id)?.name ?? "—").join(lang === "fa" ? "، " : ", ")}
                  </span>
                  <span className="shrink-0 tabular">{digits(lang, `${p.booked}/${p.slotsAhead * p.capacity}`)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </RailSection>
  );
}

function Blocks({ blocks, timeZone, onOpen }: { blocks: BlockRow[]; timeZone: string; onOpen: (b: BlockRow) => void }) {
  const lang = useLang();
  const t = COPY[lang];
  return (
    <RailSection title={t.blocked}>
      {blocks.length === 0 ? (
        <p className="px-2 py-2 text-[13px] leading-relaxed text-muted-foreground">{t.blocksEmpty}</p>
      ) : (
        <ul className="grid gap-1">
          {blocks.slice(0, 6).map((b) => (
            <li key={b.id}>
              <button type="button" onClick={() => onOpen(b)} className="focus-ring flex w-full items-start gap-3 rounded-xl px-2.5 py-2 text-start transition-colors hover:bg-muted/60">
                <span className="mt-1 h-7 w-[3px] shrink-0 rounded-full bg-rose/70" />
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-medium">{b.note ?? t.blocked}</span>
                  <span className="block truncate font-mono text-[11px] text-muted-foreground">{blockSpan(b, timeZone, lang)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </RailSection>
  );
}

/** "Oct 12 – 14", "Oct 12, 14:00–18:00" ("20 تا 22 مهر"). */
function blockSpan(block: BlockRow, timeZone: string, lang: Lang) {
  const a = dayOf(block.startsAt, timeZone);
  const end = new Date(new Date(block.endsAt).getTime() - 1);
  const b = dayOf(end, timeZone);
  const wholeDays = minutesOf(block.startsAt, timeZone) === 0 && minutesOf(block.endsAt, timeZone) === 0;
  if (wholeDays) return a.day === b.day && a.month === b.month ? formatDay(a, { month: "short", day: "numeric" }, lang) : rangeLabel(a, b, lang);
  return `${dateTime(block.startsAt, timeZone, lang)} ${lang === "fa" ? "تا" : "–"} ${dateTime(block.endsAt, timeZone, lang)}`;
}

function ComingUp({ schedule, cards, timeZone, onOpen }: { schedule: Schedule; cards: Map<string, CardRef>; timeZone: string; onOpen: (slotId: string, startsAt: string) => void }) {
  const lang = useLang();
  const t = COPY[lang];
  return (
    <RailSection title={t.comingUp}>
      {schedule.upcoming.length === 0 ? (
        <p className="px-2 py-2 text-[13px] leading-relaxed text-muted-foreground">{t.comingUpEmpty}</p>
      ) : (
        <ul className="grid gap-1">
          {schedule.upcoming.map((b) => {
            const day = dayOf(b.startsAt, timeZone);
            return (
              <li key={b.id}>
                <button type="button" onClick={() => onOpen(b.slotId, b.startsAt)} className="focus-ring flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-start transition-colors hover:bg-muted/60">
                  <CalendarChip weekday={formatDay(day, { weekday: "short" }, lang)} day={digits(lang, monthDay(day, lang))} tone={stateTones[b.state]} className="w-10" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium">{cards.get(b.rateCardId)?.name ?? t.rateCard}</span>
                    <span className="block truncate text-[12px] text-muted-foreground">
                      <span className="font-mono">{clockLabel(minutesOf(b.startsAt, timeZone), lang)}</span> ·{" "}
                      {b.orderNumber ? t.order(b.orderNumber, stateLabel(b.state, lang)) : (b.note ?? stateLabel(b.state, lang))}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </RailSection>
  );
}

/** A block, and the way to lift it. */
function BlockDialog({ block, open, onOpenChange, timeZone, canManage }: { block: BlockRow | null; open: boolean; onOpenChange: (open: boolean) => void; timeZone: string; canManage: boolean }) {
  const lang = useLang();
  const t = COPY[lang];
  const lift = useAdShopMutation<string, void>((id) => api<void>(`/ad-shop/blocks/${id}`, { method: "DELETE" }));
  if (!block) return null;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={block.note ?? t.blockedTime} description={t.blockDescription(blockSpan(block, timeZone, lang))}>
        <div className="flex items-start gap-3 rounded-xl border border-rose/20 bg-rose-soft px-4 py-3 text-[13px] text-rose-text">
          <Ban className="mt-0.5 size-4 shrink-0" />
          <span>{t.blockFromTo(dateTime(block.startsAt, timeZone, lang), dateTime(block.endsAt, timeZone, lang))}</span>
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">{t.close}</Button>
          </DialogClose>
          {canManage && (
            <Button
              variant="secondary"
              loading={lift.isPending}
              onClick={() =>
                lift.mutate(block.id, {
                  onSuccess: () => {
                    toast.success(t.lifted, { description: t.liftedHint });
                    onOpenChange(false);
                  },
                  onError: (e) => toast.error(errorMessage(e)),
                })
              }
            >
              <X /> {t.lift}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CalendarPage() {
  const lang = useLang();
  const t = COPY[lang];
  const { data: me } = useMe();
  const params = useSearchParams();
  const timeZone = me?.workspace.timeZone ?? "UTC";
  const canManage = !!me?.user.can.everything;
  const now = useNow();
  const today = dayOf(now, timeZone);
  const [view, setView] = React.useState<View>("month");
  const [anchor, setAnchor] = React.useState<Day | null>(null);
  const [card, setCard] = React.useState(params.get("card") ?? "all");
  const current = anchor ?? today;

  // The month in the page's calendar (a Persian month in Persian), and the week from its first day.
  const month = monthOf(current, lang);
  const weekStart = startOfWeek(current, lang);
  const grid = monthGrid(month, lang);
  const from = view === "month" ? dayStart(grid[0], timeZone) : dayStart(weekStart, timeZone);
  const to = view === "month" ? dayStart(addDays(grid[41], 1), timeZone) : dayStart(addDays(weekStart, 7), timeZone);
  const { data: range, isLoading, isPlaceholderData, isError, refetch } = useCalendarRange(from, to);
  const { data: schedule } = useSchedule();

  const cards = React.useMemo(() => schedule?.cards ?? [], [schedule]);
  const cardsById = React.useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const filter = card !== "all" && cardsById.has(card) ? card : null;
  const slots = (range?.slots ?? []).filter((s) => !filter || s.cards.includes(filter));
  const leadEnd = range ? new Date(range.leadEnd) : now;
  const horizonEnd = new Date(range?.horizonEnd ?? schedule?.horizonEnd ?? now);
  const canCreate = canManage && cards.length > 0;

  const [patternOpen, setPatternOpen] = React.useState(false);
  const [patternEditing, setPatternEditing] = React.useState<PatternRow | null>(null);
  const [patternPreset, setPatternPreset] = React.useState<PatternPreset | null>(null);
  const [slotOpen, setSlotOpen] = React.useState(false);
  const [slotId, setSlotId] = React.useState<string | null>(null);
  const [selection, setSelection] = React.useState<Selection | null>(null);
  const [selectionOpen, setSelectionOpen] = React.useState(false);
  const [block, setBlock] = React.useState<BlockRow | null>(null);
  const [blockOpen, setBlockOpen] = React.useState(false);
  const [rulesOpen, setRulesOpen] = React.useState(false);

  // The open slot follows the latest data (bookings come and go while it's open), falling back to the row it was
  // opened from while the calendar pages to it.
  const [slotSnapshot, setSlotSnapshot] = React.useState<SlotRow | null>(null);
  const openSlot = (range?.slots ?? []).find((s) => s.id === slotId) ?? (slotSnapshot?.id === slotId ? slotSnapshot : null);
  const showSlot = (slot: SlotRow) => {
    setSlotSnapshot(slot);
    setSlotId(slot.id);
    setSlotOpen(true);
  };

  const newPattern = (preset?: PatternPreset) => {
    setPatternEditing(null);
    setPatternPreset(preset ?? (filter ? { weekdays: [1, 2, 3, 4, 5, 6, 7], times: [600, 840, 1260], capacity: 1, cards: [filter] } : null));
    setPatternOpen(true);
  };
  const select = (s: Selection) => {
    if (!canCreate) {
      if (canManage) toast.info(t.cardFirstToast);
      return;
    }
    setSelection(s);
    setSelectionOpen(true);
  };
  const shift = (step: number) => setAnchor(view === "month" ? addMonths(current, step, lang) : addDays(current, step * 7));
  const isCurrent = view === "month" ? sameMonth(month, monthOf(today, lang)) : dayKey(weekStart) === dayKey(startOfWeek(today, lang));
  const title = view === "month" ? monthTitle(month, lang) : rangeLabel(weekStart, addDays(weekStart, 6), lang);
  const next30 = schedule?.next30;
  const byState = Object.fromEntries((next30?.byState ?? []).map((s) => [s.state, s.count])) as Partial<Record<BookingState, number>>;

  const stats = [
    { label: t.stats.open30, value: count(next30?.open ?? 0, lang), hint: t.stats.openHint, tone: "green" as const },
    {
      label: t.stats.booked30,
      value: count(next30?.booked ?? 0, lang),
      hint: next30?.capacity ? t.stats.bookedOf(Math.round((next30.booked / next30.capacity) * 100), next30.capacity) : t.stats.bookedHint,
      tone: "blue" as const,
    },
    { label: t.stats.slots30, value: count(next30?.slots ?? 0, lang), hint: schedule ? t.stats.slotsFrom(schedule.patterns.length) : t.stats.slotsHint, tone: "neutral" as const },
    {
      label: t.stats.window,
      value: schedule ? count(schedule.settings.horizonDays, lang) : "–",
      unit: t.stats.days,
      hint: schedule ? t.stats.closes(schedule.settings.leadHours, schedule.settings.maxSlotsPerOrder) : t.stats.windowHint,
      tone: "violet" as const,
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow={next30 ? <Badge tone="outline">{next30.open > 0 ? t.openNext30(next30.open) : t.nothingOpen}</Badge> : undefined}
        title={t.title}
        description={t.description}
        actions={
          <>
            {canManage && (
              <Button variant="secondary" onClick={() => setRulesOpen(true)} disabled={!schedule}>
                <Settings2 /> {t.rules}
              </Button>
            )}
            {canCreate && (
              <Button onClick={() => newPattern()}>
                <Repeat /> {t.weeklyPattern}
              </Button>
            )}
          </>
        }
      />

      <PageSection className="pb-0">
        <div className="relative grid grid-cols-2 border border-border xl:grid-cols-4">
          <Corners />
          {stats.map((stat, i) => (
            <Reveal key={stat.label} delay={i * 0.05} className={cn("border-border px-5 py-6 sm:px-8", statCell[i])}>
              <Stat
                label={stat.label}
                tone={stat.tone}
                hint={stat.hint}
                value={
                  <>
                    {stat.value}
                    {stat.unit && <span className="ms-1.5 inline-block font-sans text-sm font-normal tracking-normal text-muted-foreground">{stat.unit}</span>}
                  </>
                }
              />
            </Reveal>
          ))}
        </div>
      </PageSection>

      {schedule && cards.length === 0 && (
        <PageSection className="pb-0">
          <div className="flex flex-col gap-3 rounded-xl border border-blue/25 bg-blue-soft px-5 py-4 text-blue-text sm:flex-row sm:items-center">
            <Tags className="size-5 shrink-0" />
            <div className="flex-1 text-[13.5px]">
              <div className="font-medium">{t.cardFirst}</div>
              <div className="mt-0.5 opacity-90">{t.cardFirstHint}</div>
            </div>
            <Button asChild size="sm" variant="secondary">
              <Link href="/ad-shop/rate-cards">{t.openCards}</Link>
            </Button>
          </div>
        </PageSection>
      )}

      <PageSection>
        <div className="relative">
          <Corners />
          <div className="grid grid-cols-1 gap-px border border-border bg-border 2xl:grid-cols-[minmax(0,1fr)_330px]">
            <div className="min-w-0 bg-background">
              {/* Toolbar */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-border px-4 py-4 sm:px-5">
                <div className="flex items-center gap-1">
                  <Tooltip content={t.previous[view]}>
                    <Button size="icon-sm" variant="ghost" aria-label={t.back} onClick={() => shift(-1)}>
                      <ChevronLeft />
                    </Button>
                  </Tooltip>
                  <Tooltip content={t.next[view]}>
                    <Button size="icon-sm" variant="ghost" aria-label={t.forward} onClick={() => shift(1)}>
                      <ChevronRight />
                    </Button>
                  </Tooltip>
                </div>
                <h2 className="min-w-0 font-display text-[26px] leading-none font-medium sm:text-[28px]">{title}</h2>
                {!isCurrent && (
                  <Button size="sm" variant="secondary" onClick={() => setAnchor(null)}>
                    {t.today}
                  </Button>
                )}
                <div className="ms-auto flex flex-wrap items-center gap-2">
                  {cards.length > 1 && (
                    <div className="w-[200px]">
                      <Select
                        value={filter ?? "all"}
                        onValueChange={setCard}
                        options={[{ value: "all", label: t.everyCard }, ...cards.map((c) => ({ value: c.id, label: c.name }))]}
                        className="h-9"
                      />
                    </div>
                  )}
                  <Segmented<View>
                    label={t.view}
                    value={view}
                    onChange={setView}
                    options={[
                      { value: "month", label: t.month, icon: <CalendarDays /> },
                      { value: "week", label: t.week, icon: <CalendarRange /> },
                    ]}
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-border px-4 py-2.5 sm:px-5">
                <StateLegend counts={byState} />
                {canCreate && <span className="hidden text-[12px] text-subtle md:inline">{t.dragHint}</span>}
              </div>

              {isError && !range ? (
                <div className="grid place-items-center gap-3 px-6 py-20 text-center">
                  <AlertTriangle className="size-6 text-rose-text" />
                  <p className="text-[14px]">{t.didntLoad}</p>
                  <Button size="sm" variant="secondary" onClick={() => refetch()}>
                    {t.tryAgain}
                  </Button>
                </div>
              ) : isLoading || !range ? (
                <div className="grid grid-cols-7 gap-px bg-border">
                  {Array.from({ length: 35 }, (_, i) => (
                    <div key={i} className="min-h-[110px] bg-background p-2">
                      <Skeleton className="h-4 w-6" />
                      {i % 3 === 0 && <Skeleton className="mt-3 h-4 w-full" />}
                    </div>
                  ))}
                </div>
              ) : (
                <div className={cn("transition-opacity duration-200", isPlaceholderData && "opacity-60")}>
                  {view === "month" ? (
                    <MonthGrid
                      view={month}
                      timeZone={timeZone}
                      slots={slots}
                      blocks={range.blocks}
                      now={now}
                      leadEnd={leadEnd}
                      horizonEnd={horizonEnd}
                      cards={cardsById}
                      canManage={canManage}
                      onSlot={showSlot}
                      onBlock={(b) => {
                        setBlock(b);
                        setBlockOpen(true);
                      }}
                      onSelect={select}
                      onOpenDay={(day) => {
                        setAnchor(day);
                        setView("week");
                      }}
                    />
                  ) : (
                    <WeekGrid
                      start={weekStart}
                      timeZone={timeZone}
                      slots={slots}
                      blocks={range.blocks}
                      now={now}
                      leadEnd={leadEnd}
                      horizonEnd={horizonEnd}
                      cards={cardsById}
                      canManage={canManage}
                      onSlot={showSlot}
                      onBlock={(b) => {
                        setBlock(b);
                        setBlockOpen(true);
                      }}
                      onSelect={select}
                    />
                  )}
                </div>
              )}
            </div>

            <aside className="grid grid-cols-1 content-start gap-px bg-border md:grid-cols-3 2xl:grid-cols-1">
              {schedule ? (
                <>
                  <Patterns
                    patterns={schedule.patterns}
                    cards={cardsById}
                    canCreate={canCreate}
                    onNew={() => newPattern()}
                    onOpen={(p) => {
                      setPatternEditing(p);
                      setPatternPreset(null);
                      setPatternOpen(true);
                    }}
                  />
                  <ComingUp
                    schedule={schedule}
                    cards={cardsById}
                    timeZone={timeZone}
                    onOpen={(id, startsAt) => {
                      setAnchor(dayOf(startsAt, timeZone));
                      setSlotId(id);
                      setSlotOpen(true);
                    }}
                  />
                  <Blocks
                    blocks={schedule.blocks}
                    timeZone={timeZone}
                    onOpen={(b) => {
                      setBlock(b);
                      setBlockOpen(true);
                    }}
                  />
                </>
              ) : (
                Array.from({ length: 3 }, (_, i) => (
                  <div key={i} className="bg-background p-5">
                    <Skeleton className="h-3 w-24" />
                    <Skeleton className="mt-4 h-14 w-full" />
                  </div>
                ))
              )}
            </aside>
          </div>
        </div>
      </PageSection>

      <PatternDialog open={patternOpen} onOpenChange={setPatternOpen} editing={patternEditing} preset={patternPreset} cards={cards} timeZone={timeZone} />
      <SelectionDialog selection={selection} open={selectionOpen} onOpenChange={setSelectionOpen} cards={cards} timeZone={timeZone} filterCard={filter} now={now} />
      <SlotDialog
        slot={openSlot}
        open={slotOpen && !!openSlot}
        onOpenChange={setSlotOpen}
        cards={cards}
        patterns={schedule?.patterns ?? []}
        timeZone={timeZone}
        now={now}
        leadEnd={leadEnd}
        horizonEnd={horizonEnd}
        canManage={canManage}
        onEditPattern={(p) => {
          setSlotOpen(false);
          setPatternEditing(p);
          setPatternPreset(null);
          setPatternOpen(true);
        }}
      />
      <BlockDialog block={block} open={blockOpen} onOpenChange={setBlockOpen} timeZone={timeZone} canManage={canManage} />
      {schedule && <ShopRulesDialog open={rulesOpen} onOpenChange={setRulesOpen} settings={schedule.settings} />}
    </>
  );
}

export function CalendarView() {
  return (
    <React.Suspense>
      <CalendarPage />
    </React.Suspense>
  );
}
