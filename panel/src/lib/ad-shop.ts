"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { LOCALE, digits, inLang, ltr, pageLang, type Copy, type Lang } from "./i18n";

export type AdKind = "channelPost" | "gateSponsorship" | "broadcast";
export type Need = "none" | "optional" | "required";
export type BookingState = "review" | "payment" | "paid" | "reserved";

export interface AdQuestion {
  id: string;
  label: string;
  required: boolean;
  long: boolean;
}

/** USDT (TRC-20) or TRX, TRON's own coin: what a card is priced in, and an order's sums. */
export type PayCoin = "usdt" | "trx";

export interface RateCard {
  id: string;
  name: string;
  description: string | null;
  /** In {@link coin}: per slot, and per block of joins when sold by the block. */
  price: number;
  coin: PayCoin;
  /** A sponsorship by joins sold by the block: up to this many blocks. Null: one. */
  maxBlocks: number | null;
  kind: AdKind;
  bots: string[];
  channelId: string | null;
  chatId: number | null;
  chatTitle: string | null;
  chatUsername: string | null;
  /** The bot that posts in the channel. */
  postedBy: string | null;
  channelHasPhoto: boolean;
  staysHours: number | null;
  pinHours: number | null;
  days: number | null;
  joins: number | null;
  textNeed: Need;
  textLimit: number;
  mediaNeed: Need;
  allowPhoto: boolean;
  allowVideo: boolean;
  linkNeed: Need;
  questions: AdQuestion[];
  active: boolean;
  position: number;
  /** Slots it can be booked in, from now to the horizon. */
  slotsAhead: number;
  /** Places advertisers can still book (after the lead time, not blocked). */
  freeAhead: number;
  booked: number;
  /** What keeps it from running as sold: a lost channel, a missing right, no running bot. */
  problem: string | null;
  createdAt: string;
}

/** One of the owner's own channels, as one bot's row: where a post can go, and whether that bot can run it. */
export interface PostChannel {
  channelId: string;
  botId: string;
  botUsername: string;
  chatId: number;
  title: string;
  username: string | null;
  hasPhoto: boolean;
  memberCount: number | null;
  canPost: boolean;
  canDelete: boolean;
  /** May pin posts: "Edit messages of others" in a channel. */
  canPin: boolean;
  problem: string | null;
}

export interface ShopSettings {
  horizonDays: number;
  leadHours: number;
  /** Null: an order may take every free slot. */
  maxSlotsPerOrder: number | null;
  /** How long an order may wait for review before its slots are freed. */
  reviewHours: number;
}

export interface RateCardList {
  cards: RateCard[];
  channels: PostChannel[];
  settings: ShopSettings;
}

export interface RateCardInput {
  name: string;
  description: string | null;
  price: number | null;
  coin: PayCoin;
  maxBlocks: number | null;
  kind: AdKind;
  bots: string[];
  channelId: string | null;
  staysHours: number | null;
  pinHours: number | null;
  days: number | null;
  joins: number | null;
  textNeed: Need;
  textLimit: number;
  mediaNeed: Need;
  allowPhoto: boolean;
  allowVideo: boolean;
  linkNeed: Need;
  questions: AdQuestion[];
  active: boolean;
}

export interface BookingRow {
  id: string;
  rateCardId: string;
  state: BookingState;
  holdUntil: string | null;
  orderId: string | null;
  orderNumber: number | null;
  note: string | null;
  createdAt: string;
}

export interface SlotRow {
  id: string;
  patternId: string | null;
  startsAt: string;
  capacity: number;
  taken: number;
  cards: string[];
  edited: boolean;
  removed: boolean;
  blocked: boolean;
  bookings: BookingRow[];
}

export interface BlockRow {
  id: string;
  startsAt: string;
  endsAt: string;
  note: string | null;
}

export interface CalendarRange {
  slots: SlotRow[];
  blocks: BlockRow[];
  now: string;
  leadEnd: string;
  horizonEnd: string;
}

export interface PatternRow {
  id: string;
  weekdays: number[];
  times: number[];
  capacity: number;
  cards: string[];
  startsOn: string;
  endsOn: string | null;
  slotsAhead: number;
  booked: number;
  createdAt: string;
}

export interface PatternInput {
  weekdays: number[];
  times: number[];
  capacity: number;
  cards: string[];
  startsOn?: string;
  endsOn: string | null;
}

export interface UpcomingBooking {
  id: string;
  slotId: string;
  startsAt: string;
  rateCardId: string;
  state: BookingState;
  holdUntil: string | null;
  note: string | null;
  orderId: string | null;
  orderNumber: number | null;
}

export interface CardRef {
  id: string;
  name: string;
  kind: AdKind;
  active: boolean;
  price: number;
  bots: string[];
}

export interface Schedule {
  settings: ShopSettings;
  next30: { slots: number; capacity: number; booked: number; open: number; byState: { state: BookingState; count: number }[] };
  patterns: PatternRow[];
  blocks: BlockRow[];
  upcoming: UpcomingBooking[];
  cards: CardRef[];
  horizonEnd: string;
}

export const adShopKey = ["ad-shop"] as const;

export function useRateCards() {
  return useQuery({
    queryKey: [...adShopKey, "cards"],
    queryFn: ({ signal }) => api<RateCardList>("/ad-shop/cards", { signal }),
    refetchInterval: 30_000,
  });
}

export function useSchedule() {
  return useQuery({
    queryKey: [...adShopKey, "schedule"],
    queryFn: ({ signal }) => api<Schedule>("/ad-shop/schedule", { signal }),
    refetchInterval: 30_000,
  });
}

/** Slots and blocks between two instants. Keeps showing the last range while the next one loads, so paging never flashes. */
export function useCalendarRange(from: Date, to: Date) {
  const params = new URLSearchParams({ from: from.toISOString(), to: to.toISOString() });
  return useQuery({
    queryKey: [...adShopKey, "calendar", from.toISOString(), to.toISOString()],
    queryFn: ({ signal }) => api<CalendarRange>(`/ad-shop/calendar?${params}`, { signal }),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });
}

/** Any change to the shop: everything it shows is read again, and so is the Overview's day track. */
export function useAdShopMutation<V, T = unknown>(fn: (vars: V) => Promise<T>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: () => {
      client.invalidateQueries({ queryKey: adShopKey });
      client.invalidateQueries({ queryKey: ["overview"] });
    },
  });
}

const KIND_LABELS: Copy<Record<AdKind, string>> = {
  en: { channelPost: "Channel post", gateSponsorship: "Gate sponsorship", broadcast: "Broadcast" },
  fa: { channelPost: "پست کانال", gateSponsorship: "اسپانسری قفل عضویت", broadcast: "ارسال همگانی" },
};

/** What a rate card sells, in a word or two: "Channel post" (پست کانال). */
export function kindLabel(kind: AdKind, lang: Lang = pageLang()) {
  return KIND_LABELS[lang][kind];
}

const KIND_LINES: Copy<Record<AdKind, string>> = {
  en: {
    channelPost: "A post in one of your channels, at a booked time.",
    gateSponsorship: "Their channel in your gate, for days or for joins.",
    broadcast: "A message to everyone who started your bot.",
  },
  fa: {
    channelPost: "یک پست در یکی از کانال‌های شما، در زمانی که رزرو می‌شود.",
    gateSponsorship: "کانال آن‌ها در قفل عضویت شما، برای چند روز یا تا تعدادی عضو.",
    broadcast: "یک پیام به همهٔ کسانی که ربات شما را استارت کرده‌اند.",
  },
};

/** What a kind of rate card sells, in one line. */
export function kindLine(kind: AdKind, lang: Lang = pageLang()) {
  return KIND_LINES[lang][kind];
}

const NEED_LABELS: Copy<Record<Need, string>> = {
  en: { required: "Required", optional: "Optional", none: "Not asked" },
  fa: { required: "الزامی", optional: "اختیاری", none: "پرسیده نمی‌شود" },
};

export function needLabel(need: Need, lang: Lang = pageLang()) {
  return NEED_LABELS[lang][need];
}

const STATE_LABELS: Copy<Record<BookingState, string>> = {
  en: { review: "In review", payment: "Awaiting payment", paid: "Paid", reserved: "Reserved by you" },
  fa: { review: "در حال بررسی", payment: "در انتظار پرداخت", paid: "پرداخت‌شده", reserved: "رزروشده توسط شما" },
};

/** A booking's state in the page's language. */
export function stateLabel(state: BookingState, lang: Lang = pageLang()) {
  return STATE_LABELS[lang][state];
}

export const stateTones: Record<BookingState, "amber" | "blue" | "green" | "violet"> = {
  review: "amber",
  payment: "blue",
  paid: "green",
  reserved: "violet",
};

/** The fill a booked place takes in slot capacity bars, by its booking's state. */
export const stateFills: Record<BookingState, string> = {
  review: "bg-amber",
  payment: "bg-blue",
  paid: "bg-green",
  reserved: "bg-violet",
};

export const stateOrder: BookingState[] = ["review", "payment", "paid", "reserved"];

/** "6 h", "24 h", "2 days" (6 ساعت، 2 روز). */
export function hours(h: number, lang: Lang = pageLang()) {
  if (lang === "fa") return digits(lang, h >= 48 && h % 24 === 0 ? `${h / 24} روز` : `${h} ساعت`);
  if (h >= 48 && h % 24 === 0) return `${h / 24} days`;
  return `${h} h`;
}

/**
 * What a card sells, as short phrases: where, how long, pinned or not. The panel shows them in the page's language;
 * the rate card dialog's preview of the bot's shop passes "en", as the bot lists them in English (AdShopText.cs).
 */
export function cardTerms(
  card: Pick<RateCard, "kind" | "chatTitle" | "chatUsername" | "staysHours" | "pinHours" | "days" | "joins"> & Partial<Pick<RateCard, "maxBlocks">>,
  lang: Lang = pageLang(),
) {
  const blocks = byBlock({ kind: card.kind, joins: card.joins, maxBlocks: card.maxBlocks ?? null });
  const fa = lang === "fa";
  switch (card.kind) {
    case "channelPost":
      return fa
        ? [
            card.chatUsername ? `در ${ltr(`@${card.chatUsername}`)} منتشر می‌شود` : card.chatTitle ? `در ${card.chatTitle} منتشر می‌شود` : "در کانال شما منتشر می‌شود",
            card.staysHours ? `${hours(card.staysHours, lang)} می‌ماند، بعد پاک می‌شود` : "برای همیشه می‌ماند",
            card.pinHours ? `${hours(card.pinHours, lang)} سنجاق می‌شود` : "سنجاق نمی‌شود",
          ]
        : [
            card.chatUsername ? `Posted in @${card.chatUsername}` : card.chatTitle ? `Posted in ${card.chatTitle}` : "Posted in your channel",
            card.staysHours ? `Up for ${hours(card.staysHours, lang)}, then deleted` : "Stays up for good",
            card.pinHours ? `Pinned for ${hours(card.pinHours, lang)}` : "Not pinned",
          ];
    case "gateSponsorship":
      return fa
        ? [
            "کانال آن‌ها در قفل عضویت شما",
            card.days
              ? card.days === 1
                ? "برای یک روز"
                : `برای ${digits(lang, card.days)} روز`
              : blocks && card.joins
                ? `به ازای هر ${card.joins.toLocaleString(LOCALE[lang])} عضو، تا ${(card.joins * (card.maxBlocks ?? 1)).toLocaleString(LOCALE[lang])} عضو`
                : card.joins
                  ? `تا ${card.joins.toLocaleString(LOCALE[lang])} نفر عضو شوند`
                  : "برای مدتی مشخص",
            "هر عضویت شمرده می‌شود، با یک صفحهٔ گزارش",
          ]
        : [
            "Their channel in your gate",
            card.days
              ? `For ${card.days === 1 ? "a day" : `${card.days} days`}`
              : blocks && card.joins
                ? `Per ${card.joins.toLocaleString("en-US")} joins, up to ${(card.joins * (card.maxBlocks ?? 1)).toLocaleString("en-US")}`
                : card.joins
                  ? `Until ${card.joins.toLocaleString("en-US")} people join`
                  : "For a set time",
            "Every join counted, with a report page",
          ];
    case "broadcast":
      return fa
        ? ["برای همهٔ کسانی که ربات را استارت کرده‌اند", "در زمانی که رزرو شده", "پاسخ‌های قفل عضویت همیشه جلوترند"]
        : ["Sent to everyone who started the bot", "At the booked time", "Gate replies always go first"];
  }
}

/**
 * What a card sells as the bot itself lists it (AdShopText.Terms on the server), in the bot's language: the rate card
 * dialog's preview of the shop. The bot speaks to the advertiser ("Your channel in our gate").
 */
export function botCardTerms(
  card: Pick<RateCard, "kind" | "chatTitle" | "chatUsername" | "staysHours" | "pinHours" | "days" | "joins"> & Partial<Pick<RateCard, "maxBlocks">>,
  botLang: Lang,
) {
  const fa = botLang === "fa";
  const blocks = byBlock({ kind: card.kind, joins: card.joins, maxBlocks: card.maxBlocks ?? null });
  const most = (card.joins ?? 0) * (card.maxBlocks ?? 1);
  const h = (n: number) => (fa ? (n >= 48 && n % 24 === 0 ? `${n / 24} روز` : `${n} ساعت`) : hours(n, "en"));
  const joins = (n: number) => n.toLocaleString("en-US");
  switch (card.kind) {
    case "channelPost":
      return fa
        ? [
            card.chatUsername ? `پست در @${card.chatUsername}` : card.chatTitle ? `پست در ${card.chatTitle}` : "پست در کانال ما",
            card.staysHours ? `${h(card.staysHours)} می‌ماند، بعد پاک می‌شود` : "برای همیشه می‌ماند",
            card.pinHours ? `${h(card.pinHours)} سنجاق می‌شود` : "سنجاق نمی‌شود",
          ]
        : [
            card.chatUsername ? `Posted in @${card.chatUsername}` : card.chatTitle ? `Posted in ${card.chatTitle}` : "Posted in our channel",
            card.staysHours ? `Up for ${h(card.staysHours)}, then deleted` : "Stays up for good",
            card.pinHours ? `Pinned for ${h(card.pinHours)}` : "Not pinned",
          ];
    case "gateSponsorship":
      return fa
        ? [
            "کانال شما در قفل عضویت ما",
            card.days
              ? card.days === 1
                ? "به مدت یک روز"
                : `به مدت ${card.days} روز`
              : blocks && card.joins
                ? `به ازای هر ${joins(card.joins)} عضو، تا ${joins(most)} عضو: تا همه عضو شوند`
                : card.joins
                  ? `تا وقتی ${joins(card.joins)} نفر عضو شوند`
                  : "برای مدتی مشخص",
            "همهٔ عضویت‌ها شمرده می‌شود، با صفحهٔ گزارش",
          ]
        : [
            "Your channel in our gate",
            card.days
              ? card.days === 1
                ? "For a day"
                : `For ${card.days} days`
              : blocks && card.joins
                ? `Priced per ${joins(card.joins)} joins, up to ${joins(most)}: until they’ve all joined`
                : card.joins
                  ? `Until ${joins(card.joins)} people join`
                  : "For a set time",
            "Every join counted, with a report page",
          ];
    case "broadcast":
      return fa
        ? ["ارسال برای همهٔ کسانی که ربات را استارت کرده‌اند", "در زمانی که رزرو می‌کنید"]
        : ["Sent to everyone who started the bot", "At the time you book"];
  }
}

/** What the advertiser hands over, as short phrases. */
export function cardAsks(
  card: Pick<RateCard, "kind" | "textNeed" | "textLimit" | "mediaNeed" | "allowPhoto" | "allowVideo" | "linkNeed" | "questions">,
  lang: Lang = pageLang(),
) {
  const t = inLang(lang);
  if (card.kind === "gateSponsorship")
    return [{ label: t("Their channel, with your bot as admin", "کانال آن‌ها، با ربات شما به‌عنوان ادمین"), need: "required" as Need }, ...questionAsks(card.questions)];
  const media = card.allowPhoto && card.allowVideo ? t("A photo or video", "عکس یا ویدیو") : card.allowVideo ? t("A video", "ویدیو") : t("A photo", "عکس");
  const limit = card.textLimit.toLocaleString(LOCALE[lang]);
  return [
    ...(card.textNeed !== "none" ? [{ label: t(`Text, up to ${limit} characters`, `متن، تا ${limit} کاراکتر`), need: card.textNeed }] : []),
    ...(card.mediaNeed !== "none" ? [{ label: media, need: card.mediaNeed }] : []),
    ...(card.linkNeed !== "none" ? [{ label: t("A link, as a button", "یک لینک، به‌شکل دکمه"), need: card.linkNeed }] : []),
    ...questionAsks(card.questions),
  ];
}

function questionAsks(questions: AdQuestion[]) {
  return questions.map((q) => ({ label: q.label, need: (q.required ? "required" : "optional") as Need }));
}

/** "120 USDT", "12.50 USDT" (in Persian digits on a Persian page). */
export function usdt(amount: number, lang: Lang = pageLang()) {
  return `${amount.toLocaleString(LOCALE[lang], { minimumFractionDigits: amount % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 })} USDT`;
}

/** "USDT" or "TRX". */
export function coinName(coin: PayCoin) {
  return coin === "trx" ? "TRX" : "USDT";
}

/** A price in its coin: "15 USDT", "30 TRX". */
export function inCoin(amount: number, coin: PayCoin, lang: Lang = pageLang()) {
  return usdt(amount, lang).replace(" USDT", ` ${coinName(coin)}`);
}

/** Money in the shop's two coins, kept apart: what came in as TRX shows as TRX, and the two never add up into one figure. */
export interface Money {
  usdt: number;
  trx: number;
}

export const noMoney: Money = { usdt: 0, trx: 0 };

/** The coins a sum holds, USDT first. */
export function moneyCoins(money: Money | undefined): PayCoin[] {
  return (["usdt", "trx"] as const).filter((coin) => (money?.[coin] ?? 0) > 0);
}

/**
 * The coin a sum leads with: the one it holds; holding both or none, the shop's own coin (so an empty figure still reads
 * in the coin the shop takes, not in USDT by habit).
 */
export function leadCoin(money: Money | undefined, shopCoin: PayCoin): PayCoin {
  const held = moneyCoins(money);
  return held.length === 1 ? held[0] : shopCoin;
}

/** The coin the shop prices in: most of its listed cards' (USDT with none, or as many of each). */
export function useShopCoin(): PayCoin {
  const { data } = useRateCards();
  const live = (data?.cards ?? []).filter((c) => c.active);
  return live.length > 0 && live.filter((c) => c.coin === "trx").length > live.length / 2 ? "trx" : "usdt";
}

/** A sponsorship by joins sold by the block: the advertiser picks how many blocks. */
export function byBlock(card: Pick<RateCard, "kind" | "joins" | "maxBlocks">) {
  return card.kind === "gateSponsorship" && !!card.joins && (card.maxBlocks ?? 0) > 1;
}

/** The cards a new slot is for unless the owner picks: the active ones of the same kind as the first, so posts go with posts. */
export function defaultCards(cards: Pick<CardRef, "id" | "kind" | "active">[]) {
  const active = cards.filter((c) => c.active);
  const kind = active[0]?.kind;
  return active.filter((c) => c.kind === kind).map((c) => c.id);
}
