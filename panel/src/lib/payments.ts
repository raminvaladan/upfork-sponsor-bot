"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { adShopKey, type PayCoin } from "./ad-shop";
import { api } from "./api";
import { LOCALE, pageLang, type Copy, type Lang } from "./i18n";

export type Network = "mainnet" | "nile";
export type PaymentState = "unassigned" | "checking" | "credited" | "rejected";
export type PaymentProblem = "notOnTron" | "neverConfirmed" | "failed" | "noUsdt" | "wrongAddress" | "tooEarly" | "used" | "closed";
export type PaymentTab = "all" | "credited" | "rejected" | "checking";
export type { PayCoin } from "./ad-shop";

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
  /** Orders can be paid in TRX too. */
  acceptTrx: boolean;
  /** A fixed price of 1 TRX in USDT; null follows the market. */
  trxRate: number | null;
}

/** TRX's price in USDT: the market's now (null when no source answers), and the owner's fixed one. */
export interface TrxPrice {
  market: number | null;
  fixed: number | null;
}

export interface PaymentRow {
  id: string;
  txid: string;
  network: Network;
  state: PaymentState;
  problem: PaymentProblem | null;
  /** While checking: what it waits for. */
  note: string | null;
  /** What it brought, in USDT (a TRX payment at its order's rate). */
  amount: number;
  coin: PayCoin;
  /** How much of its coin it moved. */
  coinAmount: number;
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

export function useTrxPrice(enabled: boolean) {
  return useQuery({
    queryKey: [...paymentsKey, "trx-price"],
    queryFn: ({ signal }) => api<TrxPrice>("/ad-shop/payments/trx-price", { signal }),
    enabled,
    staleTime: 60_000,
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

/** An amount of TRX to the last unit that counts: "150.51 TRX". */
export function trxExact(amount: number, lang: Lang = pageLang()) {
  return usdtExact(amount, lang).replace(" USDT", " TRX");
}

/** An amount to the last unit that counts, in its coin. */
export function exactIn(amount: number, coin: PayCoin, lang: Lang = pageLang()) {
  return coin === "trx" ? trxExact(amount, lang) : usdtExact(amount, lang);
}

/** What a payment moved, in its own coin: "45 USDT", "150.51 TRX". */
export function paidIn(payment: Pick<PaymentRow, "coin" | "coinAmount" | "amount">, lang: Lang = pageLang()) {
  return payment.coin === "trx" ? trxExact(payment.coinAmount, lang) : usdtExact(payment.amount, lang);
}

/** "7c1f0e…0d1e": enough of a hash or an address to tell it apart. */
export function shortHash(value: string, head = 6, tail = 4) {
  return value.length <= head + tail + 1 ? value : `${value.slice(0, head)}…${value.slice(-tail)}`;
}

const NETWORK_LABELS: Copy<Record<Network, string>> = {
  en: { mainnet: "TRON mainnet", nile: "Nile testnet" },
  fa: { mainnet: "شبکهٔ اصلی TRON", nile: "شبکهٔ آزمایشی Nile" },
};

export function networkLabel(network: Network, lang: Lang = pageLang()) {
  return NETWORK_LABELS[lang][network];
}

const PAYMENT_STATE_LABELS: Copy<Record<PaymentState, string>> = {
  en: { unassigned: "Which order?", checking: "Checking", credited: "Counted", rejected: "Turned down" },
  fa: { unassigned: "کدام سفارش؟", checking: "در حال استعلام", credited: "حساب شد", rejected: "پذیرفته نشد" },
};

export function paymentStateLabel(state: PaymentState, lang: Lang = pageLang()) {
  return PAYMENT_STATE_LABELS[lang][state];
}

export const paymentStateTones: Record<PaymentState, "amber" | "blue" | "green" | "rose" | "neutral"> = {
  unassigned: "amber",
  checking: "blue",
  credited: "green",
  rejected: "rose",
};

const PROBLEM_LABELS: Copy<Record<PaymentProblem, string>> = {
  en: {
    notOnTron: "Not on TRON",
    neverConfirmed: "Never confirmed",
    failed: "Failed on the chain",
    noUsdt: "Not USDT or TRX",
    wrongAddress: "Sent to another address",
    tooEarly: "Sent before approval",
    used: "Already used",
    closed: "Order had closed: owed back",
  },
  fa: {
    notOnTron: "روی TRON نیست",
    neverConfirmed: "هیچ‌وقت تأیید نشد",
    failed: "روی زنجیره ناموفق بود",
    noUsdt: "USDT یا TRX نیست",
    wrongAddress: "به آدرس دیگری فرستاده شده",
    tooEarly: "پیش از تأیید فرستاده شده",
    used: "قبلاً استفاده شده",
    closed: "سفارش بسته شده بود: باید برگردانده شود",
  },
};

/** Why a payment was turned down, in a few words. */
export function problemLabel(problem: PaymentProblem, lang: Lang = pageLang()) {
  return PROBLEM_LABELS[lang][problem];
}
