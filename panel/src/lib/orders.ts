"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { adShopKey, type AdKind, type BookingState } from "./ad-shop";
import { api } from "./api";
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
  /** USDT counted so far. */
  paid: number;
  /** While awaiting payment: when it has to be paid by. */
  payBy: string | null;
  /** USDT owed back to the advertiser (a part payment of a closed order, overpaying, a time that couldn't run). */
  refundDue: number | null;
  refundedAt: string | null;
}

export interface OrderList {
  orders: OrderRow[];
  summary: {
    review: number;
    payment: number;
    inReview: number;
    expiringSoon: number;
    booked: number;
    /** What approved orders still owe, in USDT. */
    awaiting: number;
    refunds: number;
    refundsDue: number;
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

export const orderStatusLabels: Record<OrderStatus, string> = {
  review: "In review",
  payment: "Awaiting payment",
  paid: "Paid, booked",
  rejected: "Rejected",
  cancelled: "Withdrawn",
  expired: "Expired",
  done: "Done",
};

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
export function statusLabel(order: Pick<OrderRow, "status" | "paid">) {
  return order.status === "payment" && order.paid > 0 ? "Part paid" : orderStatusLabels[order.status];
}

export const runStateLabels: Record<RunState, string> = {
  scheduled: "Scheduled",
  posting: "Posting",
  live: "Running",
  done: "Ran",
  failed: "Failed",
};

export const runStateTones: Record<RunState, "amber" | "blue" | "green" | "rose" | "neutral"> = {
  scheduled: "neutral",
  posting: "blue",
  live: "green",
  done: "neutral",
  failed: "rose",
};

/** Still owed back, and not marked sent. */
export function owesRefund(order: Pick<OrderRow, "refundDue" | "refundedAt">) {
  return (order.refundDue ?? 0) > 0 && !order.refundedAt;
}

/** Reasons the owner can start from, edited before sending. */
export const quickReasons = [
  "Those times are already promised to someone else. Any other week works.",
  "This isn’t a fit for our audience.",
  "The ad breaks our rules: no gambling, scams or adult content.",
  "The link doesn’t open. Send it again with a working one.",
];
