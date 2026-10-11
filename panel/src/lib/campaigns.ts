"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { LOCALE, pageLang, type Lang } from "./i18n";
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

export const statusLabels: Record<CampaignStatus, string> = {
  scheduled: "Scheduled",
  running: "Running",
  paused: "Paused",
  finished: "Finished",
};

export const statusTones: Record<CampaignStatus, "blue" | "green" | "amber" | "neutral" | "rose"> = {
  scheduled: "blue",
  running: "green",
  paused: "amber",
  finished: "neutral",
};

export const finishLabels: Record<FinishReason, string> = {
  target: "Target reached",
  endDate: "End date reached",
  stopped: "Ended early",
};

export const priorityLabels: Record<CampaignPriority, string> = { low: "Low", normal: "Normal", high: "High" };

export const currencies = ["USDT", "USD", "TON", "IRT"] as const;

export const viaLabels: Record<string, string> = {
  link: "Through its invite link",
  gate: "While the gate asked",
  request: "By join request",
};

/** "120 USDT", "4,500,000 IRT" (۴٬۵۰۰٬۰۰۰ تومان on a Persian page). */
export function money(amount: number, currency: string, lang: Lang = pageLang()) {
  const digits = currency === "IRT" ? 0 : amount % 1 === 0 ? 0 : 2;
  const unit = lang === "fa" && currency === "IRT" ? "تومان" : currency;
  return `${amount.toLocaleString(LOCALE[lang], { minimumFractionDigits: digits, maximumFractionDigits: digits })} ${unit}`;
}

/** The status in a few words, with the reason when there is one. */
export function statusLine(c: Pick<CampaignRow, "status" | "pausedFor" | "finishedFor">) {
  if (c.status === "paused") return c.pausedFor === "lostRights" ? "Paused: bot lost its rights" : "Paused by you";
  if (c.status === "finished") return c.finishedFor ? finishLabels[c.finishedFor] : "Finished";
  return statusLabels[c.status];
}

/** How the campaign is doing against its pace: ahead, on pace, or behind (by how many joins). */
export function pace(c: Pick<CampaignRow, "expected" | "progress" | "status">) {
  if (c.expected === null || c.status === "finished" || c.status === "scheduled") return null;
  const gap = c.progress - c.expected;
  const slack = Math.max(2, Math.round(c.expected * 0.05));
  if (gap >= slack) return { tone: "green" as const, text: `${gap.toLocaleString("en-US")} ahead of pace` };
  if (gap <= -slack) return { tone: "amber" as const, text: `${(-gap).toLocaleString("en-US")} behind pace` };
  return { tone: "neutral" as const, text: "On pace" };
}
