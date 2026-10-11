"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { count } from "./format";
import { LOCALE, pageLang, type Copy, type Lang } from "./i18n";
import type { ChannelHealth } from "./channels";

export type CampaignStatus = "scheduled" | "running" | "paused" | "finished";
export type CampaignPriority = "low" | "normal" | "high";
export type PauseReason = "owner" | "lostRights";
export type FinishReason = "target" | "endDate" | "stopped";

export interface CampaignBot {
  botId: string;
  botUsername: string;
  channelId: string | null;
  health: ChannelHealth | null;
  link: string | null;
  countRequests: boolean;
}

export interface CampaignRow {
  id: string;
  name: string;
  chatId: number;
  chatTitle: string;
  chatUsername: string | null;
  photoChannelId: string | null;
  bots: CampaignBot[];
  status: CampaignStatus;
  pausedFor: PauseReason | null;
  finishedFor: FinishReason | null;
  startsAt: string;
  endsAt: string | null;
  target: number | null;
  countNet: boolean;
  dailyCap: number | null;
  price: number | null;
  currency: string;
  priority: CampaignPriority;
  categories: string[];
  joins: number;
  left: number;
  progress: number;
  joinsToday: number;
  expected: number | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  reportPath: string;
}

export interface Money {
  currency: string;
  amount: number;
}

export interface CampaignList {
  campaigns: CampaignRow[];
  summary: { running: number; scheduled: number; attention: number; joinsToday: number; booked: Money[] };
}

export interface Retention {
  joined1: number;
  stayed1: number;
  joined7: number;
  stayed7: number;
  stillIn: number;
}

export interface CampaignDetail {
  campaign: CampaignRow;
  joinsByDay: { day: string; count: number }[];
  leavesByDay: { day: string; count: number }[];
  retention: Retention;
  via: { via: string; count: number }[];
}

export interface SponsorReport {
  workspace: string;
  name: string;
  channelTitle: string;
  channelUsername: string | null;
  hasPhoto: boolean;
  status: CampaignStatus;
  finishedFor: FinishReason | null;
  startsAt: string;
  endsAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  target: number | null;
  countNet: boolean;
  joins: number;
  left: number;
  progress: number;
  joinsToday: number;
  expected: number | null;
  joinsByDay: { day: string; count: number }[];
  retention: Retention;
  timeZone: string;
  updatedAt: string;
}

/** What the campaign form sends. */
export interface CampaignInput {
  name?: string;
  query?: string;
  chatId?: number;
  bots?: string[];
  startsAt?: string;
  endsAt?: string | null;
  target?: number | null;
  countNet?: boolean;
  dailyCap?: number | null;
  price?: number | null;
  currency?: string;
  priority?: CampaignPriority;
  categories?: string[];
  clearEnd?: boolean;
  clearTarget?: boolean;
  clearDailyCap?: boolean;
  clearPrice?: boolean;
}

export const campaignsKey = ["campaigns"] as const;

export function useCampaigns(state: "open" | "finished" | "all", botId: string | null) {
  const params = new URLSearchParams({ state });
  if (botId) params.set("bot", botId);
  return useQuery({
    queryKey: [...campaignsKey, state, botId],
    queryFn: ({ signal }) => api<CampaignList>(`/campaigns?${params}`, { signal }),
    refetchInterval: 15_000,
  });
}

export function useCampaign(id: string) {
  return useQuery({
    queryKey: [...campaignsKey, "detail", id],
    queryFn: ({ signal }) => api<CampaignDetail>(`/campaigns/${id}`, { signal }),
    refetchInterval: 10_000,
  });
}

/** Campaigns paused because a bot lost its admin rights: the sidebar's badge. */
export function useCampaignAttention(enabled = true) {
  return useQuery({
    queryKey: [...campaignsKey, "attention"],
    queryFn: ({ signal }) => api<{ count: number }>("/campaigns/attention", { signal }),
    enabled,
    refetchInterval: 30_000,
  });
}

export function useCampaignMutation<V, T = CampaignRow>(fn: (vars: V) => Promise<T>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: () => {
      client.invalidateQueries({ queryKey: campaignsKey });
      client.invalidateQueries({ queryKey: ["channels"] });
      client.invalidateQueries({ queryKey: ["overview"] });
    },
  });
}

const STATUS_LABELS: Copy<Record<CampaignStatus, string>> = {
  en: { scheduled: "Scheduled", running: "Running", paused: "Paused", finished: "Finished" },
  fa: { scheduled: "زمان‌بندی‌شده", running: "در حال اجرا", paused: "متوقف", finished: "تمام‌شده" },
};

/** A campaign's status: "Scheduled", "Running", "Paused", "Finished". */
export function campaignStatusLabel(status: CampaignStatus, lang: Lang = pageLang()) {
  return STATUS_LABELS[lang][status];
}

export const statusTones: Record<CampaignStatus, "blue" | "green" | "amber" | "neutral" | "rose"> = {
  scheduled: "blue",
  running: "green",
  paused: "amber",
  finished: "neutral",
};

const FINISH_LABELS: Copy<Record<FinishReason, string>> = {
  en: { target: "Target reached", endDate: "End date reached", stopped: "Ended early" },
  fa: { target: "به هدف رسید", endDate: "به تاریخ پایان رسید", stopped: "زودتر تمام شد" },
};

/** Why a campaign ended. */
export function finishLabel(reason: FinishReason, lang: Lang = pageLang()) {
  return FINISH_LABELS[lang][reason];
}

const PRIORITY_LABELS: Copy<Record<CampaignPriority, string>> = {
  en: { low: "Low", normal: "Normal", high: "High" },
  fa: { low: "کم", normal: "معمولی", high: "زیاد" },
};

/** A campaign's priority in the gate. */
export function priorityLabel(priority: CampaignPriority, lang: Lang = pageLang()) {
  return PRIORITY_LABELS[lang][priority];
}

export const currencies = ["USDT", "TRX", "USD", "TON", "IRT"] as const;

const VIA_LABELS: Copy<Record<string, string>> = {
  en: { link: "Through its invite link", gate: "While the gate asked", request: "By join request" },
  fa: { link: "با لینک دعوت خودش", gate: "وقتی قفل عضویت خواست", request: "با درخواست عضویت" },
};

/** How someone joined: through the campaign's link, while the gate asked, or by a join request. */
export function viaLabel(via: string, lang: Lang = pageLang()) {
  return VIA_LABELS[lang][via] ?? via;
}

/** "120 USDT", "4,500,000 IRT" (4,500,000 تومان on a Persian page). */
export function money(amount: number, currency: string, lang: Lang = pageLang()) {
  const digits = currency === "IRT" ? 0 : amount % 1 === 0 ? 0 : 2;
  const unit = lang === "fa" && currency === "IRT" ? "تومان" : currency;
  return `${amount.toLocaleString(LOCALE[lang], { minimumFractionDigits: digits, maximumFractionDigits: digits })} ${unit}`;
}

/** The status in a few words, with the reason when there is one. */
export function statusLine(c: Pick<CampaignRow, "status" | "pausedFor" | "finishedFor">, lang: Lang = pageLang()) {
  const fa = lang === "fa";
  if (c.status === "paused")
    return c.pausedFor === "lostRights" ? (fa ? "متوقف: ربات دسترسی‌اش را از دست داد" : "Paused: bot lost its rights") : fa ? "متوقف به دست شما" : "Paused by you";
  if (c.status === "finished") return c.finishedFor ? finishLabel(c.finishedFor, lang) : campaignStatusLabel("finished", lang);
  return campaignStatusLabel(c.status, lang);
}

/** How the campaign is doing against its pace: ahead, on pace, or behind (by how many joins). */
export function pace(c: Pick<CampaignRow, "expected" | "progress" | "status">, lang: Lang = pageLang()) {
  if (c.expected === null || c.status === "finished" || c.status === "scheduled") return null;
  const fa = lang === "fa";
  const gap = c.progress - c.expected;
  const slack = Math.max(2, Math.round(c.expected * 0.05));
  if (gap >= slack) return { tone: "green" as const, text: fa ? `${count(gap, lang)} جلوتر از برنامه` : `${count(gap, lang)} ahead of pace` };
  if (gap <= -slack) return { tone: "amber" as const, text: fa ? `${count(-gap, lang)} عقب‌تر از برنامه` : `${count(-gap, lang)} behind pace` };
  return { tone: "neutral" as const, text: fa ? "طبق برنامه" : "On pace" };
}
