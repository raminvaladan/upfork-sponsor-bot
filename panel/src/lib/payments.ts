"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { adShopKey } from "./ad-shop";
import { api } from "./api";
import { LOCALE, pageLang, type Lang } from "./i18n";

export type Network = "mainnet" | "nile";
export type PaymentState = "unassigned" | "checking" | "credited" | "rejected";
export type PaymentProblem = "notOnTron" | "neverConfirmed" | "failed" | "noUsdt" | "wrongAddress" | "tooEarly" | "used" | "closed";
export type PaymentTab = "all" | "credited" | "rejected" | "checking";

/** The shop's payment settings. The TronGrid key itself never comes back: only whether there is one and its last four. */
export interface PaymentSettings {
  address: string | null;
  network: Network;
  hasKey: boolean;
  keyHint: string | null;
  windowMinutes: number;
  graceHours: number;
  ready: boolean;
  usdtContract: string;
  addressUrl: string | null;
}

export interface PaymentRow {
  id: string;
  txid: string;
  network: Network;
  state: PaymentState;
  problem: PaymentProblem | null;
  /** While checking: what it waits for. */
  note: string | null;
  amount: number;
  fromAddress: string | null;
  toAddress: string | null;
  blockTime: string | null;
  submittedAt: string;
  decidedAt: string | null;
  /** The transaction on Tronscan. */
  url: string;
  orderId: string | null;
  orderNumber: number | null;
  /** Counted by hand by the owner (one sent before the approval). */
  byHand: boolean;
}

export interface Revenue {
  received: number;
  thisMonth: number;
  last30: number;
  days: { day: string; amount: number }[];
  awaiting: number;
  awaitingOrders: number;
  refundsDue: number;
  refundOrders: number;
  refunded: number;
  payments: number;
}

export const paymentsKey = [...adShopKey, "payments"] as const;

export function usePaymentSettings() {
  return useQuery({
    queryKey: [...paymentsKey, "settings"],
    queryFn: ({ signal }) => api<PaymentSettings>("/ad-shop/payments/settings", { signal }),
  });
}

export function useRevenue() {
  return useQuery({
    queryKey: [...paymentsKey, "revenue"],
    queryFn: ({ signal }) => api<Revenue>("/ad-shop/payments/revenue", { signal }),
    refetchInterval: 30_000,
  });
}

export function usePayments(tab: PaymentTab) {
  return useQuery({
    queryKey: [...paymentsKey, "list", tab],
    queryFn: ({ signal }) => api<PaymentRow[]>(`/ad-shop/payments?state=${tab}`, { signal }),
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
  });
}

export function usePaymentsMutation<V, T = unknown>(fn: (vars: V) => Promise<T>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: () => {
      client.invalidateQueries({ queryKey: adShopKey });
      client.invalidateQueries({ queryKey: ["overview"] });
    },
  });
}

/** An amount to the last unit that counts: "45 USDT", "12.50 USDT", "0.123456 USDT". */
export function usdtExact(amount: number, lang: Lang = pageLang()) {
  const whole = amount % 1 === 0;
  return `${amount.toLocaleString(LOCALE[lang], { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 6 })} USDT`;
}

/** "7c1f0e…0d1e": enough of a hash or an address to tell it apart. */
export function shortHash(value: string, head = 6, tail = 4) {
  return value.length <= head + tail + 1 ? value : `${value.slice(0, head)}…${value.slice(-tail)}`;
}

export const networkLabels: Record<Network, string> = { mainnet: "TRON mainnet", nile: "Nile testnet" };

export const paymentStateLabels: Record<PaymentState, string> = {
  unassigned: "Which order?",
  checking: "Checking",
  credited: "Counted",
  rejected: "Turned down",
};

export const paymentStateTones: Record<PaymentState, "amber" | "blue" | "green" | "rose" | "neutral"> = {
  unassigned: "amber",
  checking: "blue",
  credited: "green",
  rejected: "rose",
};

/** Why a payment was turned down, in a few words. */
export const problemLabels: Record<PaymentProblem, string> = {
  notOnTron: "Not on TRON",
  neverConfirmed: "Never confirmed",
  failed: "Failed on the chain",
  noUsdt: "Not USDT",
  wrongAddress: "Sent to another address",
  tooEarly: "Sent before approval",
  used: "Already used",
  closed: "Order had closed: owed back",
};
