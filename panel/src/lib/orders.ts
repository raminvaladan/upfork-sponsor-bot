"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { adShopKey, type AdKind, type BookingState } from "./ad-shop";
import { api } from "./api";

export type OrderStatus = "review" | "payment" | "paid" | "rejected" | "cancelled" | "expired";
export type OrderTab = "review" | "payment" | "closed" | "all";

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
}

export interface OrderList {
  orders: OrderRow[];
  summary: { review: number; payment: number; inReview: number; expiringSoon: number };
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

/** Orders waiting for review: the sidebar's badge. */
export function useOrderAttention() {
  return useQuery({
    queryKey: [...ordersKey, "attention"],
    queryFn: ({ signal }) => api<{ review: number }>("/ad-shop/orders/attention", { signal }),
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
  paid: "Paid",
  rejected: "Rejected",
  cancelled: "Withdrawn",
  expired: "Expired",
};

export const orderStatusTones: Record<OrderStatus, "amber" | "blue" | "green" | "rose" | "neutral"> = {
  review: "amber",
  payment: "blue",
  paid: "green",
  rejected: "rose",
  cancelled: "neutral",
  expired: "neutral",
};

/** Reasons the owner can start from, edited before sending. */
export const quickReasons = [
  "Those times are already promised to someone else. Any other week works.",
  "This isn’t a fit for our audience.",
  "The ad breaks our rules: no gambling, scams or adult content.",
  "The link doesn’t open. Send it again with a working one.",
];
