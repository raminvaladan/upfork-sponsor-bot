"use client";

import { AlertTriangle, ArrowDownUp, CalendarDays, Check, GripVertical, Plus, Settings2, Tags } from "lucide-react";
import { Reorder, useDragControls } from "motion/react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";
import { useLang } from "@/components/i18n/lang-provider";
import { PageHeader, PageSection } from "@/components/shell/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, Stat } from "@/components/ui/data";
import { Corners } from "@/components/ui/marks";
import { Reveal } from "@/components/ui/reveal";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/toggle";
import { Tooltip } from "@/components/ui/tooltip";
import { api, errorMessage } from "@/lib/api";
import {
  byBlock,
  cardAsks,
  cardTerms,
  coinName,
  inCoin,
  kindLabel,
  kindLine,
  useAdShopMutation,
  useRateCards,
  useSchedule,
  type AdKind,
  type PayCoin,
  type RateCard,
  type ShopSettings,
} from "@/lib/ad-shop";
import { useBotScope } from "@/lib/bot-scope";
import { useBots } from "@/lib/bots";
import { count, plural } from "@/lib/format";
import { digits, ltr, type Copy } from "@/lib/i18n";
import { useMe } from "@/lib/session";
import { cn } from "@/lib/utils";
import { KindTile } from "./parts";
import { RateCardDialog } from "./rate-card-dialog";
import { ShopRulesDialog } from "./shop-rules-dialog";

/** Hairlines between four stat cells laid out 2×2 on narrow screens and 4 across on wide ones. */
const statCell = ["border-e border-b xl:border-b-0", "border-b xl:border-e xl:border-b-0", "border-e", ""];

type Strong = (text: string) => React.ReactNode;

const COPY: Copy<{
  rules: (s: ShopSettings, b: Strong) => React.ReactNode;
  changeRules: string;
  open: (name: string) => string;
  inShop: string;
  switchedOff: string;
  isInShop: (name: string) => string;
  backInShop: (name: string) => string;
  outOfShop: (name: string) => string;
  noTimes: string;
  allTaken: string;
  freeAhead: (n: string) => React.ReactNode;
  booked: (n: string) => React.ReactNode;
  drag: (name: string) => string;
  off: string;
  perJoins: (n: string) => string;
  dragHint: string;
  done: string;
  starts: Record<AdKind, string>;
  stats: {
    inShop: string;
    switchedOff: (n: number) => string;
    onSale: string;
    prices: string;
    upTo: (price: string) => string;
    cheapest: string;
    open30: string;
    openHint: string;
    booked30: string;
    bookedOf: (percent: number, places: number) => string;
    bookedHint: string;
  };
  cardsInShop: (n: number, bot: string | null) => string;
  title: string;
  description: string;
  calendar: string;
  newCard: string;
  didntLoad: string;
  noAnswer: string;
  tryAgain: string;
  nothingIn: (bot: string) => string;
  empty: string;
  connectFirst: string;
  startWith: string;
  arrange: string;
  another: string;
}> = {
  en: {
    rules: (s, b) => (
      <>
        People can book up to {b(plural(s.horizonDays, "day", undefined, "en"))} ahead, at least {b(plural(s.leadHours, "hour", undefined, "en"))} before a
        slot, and {b(s.maxSlotsPerOrder === null ? "any number of free slots" : plural(s.maxSlotsPerOrder, "slot", undefined, "en"))} in one order. You
        have {b(plural(s.reviewHours, "hour", undefined, "en"))} to review each.
      </>
    ),
    changeRules: "Change the rules",
    open: (name) => `Open ${name}`,
    inShop: "In the shop",
    switchedOff: "Switched off",
    isInShop: (name) => `${name} is in the shop`,
    backInShop: (name) => `${name} is back in the shop`,
    outOfShop: (name) => `${name} is out of the shop`,
    noTimes: "No times yet: give it slots in the calendar.",
    allTaken: "Every slot ahead is taken.",
    freeAhead: (n) => (
      <>
        <span className="font-medium text-foreground tabular">{n}</span> free places ahead
      </>
    ),
    booked: (n) => (
      <>
        <span className="font-medium text-foreground tabular">{n}</span> booked
      </>
    ),
    drag: (name) => `Drag ${name} to reorder`,
    off: "Off",
    perJoins: (n) => `per ${n} joins`,
    dragHint: "Drag to set the order the bot lists them in.",
    done: "Done",
    starts: {
      channelPost: "Sell posts in your channel",
      gateSponsorship: "Sell a place in your gate",
      broadcast: "Sell a message to your users",
    },
    stats: {
      inShop: "In the shop",
      switchedOff: (n) => `${n} switched off`,
      onSale: "Rate cards on sale",
      prices: "Prices",
      upTo: (price) => `up to ${price}`,
      cheapest: "The cheapest card",
      open30: "Open, 30 days",
      openHint: "Places advertisers can book",
      booked30: "Booked, 30 days",
      bookedOf: (percent, places) => `${percent}% of ${plural(places, "place", undefined, "en")}`,
      bookedHint: "Places held or paid",
    },
    cardsInShop: (n, bot) => `${plural(n, "card", undefined, "en")} in the shop${bot ? ` of @${bot}` : ""}`,
    title: "Rate cards",
    description: "What advertisers can buy in your bot’s ad shop, at what price, and what they hand over. The calendar says when each one can run.",
    calendar: "Calendar",
    newCard: "New rate card",
    didntLoad: "The rate cards didn’t load",
    noAnswer: "The server didn’t answer. It may be restarting.",
    tryAgain: "Try again",
    nothingIn: (bot) => `Nothing on sale in @${bot}`,
    empty: "Your ad shop is empty",
    connectFirst: "Connect a bot first: the ad shop lives inside it.",
    startWith: "Start with what you already sell by hand. A card says what it is, what it costs and what the advertiser sends; the calendar says when.",
    arrange: "Change the order",
    another: "Another rate card",
  },
  fa: {
    rules: (s, b) => (
      <>
        رزرو تا {b(`${count(s.horizonDays, "fa")} روز`)} جلوتر ممکن است، دست‌کم {b(`${count(s.leadHours, "fa")} ساعت`)} پیش از هر جایگاه، و{" "}
        {b(s.maxSlotsPerOrder === null ? "هر تعداد جایگاه آزاد" : `${count(s.maxSlotsPerOrder, "fa")} جایگاه`)} در هر سفارش. برای بررسی هر سفارش{" "}
        {b(`${count(s.reviewHours, "fa")} ساعت`)} وقت دارید.
      </>
    ),
    changeRules: "تغییر قوانین",
    open: (name) => `باز کردن ${name}`,
    inShop: "در فروشگاه",
    switchedOff: "خاموش",
    isInShop: (name) => `${name} در فروشگاه است`,
    backInShop: (name) => `${name} به فروشگاه برگشت`,
    outOfShop: (name) => `${name} از فروشگاه بیرون رفت`,
    noTimes: "هنوز زمانی ندارد: در تقویم برایش جایگاه بگذارید.",
    allTaken: "همهٔ جایگاه‌های پیش رو گرفته شده‌اند.",
    freeAhead: (n) => (
      <>
        <span className="font-medium text-foreground tabular">{n}</span> جای آزاد پیش رو
      </>
    ),
    booked: (n) => (
      <>
        <span className="font-medium text-foreground tabular">{n}</span> رزروشده
      </>
    ),
    drag: (name) => `${name} را برای جابه‌جایی بکشید`,
    off: "خاموش",
    perJoins: (n) => `هر ${n} عضو`,
    dragHint: "بکشید تا ترتیبی را که ربات فهرستشان می‌کند تعیین کنید.",
    done: "تمام",
    starts: {
      channelPost: "فروش پست در کانال شما",
      gateSponsorship: "فروش جایی در قفل عضویت",
      broadcast: "فروش پیام به کاربران شما",
    },
    stats: {
      inShop: "در فروشگاه",
      switchedOff: (n) => `${count(n, "fa")} خاموش`,
      onSale: "تعرفه‌های در حال فروش",
      prices: "قیمت‌ها",
      upTo: (price) => `تا ${price}`,
      cheapest: "ارزان‌ترین تعرفه",
      open30: "آزاد، 30 روز",
      openHint: "جاهایی که تبلیغ‌دهنده‌ها می‌توانند رزرو کنند",
      booked30: "رزروشده، 30 روز",
      bookedOf: (percent, places) => `${digits("fa", `${percent}%`)} از ${count(places, "fa")} جا`,
      bookedHint: "جاهای نگه‌داشته یا پرداخت‌شده",
    },
    cardsInShop: (n, bot) => `${count(n, "fa")} تعرفه در فروشگاه${bot ? ` ${ltr(`@${bot}`)}` : ""}`,
    title: "تعرفه‌ها",
    description: "آنچه تبلیغ‌دهنده‌ها در فروشگاه تبلیغات ربات شما می‌خرند، با چه قیمتی، و چه چیزی تحویل می‌دهند. تقویم می‌گوید هر کدام کی اجرا می‌شود.",
    calendar: "تقویم",
    newCard: "تعرفهٔ جدید",
    didntLoad: "تعرفه‌ها بارگذاری نشدند",
    noAnswer: "سرور پاسخ نداد. شاید در حال راه‌اندازی دوباره باشد.",
    tryAgain: "دوباره امتحان کنید",
    nothingIn: (bot) => `در ${ltr(`@${bot}`)} چیزی برای فروش نیست`,
    empty: "فروشگاه تبلیغات شما خالی است",
    connectFirst: "اول یک ربات وصل کنید: فروشگاه تبلیغات درون آن است.",
    startWith: "با چیزی شروع کنید که همین حالا دستی می‌فروشید. تعرفه می‌گوید چه چیزی است، چقدر می‌ارزد و تبلیغ‌دهنده چه می‌فرستد؛ تقویم می‌گوید کی.",
    arrange: "تغییر ترتیب",
    another: "تعرفهٔ دیگر",
  },
};

const strong: Strong = (text) => <span className="font-medium text-foreground">{text}</span>;

/** The shop's rules in one sentence, with the way to change them. */
export function RulesLine({ settings, onEdit, canManage }: { settings: ShopSettings; onEdit: () => void; canManage: boolean }) {
  const lang = useLang();
  const t = COPY[lang];
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-muted/40 px-5 py-3.5 sm:flex-row sm:items-center">
      <Settings2 className="hidden size-4 shrink-0 text-muted-foreground sm:block" />
      <p className="flex-1 text-[13.5px] leading-relaxed text-muted-foreground">{t.rules(settings, strong)}</p>
      {canManage && (
        <Button size="sm" variant="secondary" onClick={onEdit}>
          {t.changeRules}
        </Button>
      )}
    </div>
  );
}

/** One rate card as a pricing card: what it sells, its price, what it asks for, and how much of it is left to sell. */
function PriceCard({ card, canManage, onOpen }: { card: RateCard; canManage: boolean; onOpen: () => void }) {
  const lang = useLang();
  const t = COPY[lang];
  const toggle = useAdShopMutation<boolean, RateCard>((active) => api<RateCard>(`/ad-shop/cards/${card.id}/active`, { method: "PUT", body: { active } }));
  const terms = cardTerms(card, lang);
  const asks = cardAsks(card, lang);
  const [whole, cents] = card.price.toFixed(2).split(".");
  return (
    <article
      className={cn(
        "group relative flex h-full flex-col bg-background transition-colors",
        !card.active && "bg-muted/30",
      )}
    >
      <button type="button" onClick={onOpen} className="focus-ring absolute inset-0 z-0 rounded-none" aria-label={t.open(card.name)} />
      <div className="pointer-events-none relative flex flex-1 flex-col px-6 pt-6 pb-5 sm:px-7">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <KindTile kind={card.kind} />
            <span className="font-mono text-[11px] tracking-wide text-subtle uppercase">{kindLabel(card.kind, lang)}</span>
          </div>
          <span className="pointer-events-auto relative z-10" onClick={(e) => e.stopPropagation()}>
            <Tooltip content={card.active ? t.inShop : t.switchedOff}>
              <span>
                <Switch
                  checked={card.active}
                  disabled={!canManage || toggle.isPending}
                  aria-label={t.isInShop(card.name)}
                  onCheckedChange={(active) =>
                    toggle.mutate(active, {
                      onSuccess: () => toast.success(active ? t.backInShop(card.name) : t.outOfShop(card.name)),
                      onError: (e) => toast.error(errorMessage(e)),
                    })
                  }
                />
              </span>
            </Tooltip>
          </span>
        </div>

        <h3 className={cn("mt-6 font-display text-[25px] leading-[1.08] font-medium text-balance", !card.active && "text-muted-foreground")}>{card.name}</h3>
        <div className="mt-4 flex items-baseline gap-2">
          <span className="font-display tabular text-[46px] leading-none font-medium">
            {count(Number(whole), lang)}
            {cents !== "00" && <span className="text-[24px] text-muted-foreground">{lang === "fa" ? `.${digits(lang, cents)}` : `.${cents}`}</span>}
          </span>
          <span className="font-mono text-[12px] text-muted-foreground">
            {coinName(card.coin)}
            {byBlock(card) && card.joins && <span className="font-sans"> · {t.perJoins(count(card.joins, lang))}</span>}
          </span>
        </div>
        {card.description && (
          <p className="mt-3 line-clamp-3 text-[13.5px] leading-relaxed text-muted-foreground">
            <bdi>{card.description}</bdi>
          </p>
        )}

        <ul className="mt-5 grid gap-2 border-t border-dashed border-border pt-5 text-[13.5px]">
          {terms.map((term) => (
            <li key={term} className="flex items-start gap-2.5">
              <span className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full bg-green-soft text-green-text">
                <Check className="size-2.5" strokeWidth={3} />
              </span>
              {term}
            </li>
          ))}
        </ul>

        {asks.length > 0 && (
          <div className="mt-5 flex flex-wrap gap-1.5">
            {asks.slice(0, 5).map((a) => (
              <span
                key={a.label}
                className={cn(
                  "inline-flex h-6 max-w-full items-center truncate rounded-full border px-2 text-[11.5px]",
                  a.need === "required" ? "border-border-strong text-foreground" : "border-dashed border-border-strong text-muted-foreground",
                )}
              >
                <bdi>{a.label.length > 34 ? `${a.label.slice(0, 33)}…` : a.label}</bdi>
              </span>
            ))}
            {asks.length > 5 && <span className="h-6 px-1 text-[11.5px] leading-6 text-subtle">+{digits(lang, asks.length - 5)}</span>}
          </div>
        )}

        <div className="mt-auto pt-6">
          {card.problem ? (
            <p className="flex items-start gap-2 rounded-lg bg-rose-soft px-3 py-2 text-[12.5px] leading-snug text-rose-text">
              <AlertTriangle className="mt-px size-3.5 shrink-0" /> <bdi>{card.problem}</bdi>
            </p>
          ) : card.active && card.freeAhead === 0 ? (
            <p className="flex items-start gap-2 rounded-lg bg-amber-soft px-3 py-2 text-[12.5px] leading-snug text-amber-text">
              <CalendarDays className="mt-px size-3.5 shrink-0" />
              {card.slotsAhead === 0 ? t.noTimes : t.allTaken}
            </p>
          ) : null}
          <div className="mt-3 flex items-center justify-between gap-3 border-t border-border pt-4 text-[12.5px] text-muted-foreground">
            <span>{t.freeAhead(count(card.freeAhead, lang))}</span>
            <span>{t.booked(count(card.booked, lang))}</span>
          </div>
        </div>
      </div>
    </article>
  );
}

/** A compact row for arranging the order cards are listed in. */
function ArrangeRow({ card, onDrop }: { card: RateCard; onDrop: () => void }) {
  const lang = useLang();
  const t = COPY[lang];
  const controls = useDragControls();
  return (
    <Reorder.Item
      value={card}
      dragListener={false}
      dragControls={controls}
      onDragEnd={onDrop}
      className="relative flex items-center gap-3 border-b border-border bg-background px-4 py-3 last:border-b-0 sm:px-5"
      whileDrag={{ scale: 1.01, boxShadow: "var(--shadow-lift)", zIndex: 10 }}
    >
      <button
        type="button"
        aria-label={t.drag(card.name)}
        onPointerDown={(e) => controls.start(e)}
        className="focus-ring grid h-9 w-6 shrink-0 cursor-grab touch-none place-items-center rounded text-subtle hover:text-foreground active:cursor-grabbing"
      >
        <GripVertical className="size-4" />
      </button>
      <KindTile kind={card.kind} />
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-[14.5px] font-medium", !card.active && "text-muted-foreground")}>{card.name}</span>
        <span className="block text-[12.5px] text-muted-foreground">{kindLabel(card.kind, lang)}</span>
      </span>
      {!card.active && <Badge tone="neutral">{t.off}</Badge>}
      <span className="font-display tabular text-[19px]">{inCoin(card.price, card.coin, lang)}</span>
    </Reorder.Item>
  );
}

function Arrange({ cards, onDone }: { cards: RateCard[]; onDone: () => void }) {
  const lang = useLang();
  const t = COPY[lang];
  const [order, setOrder] = React.useState(cards);
  const save = useAdShopMutation<string[], void>((ids) => api<void>("/ad-shop/card-order", { method: "PUT", body: { ids } }));
  const persist = () => {
    const ids = order.map((c) => c.id);
    if (ids.join() === cards.map((c) => c.id).join()) return;
    save.mutate(ids, { onError: (e) => toast.error(errorMessage(e)) });
  };
  return (
    <div className="relative border border-border">
      <Corners />
      <div className="flex items-center justify-between gap-3 border-b border-border bg-muted/30 px-5 py-3">
        <span className="text-[13px] text-muted-foreground">{t.dragHint}</span>
        <Button size="sm" onClick={onDone}>
          <Check /> {t.done}
        </Button>
      </div>
      <Reorder.Group axis="y" values={order} onReorder={setOrder}>
        {order.map((card) => (
          <ArrangeRow key={card.id} card={card} onDrop={persist} />
        ))}
      </Reorder.Group>
    </div>
  );
}

/**
 * Hatched cells that finish the grid's last row (two columns from md, three from 2xl), so an uneven number of cards
 * never leaves a grey hole between the hairlines.
 */
function Fillers({ count: n }: { count: number }) {
  const md = (2 - (n % 2)) % 2;
  const xl = (3 - (n % 3)) % 3;
  return (
    <>
      {[0, 1].map((i) =>
        i < md || i < xl ? (
          // Not through cn(): tailwind-merge would take bg-hatch for a colour and drop bg-background.
          <div key={i} aria-hidden className={`order-last hidden bg-background ${i < md ? "md:block" : ""} ${i < xl ? "2xl:block" : "2xl:hidden"}`}>
            <div className="h-full bg-hatch" />
          </div>
        ) : null,
      )}
    </>
  );
}

const startKinds: AdKind[] = ["channelPost", "gateSponsorship", "broadcast"];

export function RateCardsView() {
  const lang = useLang();
  const t = COPY[lang];
  const { data: me } = useMe();
  const { botId } = useBotScope();
  const { data: botList } = useBots();
  const { data, isLoading, isError, refetch } = useRateCards();
  const { data: schedule } = useSchedule();
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<RateCard | null>(null);
  const [startKind, setStartKind] = React.useState<AdKind | undefined>();
  const [rules, setRules] = React.useState(false);
  const [arranging, setArranging] = React.useState(false);
  const canManage = !!me?.user.can.everything;
  const bots = botList?.bots ?? [];
  const scoped = bots.find((b) => b.id === botId);
  const all = data?.cards ?? [];
  const cards = botId ? all.filter((c) => c.bots.includes(botId)) : all;
  const live = cards.filter((c) => c.active);
  // The prices in the coin most cards use (a shop can price some in USDT and some in TRX).
  const coin: PayCoin = live.filter((c) => c.coin === "trx").length > live.length / 2 ? "trx" : "usdt";
  const prices = live.filter((c) => c.coin === coin).map((c) => c.price);

  const startNew = (kind?: AdKind) => {
    setEditing(null);
    setStartKind(kind);
    setOpen(true);
  };

  const stats = [
    { label: t.stats.inShop, value: count(live.length, lang), hint: cards.length > live.length ? t.stats.switchedOff(cards.length - live.length) : t.stats.onSale, tone: "green" as const },
    {
      label: t.stats.prices,
      value: prices.length ? count(Math.min(...prices), lang) : "–",
      unit: prices.length ? coinName(coin) : undefined,
      hint: prices.length > 1 ? t.stats.upTo(inCoin(Math.max(...prices), coin, lang)) : t.stats.cheapest,
      tone: "violet" as const,
    },
    { label: t.stats.open30, value: count(schedule?.next30.open ?? 0, lang), hint: t.stats.openHint, tone: "blue" as const },
    {
      label: t.stats.booked30,
      value: count(schedule?.next30.booked ?? 0, lang),
      hint: schedule?.next30.capacity ? t.stats.bookedOf(Math.round((schedule.next30.booked / schedule.next30.capacity) * 100), schedule.next30.capacity) : t.stats.bookedHint,
      tone: "neutral" as const,
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow={data ? <Badge tone="outline">{t.cardsInShop(live.length, scoped?.username ?? null)}</Badge> : undefined}
        title={t.title}
        description={t.description}
        actions={
          <>
            <Button asChild variant="secondary">
              <Link href="/ad-shop/calendar">
                <CalendarDays /> {t.calendar}
              </Link>
            </Button>
            {canManage && bots.length > 0 && (
              <Button onClick={() => startNew()}>
                <Plus /> {t.newCard}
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
                    {isLoading ? "–" : stat.value}
                    {stat.unit && <span className="ms-1.5 inline-block font-sans text-sm font-normal tracking-normal text-muted-foreground">{stat.unit}</span>}
                  </>
                }
              />
            </Reveal>
          ))}
        </div>
      </PageSection>

      {data && (
        <PageSection className="pb-0">
          <RulesLine settings={data.settings} canManage={canManage} onEdit={() => setRules(true)} />
        </PageSection>
      )}

      <PageSection>
        {isError ? (
          <div className="relative border border-border">
            <Corners />
            <EmptyState icon={<AlertTriangle />} title={t.didntLoad} description={t.noAnswer} action={<Button variant="secondary" onClick={() => refetch()}>{t.tryAgain}</Button>} />
          </div>
        ) : isLoading || !data ? (
          <div className="relative grid grid-cols-1 gap-px border border-border bg-border md:grid-cols-2 2xl:grid-cols-3">
            <Corners />
            {Array.from({ length: 3 }, (_, i) => (
              <div key={i} className="bg-background p-7">
                <Skeleton className="size-9" />
                <Skeleton className="mt-6 h-7 w-2/3" />
                <Skeleton className="mt-4 h-11 w-1/3" />
                <Skeleton className="mt-6 h-24 w-full" />
              </div>
            ))}
          </div>
        ) : cards.length === 0 ? (
          <div className="relative border border-border">
            <Corners />
            <EmptyState
              icon={<Tags />}
              title={all.length > 0 ? t.nothingIn(scoped?.username ?? "") : t.empty}
              description={bots.length === 0 ? t.connectFirst : t.startWith}
            />
            {canManage && bots.length > 0 && (
              <div className="grid grid-cols-1 gap-px border-t border-border bg-border md:grid-cols-3">
                {startKinds.map((kind) => (
                  <button key={kind} type="button" onClick={() => startNew(kind)} className="focus-ring group flex items-start gap-4 bg-background px-6 py-6 text-start transition-colors hover:bg-muted/40">
                    <KindTile kind={kind} />
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 text-[14.5px] font-medium">
                        {t.starts[kind]} <Plus className="size-3.5 text-muted-foreground transition-transform group-hover:rotate-90" />
                      </span>
                      <span className="mt-1 block text-[13px] text-muted-foreground">{kindLine(kind, lang)}</span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : arranging ? (
          <Arrange cards={all} onDone={() => setArranging(false)} />
        ) : (
          <>
            {canManage && all.length > 1 && (
              <div className="mb-4 flex justify-end">
                <Button size="sm" variant="ghost" onClick={() => setArranging(true)}>
                  <ArrowDownUp /> {t.arrange}
                </Button>
              </div>
            )}
            <div className="relative grid grid-cols-1 gap-px border border-border bg-border md:grid-cols-2 2xl:grid-cols-3">
              <Corners />
              {cards.map((card, i) => (
                <Reveal key={card.id} delay={Math.min(i, 5) * 0.05} className="h-full bg-background">
                  <PriceCard
                    card={card}
                    canManage={canManage}
                    onOpen={() => {
                      setEditing(card);
                      setStartKind(undefined);
                      setOpen(true);
                    }}
                  />
                </Reveal>
              ))}
              <Fillers count={cards.length + (canManage ? 1 : 0)} />
              {canManage && (
                <button
                  type="button"
                  onClick={() => startNew()}
                  className="focus-ring group flex min-h-[220px] flex-col items-center justify-center gap-3 bg-background text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground"
                >
                  <span className="grid size-11 place-items-center rounded-full border border-dashed border-border-strong transition-transform group-hover:scale-105">
                    <Plus className="size-5" />
                  </span>
                  <span className="text-[14px] font-medium">{t.another}</span>
                </button>
              )}
            </div>
          </>
        )}
      </PageSection>

      <RateCardDialog open={open} onOpenChange={setOpen} editing={editing} startKind={startKind} bots={bots} channels={data?.channels ?? []} />
      {data && <ShopRulesDialog open={rules} onOpenChange={setRules} settings={data.settings} />}
    </>
  );
}
