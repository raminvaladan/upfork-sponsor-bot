"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { adShopKey, type AdKind, type BookingState, type Money, type PayCoin } from "./ad-shop";
import { api } from "./api";
import { digits, pageLang, type Copy, type Lang } from "./i18n";
import type { PaymentRow } from "./payments";

export type OrderStatus = "review" | "payment" | "paid" | "rejected" | "cancelled" | "expired" | "done";
export type OrderTab = "review" | "payment" | "booked" | "refunds" | "closed" | "all";
export type RunState = "scheduled" | "posting" | "live" | "done" | "failed";

export interface OrderRow {
  id: string;
  number: number;
  botId: string;
  botUsername: string;
  userId: number;
  /** The advertiser's name in Telegram. */
  name: string;
  username: string | null;
  rateCardId: string;
  cardName: string;
  kind: AdKind;
  price: number;
  slotCount: number;
  total: number;
  status: OrderStatus;
  firstSlotAt: string | null;
  submittedAt: string | null;
  reviewBy: string | null;
  decidedAt: string | null;
  mediaKind: "photo" | "video" | null;
  hasPreview: boolean;
  channelTitle: string | null;
  createdAt: string;
  /** Counted so far, in {@link coin}. */
  paid: number;
  /** While awaiting payment: when it has to be paid by. */
  payBy: string | null;
  /** Owed back to the advertiser, in {@link coin} (a part payment of a closed order, overpaying, a time that couldn't run). */
  refundDue: number | null;
  /** The price of 1 TRX in USDT the order was quoted at; null: its own coin only. */
  trxRate: number | null;
  /** While awaiting payment: what's still to pay in the other coin. */
  dueOther: number | null;
  /** The coin its price and sums are in. */
  coin: PayCoin;
  /** A sponsorship sold by the block: how many blocks. */
  blocks: number;
  /** A sponsorship by joins: how many people it buys. */
  joins: number | null;
  refundedAt: string | null;
}

export interface OrderList {
  orders: OrderRow[];
  summary: {
    review: number;
    payment: number;
    /** Per coin: each order counts in its own. */
    inReview: Money;
    expiringSoon: number;
    booked: number;
    /** What approved orders still owe, per coin. */
    awaiting: Money;
    refunds: number;
    refundsDue: Money;
  };
}

/** One booked time running: the post, the campaign or the broadcast. */
export interface RunRow {
  id: string;
  slotId: string;
  startsAt: string;
  kind: AdKind;
  state: RunState;
  chatTitle: string | null;
  /** The post's link, once it's up. */
  link: string | null;
  startedAt: string | null;
  pinUntil: string | null;
  unpinnedAt: string | null;
  endsAt: string | null;
  endedAt: string | null;
  campaignId: string | null;
  campaignJoins: number | null;
  audience: number | null;
  reached: number | null;
  /** What holds it up, or why it failed. */
  problem: string | null;
  canRetry: boolean;
}

export interface OrderDetail {
  order: OrderRow;
  text: string | null;
  /** The ad's text as Telegram HTML, with the advertiser's formatting. */
  html: string;
  link: string | null;
  /** The words on the ad's link button, as this bot says them. */
  linkButton: string;
  channelChatId: number | null;
  channelUsername: string | null;
  /** A sponsorship's preview: the bot's gate text and the Join button with their channel. */
  gateHtml: string;
  joinButton: string;
  answers: { id: string; label: string; answer: string | null }[];
  slots: { slotId: string; startsAt: string; state: BookingState | null }[];
  rejectReason: string | null;
  decidedByName: string | null;
  closedAt: string | null;
  botName: string;
  botHasPhoto: boolean;
  /** A post's channel: where the ad runs. */
  postChannelId: string | null;
  postChannelTitle: string | null;
  postChannelHasPhoto: boolean;
  payments: PaymentRow[];
  runs: RunRow[];
  /** The address its payment details showed. */
  payTo: string | null;
  network: "mainnet" | "nile";
  refundNote: string | null;
  /** The shop has an address to take payments: approving is possible. */
  paymentsReady: boolean;
}

export interface SlotOption {
  id: string;
  startsAt: string;
  capacity: number;
  taken: number;
  held: boolean;
}

export const ordersKey = [...adShopKey, "orders"] as const;

export function useOrders(tab: OrderTab, botId: string | null) {
  const params = new URLSearchParams({ state: tab });
  if (botId) params.set("bot", botId);
  return useQuery({
    queryKey: [...ordersKey, tab, botId],
    queryFn: ({ signal }) => api<OrderList>(`/ad-shop/orders?${params}`, { signal }),
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
  });
}

export function useOrder(id: string) {
  return useQuery({
    queryKey: [...ordersKey, "detail", id],
    queryFn: ({ signal }) => api<OrderDetail>(`/ad-shop/orders/${id}`, { signal }),
    refetchInterval: 15_000,
  });
}

export function useSlotOptions(id: string, enabled: boolean) {
  return useQuery({
    queryKey: [...ordersKey, "options", id],
    queryFn: ({ signal }) => api<SlotOption[]>(`/ad-shop/orders/${id}/slot-options`, { signal }),
    enabled,
  });
}

/** Orders waiting for review, and refunds to send: the sidebar's badge. */
export function useOrderAttention(enabled = true) {
  return useQuery({
    queryKey: [...ordersKey, "attention"],
    queryFn: ({ signal }) => api<{ review: number; refunds: number }>("/ad-shop/orders/attention", { signal }),
    enabled,
    refetchInterval: 30_000,
  });
}

export function useOrderMutation<V>(fn: (vars: V) => Promise<OrderDetail>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: () => {
      client.invalidateQueries({ queryKey: adShopKey });
      client.invalidateQueries({ queryKey: ["overview"] });
    },
  });
}

const ORDER_STATUS_LABELS: Copy<Record<OrderStatus, string>> = {
  en: {
    review: "In review",
    payment: "Awaiting payment",
    paid: "Paid, booked",
    rejected: "Rejected",
    cancelled: "Withdrawn",
    expired: "Expired",
    done: "Done",
  },
  fa: {
    review: "در حال بررسی",
    payment: "در انتظار پرداخت",
    paid: "پرداخت‌شده، رزروشده",
    rejected: "ردشده",
    cancelled: "پس‌گرفته‌شده",
    expired: "منقضی‌شده",
    done: "انجام‌شده",
  },
};

/** An order's status in the page's language. */
export function orderStatusLabel(status: OrderStatus, lang: Lang = pageLang()) {
  return ORDER_STATUS_LABELS[lang][status];
}

export const orderStatusTones: Record<OrderStatus, "amber" | "blue" | "green" | "rose" | "neutral"> = {
  review: "amber",
  payment: "blue",
  paid: "green",
  rejected: "rose",
  cancelled: "neutral",
  expired: "neutral",
  done: "neutral",
};

/** A row's label: an order awaiting payment that's part paid says so. */
export function statusLabel(order: Pick<OrderRow, "status" | "paid">, lang: Lang = pageLang()) {
  if (order.status === "payment" && order.paid > 0) return lang === "fa" ? "بخشی پرداخت‌شده" : "Part paid";
  return orderStatusLabel(order.status, lang);
}

const RUN_STATE_LABELS: Copy<Record<RunState, string>> = {
  en: { scheduled: "Scheduled", posting: "Posting", live: "Running", done: "Ran", failed: "Failed" },
  fa: { scheduled: "زمان‌بندی‌شده", posting: "در حال انتشار", live: "در حال اجرا", done: "اجرا شد", failed: "ناموفق" },
};

/** A booked time's state as it runs. */
export function runStateLabel(state: RunState, lang: Lang = pageLang()) {
  return RUN_STATE_LABELS[lang][state];
}

export const runStateTones: Record<RunState, "amber" | "blue" | "green" | "rose" | "neutral"> = {
  scheduled: "neutral",
  posting: "blue",
  live: "green",
  done: "neutral",
  failed: "rose",
};

/** A sponsorship sold by the block: the joins it bought, "3,000 joins". Null for any other order. */
export function joinsBought(order: Pick<OrderRow, "blocks" | "joins">, lang: Lang = pageLang()) {
  if (order.blocks <= 1 || !order.joins) return null;
  const n = digits(lang, order.joins.toLocaleString("en-US"));
  return lang === "fa" ? `${n} عضو` : `${n} joins`;
}

/** Still owed back, and not marked sent. */
export function owesRefund(order: Pick<OrderRow, "refundDue" | "refundedAt">) {
  return (order.refundDue ?? 0) > 0 && !order.refundedAt;
}

/**
 * Reasons the owner can start from, edited before sending. They're the owner's words to the advertiser, so they come in
 * the language the owner reads the panel in.
 */
export function quickReasons(lang: Lang = pageLang()) {
  return lang === "fa"
    ? [
        "این زمان‌ها قبلاً به کس دیگری قول داده شده‌اند. هر هفتهٔ دیگری مناسب است.",
        "این تبلیغ با مخاطبان ما جور نیست.",
        "این تبلیغ قوانین ما را زیر پا می‌گذارد: قمار، کلاهبرداری و محتوای بزرگسالان ممنوع است.",
        "لینک باز نمی‌شود. لطفاً دوباره با یک لینک سالم بفرستید.",
      ]
    : [
        "Those times are already promised to someone else. Any other week works.",
        "This isn’t a fit for our audience.",
        "The ad breaks our rules: no gambling, scams or adult content.",
        "The link doesn’t open. Send it again with a working one.",
      ];
}
