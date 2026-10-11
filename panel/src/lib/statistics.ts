"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { AdKind, Money } from "./ad-shop";
import { api } from "./api";
import type { CampaignStatus } from "./campaigns";
import { LOCALE, digits, pageLang, type Copy, type Lang } from "./i18n";

export interface StatsTotals {
  newUsers: number;
  active: number;
  starts: number;
  opens: number;
  gates: number;
  passes: number;
  deliveries: number;
  joins: number;
  blocked: number;
  unblocked: number;
  sponsorJoins: number;
  /** Received per coin. */
  revenue: Money;
}

export interface StatsDay extends Omit<StatsTotals, "active"> {
  /** yyyy-mm-dd in the workspace's time zone. */
  day: string;
  /** Different people who used the bots that day. */
  active: number;
}

export interface ContentStat {
  id: string;
  title: string;
  code: string | null;
  kind: string | null;
  botUsername: string | null;
  opens: number;
  gates: number;
  deliveries: number;
  removed: boolean;
}

export interface SourceStat {
  /** "" for links without a tag, and people who came without a link. */
  source: string;
  newUsers: number;
  opens: number;
  gates: number;
  passes: number;
  deliveries: number;
}

export interface ChannelStat {
  id: string;
  title: string;
  username: string | null;
  botUsername: string | null;
  joins: number;
  removed: boolean;
}

export interface CampaignStat {
  id: string;
  name: string;
  chatTitle: string;
  chatUsername: string | null;
  status: CampaignStatus;
  joins: number;
  left: number;
  stillIn: number;
  joined1: number;
  stayed1: number;
  joined7: number;
  stayed7: number;
  totalJoins: number;
  price: number | null;
  currency: string;
  costPerJoin: number | null;
}

export interface CardStat {
  id: string | null;
  name: string;
  kind: AdKind | null;
  orders: number;
  payments: number;
  revenue: Money;
  sold: number;
}

export interface Statistics {
  from: string;
  to: string;
  previousFrom: string;
  previousTo: string;
  timeZone: string;
  audience: { total: number; blocked: number };
  totals: StatsTotals;
  previous: StatsTotals;
  days: StatsDay[];
  /** Monday first, 24 hours a day: index = weekday * 24 + hour, in the workspace's time zone. */
  heatmap: { active: number[]; deliveries: number[]; newUsers: number[] };
  content: ContentStat[];
  sources: SourceStat[];
  channels: ChannelStat[];
  campaigns: CampaignStat[];
  adShop: {
    revenue: Money;
    payments: number;
    refunded: Money;
    offered: number;
    sold: number;
    reserved: number;
    waiting: number;
    cards: CardStat[];
  };
  rolledUpThrough: string | null;
  eventsSince: string | null;
}

export type StatsTable = "days" | "content" | "sources" | "channels" | "campaigns" | "ad-shop" | "hours";

export interface StatsRange {
  from: string;
  to: string;
}

function query(botId: string | null, range: StatsRange) {
  const params = new URLSearchParams({ from: range.from, to: range.to });
  if (botId) params.set("bot", botId);
  return params.toString();
}

/** Everything the Statistics page shows, for all bots or one, over whole workspace days. */
export function useStatistics(botId: string | null, range: StatsRange) {
  return useQuery({
    queryKey: ["statistics", botId, range.from, range.to],
    queryFn: ({ signal }) => api<Statistics>(`/statistics?${query(botId, range)}`, { signal }),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });
}

/** A table of the page as a CSV file: same range and bot, every row. */
export function statsExportUrl(table: StatsTable, botId: string | null, range: StatsRange) {
  return `/api/statistics/export/${table}?${query(botId, range)}`;
}

/** One of the panel's lists as a CSV file, whole. */
export function listExportUrl(list: "content" | "campaigns" | "orders" | "payments" | "users", botId?: string | null) {
  return botId ? `/api/export/${list}?bot=${botId}` : `/api/export/${list}`;
}

/* ── Days on the workspace's calendar, as "yyyy-mm-dd" ─────────────────────────────────────────── */

export function dayKey(year: number, month: number, day: number) {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function parseDay(day: string) {
  const [year, month, d] = day.split("-").map(Number);
  return { year, month, day: d };
}

/** The day n days after (or, for a negative n, before) a day. */
export function addDays(day: string, n: number) {
  const { year, month, day: d } = parseDay(day);
  const date = new Date(Date.UTC(year, month - 1, d + n));
  return dayKey(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

export function daysBetween(from: string, to: string) {
  const a = parseDay(from);
  const b = parseDay(to);
  return Math.round((Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)) / 86_400_000) + 1;
}

/** "Oct 9", "Oct 9, 2026" (9 اکتبر 2026). */
export function dayLabel(day: string, withYear = false, lang: Lang = pageLang()) {
  const { year, month, day: d } = parseDay(day);
  return new Date(Date.UTC(year, month - 1, d)).toLocaleDateString(LOCALE[lang], {
    month: "short",
    day: "numeric",
    ...(withYear ? { year: "numeric" } : {}),
    timeZone: "UTC",
  });
}

/** "Sep 10 – Oct 9, 2026", or "Oct 9, 2026" for one day ("10 سپتامبر تا 9 اکتبر 2026"). */
export function rangeLabel({ from, to }: StatsRange, lang: Lang = pageLang()) {
  if (from === to) return dayLabel(from, true, lang);
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  return `${dayLabel(from, !sameYear, lang)} ${lang === "fa" ? "تا" : "–"} ${dayLabel(to, true, lang)}`;
}

export type Preset = "today" | "7d" | "30d" | "90d" | "month" | "last-month" | "year" | "12m";

export const presets: Preset[] = ["today", "7d", "30d", "90d", "month", "last-month", "year", "12m"];

const PRESET_LABELS: Copy<Record<Preset, string>> = {
  en: {
    today: "Today",
    "7d": "Last 7 days",
    "30d": "Last 30 days",
    "90d": "Last 90 days",
    month: "This month",
    "last-month": "Last month",
    year: "This year",
    "12m": "Last 12 months",
  },
  fa: {
    today: "امروز",
    "7d": "7 روز گذشته",
    "30d": "30 روز گذشته",
    "90d": "90 روز گذشته",
    month: "این ماه",
    "last-month": "ماه گذشته",
    year: "امسال",
    "12m": "12 ماه گذشته",
  },
};

export function presetLabel(preset: Preset, lang: Lang = pageLang()) {
  return PRESET_LABELS[lang][preset];
}

/** The range a preset means, ending today (the workspace's today). */
export function presetRange(preset: Preset, today: string): StatsRange {
  const { year, month } = parseDay(today);
  switch (preset) {
    case "today":
      return { from: today, to: today };
    case "7d":
      return { from: addDays(today, -6), to: today };
    case "30d":
      return { from: addDays(today, -29), to: today };
    case "90d":
      return { from: addDays(today, -89), to: today };
    case "month":
      return { from: dayKey(year, month, 1), to: today };
    case "last-month": {
      const first = month === 1 ? dayKey(year - 1, 12, 1) : dayKey(year, month - 1, 1);
      return { from: first, to: addDays(dayKey(year, month, 1), -1) };
    }
    case "year":
      return { from: dayKey(year, 1, 1), to: today };
    case "12m":
      return { from: addDays(today, -364), to: today };
  }
}

/** Which preset a range is, if any. */
export function presetOf(range: StatsRange, today: string): Preset | null {
  return presets.find((p) => {
    const r = presetRange(p, today);
    return r.from === range.from && r.to === range.to;
  }) ?? null;
}

/** "+12%", "−8%", "new" or "same" against the range before (Persian: "12%", "جدید", "بدون تغییر"). */
export function change(now: number, before: number, lang: Lang = pageLang()): { value: string; direction: "up" | "down" | "flat" } | undefined {
  if (now === 0 && before === 0) return undefined;
  if (before === 0) return { value: lang === "fa" ? "جدید" : "new", direction: "up" };
  const pct = Math.round(((now - before) / before) * 100);
  if (pct === 0) return { value: lang === "fa" ? "بدون تغییر" : "same", direction: "flat" };
  return { value: digits(lang, `${Math.abs(pct)}%`), direction: pct > 0 ? "up" : "down" };
}

export function percent(part: number, whole: number) {
  if (whole <= 0) return null;
  const value = (part / whole) * 100;
  return value >= 10 || value === 0 ? Math.round(value) : Math.round(value * 10) / 10;
}
