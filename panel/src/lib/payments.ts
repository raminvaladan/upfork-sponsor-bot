"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { adShopKey, coinName, inCoin, leadCoin, type AdKind, type Money, type PayCoin } from "./ad-shop";
import { api } from "./api";
import { LOCALE, ltr, pageLang, type Copy, type Lang } from "./i18n";

export type Network = "mainnet" | "nile";
export type PaymentState = "unassigned" | "checking" | "credited" | "rejected";
export type PaymentProblem = "notOnTron" | "neverConfirmed" | "failed" | "noUsdt" | "wrongAddress" | "tooEarly" | "used" | "closed";
export type PaymentTab = "all" | "credited" | "rejected" | "checking";
export type { Money, PayCoin } from "./ad-shop";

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
  /** Who paid and for what (on the payments page; null where the order is already on screen, or there's none). */
  order: PaymentOrder | null;
}

/** The order a payment is for: its card, the advertiser, and the channel it's about (none for a broadcast). */
export interface PaymentOrder {
  id: string;
  number: number;
  cardName: string;
  kind: AdKind;
  name: string;
  username: string | null;
  botId: string;
  botUsername: string;
  channelTitle: string | null;
  channelUsername: string | null;
  coin: PayCoin;
}

export interface PaymentsPage {
  payments: PaymentRow[];
  total: number;
  page: number;
  pageSize: number;
  counts: Record<PaymentTab, number>;
}

export type CoinFilter = "all" | PayCoin;

export interface PaymentFilters {
  state: PaymentTab;
  coin: CoinFilter;
  /** The last so many days; 0: any time. */
  days: number;
  q: string;
  bot: string | null;
  page: number;
}

/** Money in, per coin as it came; what orders owe and are owed back, in each order's coin. */
export interface Revenue {
  received: Money;
  thisMonth: Money;
  last30: Money;
  days: { day: string; amount: Money }[];
  awaiting: Money;
  awaitingOrders: number;
  refundsDue: Money;
  refundOrders: number;
  refunded: Money;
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

export function usePayments(filters: PaymentFilters) {
  const params = new URLSearchParams({ state: filters.state, page: String(filters.page) });
  if (filters.coin !== "all") params.set("coin", filters.coin);
  if (filters.days > 0) params.set("days", String(filters.days));
  if (filters.q.trim()) params.set("q", filters.q.trim());
  if (filters.bot) params.set("bot", filters.bot);
  return useQuery({
    queryKey: [...paymentsKey, "list", filters],
    queryFn: ({ signal }) => api<PaymentsPage>(`/ad-shop/payments?${params}`, { signal }),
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

/**
 * A sum as it is: "20 TRX", "45 USDT", or both apart, "20 TRX + 5 USDT"; nothing reads "0" in the shop's coin. Exact to
 * the last unit that counts, or rounded to cents. Both coins in a Persian sentence stay one left-to-right piece.
 */
export function moneyText(money: Money | undefined, shopCoin: PayCoin, lang: Lang = pageLang(), exact = false) {
  const show = (amount: number, coin: PayCoin) => (exact ? exactIn(amount, coin, lang) : inCoin(amount, coin, lang));
  const lead = leadCoin(money, shopCoin);
  const other: PayCoin = lead === "trx" ? "usdt" : "trx";
  const amount = money?.[lead] ?? 0;
  if (!(money && money[other] > 0 && amount > 0)) return show(amount, lead);
  const both = `${show(amount, lead)} + ${show(money[other], other)}`;
  return lang === "fa" ? ltr(both) : both;
}

/**
 * A sum for a stat tile: its leading figure without the coin, the coin, and the other coin's part when it holds both
 * ("+ 5 USDT").
 */
export function moneyStat(money: Money | undefined, shopCoin: PayCoin, lang: Lang = pageLang()) {
  const lead = leadCoin(money, shopCoin);
  const other: PayCoin = lead === "trx" ? "usdt" : "trx";
  const name = coinName(lead);
  return {
    value: money === undefined ? "–" : inCoin(money[lead], lead, lang).replace(` ${name}`, ""),
    unit: name,
    // Kept one piece in a Persian hint, so "+ 90 TRX" doesn't come apart around the words beside it.
    also: money && money[other] > 0 && money[lead] > 0 ? ltr(`+ ${inCoin(money[other], other, lang)}`) : null,
  };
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
