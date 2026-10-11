"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, upload } from "./api";
import { count } from "./format";
import { digits, ltr, pageLang, type Copy, type Lang } from "./i18n";

export type BroadcastStatus = "draft" | "scheduled" | "sending" | "paused" | "done" | "cancelled";
export type BroadcastTab = "all" | "active" | "scheduled" | "drafts" | "done";
export type MediaKind = "photo" | "video" | "animation";

export interface Segment {
  joinedWithinDays?: number | null;
  activeWithinDays?: number | null;
  inactiveForDays?: number | null;
  sources?: string[] | null;
  languages?: string[] | null;
  contentIds?: string[] | null;
  premiumOnly?: boolean;
}

export interface BroadcastButton {
  text: string;
  url: string;
}

export interface BroadcastRow {
  id: string;
  name: string;
  status: BroadcastStatus;
  bots: { id: string; username: string; running: boolean }[];
  text: string | null;
  mediaKind: MediaKind | null;
  segment: Segment;
  audience: number;
  sent: number;
  failed: number;
  blocked: number;
  skipped: number;
  rate: number;
  scheduledAt: string | null;
  startedAt: string | null;
  pausedAt: string | null;
  finishedAt: string | null;
  problem: string | null;
  orderNumber: number | null;
  orderId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BroadcastDetail {
  broadcast: BroadcastRow;
  buttons: BroadcastButton[];
  protect: boolean;
  silent: boolean;
  media: { kind: MediaKind; contentType: string; fileName: string; bytes: number } | null;
  progress: { waiting: number; queued: number; sent: number; failed: number; blocked: number; skipped: number; cancelled: number };
  perBot: { botId: string; username: string; audience: number; sent: number }[];
}

export interface BroadcastInput {
  name: string;
  bots: string[];
  segment: Segment;
  text: string | null;
  buttons: BroadcastButton[];
  protect: boolean;
  silent: boolean;
  rate: number;
}

export const broadcastsKey = ["broadcasts"] as const;

export function useBroadcasts(tab: BroadcastTab, botId: string | null) {
  const params = new URLSearchParams({ status: tab });
  if (botId) params.set("bot", botId);
  return useQuery({
    queryKey: [...broadcastsKey, "list", tab, botId],
    queryFn: ({ signal }) => api<BroadcastRow[]>(`/broadcasts?${params}`, { signal }),
    placeholderData: keepPreviousData,
    // While one is going, its progress moves every second.
    refetchInterval: (query) => (query.state.data?.some((b) => b.status === "sending") ? 2_000 : 15_000),
  });
}

export function useBroadcast(id: string | null) {
  return useQuery({
    queryKey: [...broadcastsKey, "detail", id],
    queryFn: ({ signal }) => api<BroadcastDetail>(`/broadcasts/${id}`, { signal }),
    enabled: !!id,
    refetchInterval: (query) => {
      const status = query.state.data?.broadcast.status;
      return status === "sending" ? 1_500 : status === "paused" || status === "scheduled" ? 5_000 : false;
    },
  });
}

/** How many people a broadcast to these bots would reach, each once. */
export function useAudience(bots: string[], segment: Segment) {
  return useQuery({
    queryKey: [...broadcastsKey, "audience", bots, segment],
    queryFn: ({ signal }) =>
      api<{ count: number; perBot: { botId: string; count: number }[] }>("/broadcasts/audience", {
        method: "POST",
        body: { bots, segment },
        signal,
      }),
    enabled: bots.length > 0,
    placeholderData: keepPreviousData,
  });
}

export function useBroadcastMutation<V, T = BroadcastDetail>(fn: (vars: V) => Promise<T>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: () => client.invalidateQueries({ queryKey: broadcastsKey }),
  });
}

export const createBroadcast = (input: BroadcastInput) => api<BroadcastDetail>("/broadcasts", { method: "POST", body: input });
export const updateBroadcast = (id: string, input: BroadcastInput) =>
  api<BroadcastDetail>(`/broadcasts/${id}`, { method: "PUT", body: input });
export const sendBroadcast = (id: string, at: string | null) =>
  api<BroadcastDetail>(`/broadcasts/${id}/send`, { method: "POST", body: { at } });
export const broadcastAction = (id: string, action: "pause" | "resume" | "cancel" | "unschedule" | "duplicate") =>
  api<BroadcastDetail>(`/broadcasts/${id}/${action}`, { method: "POST" });
export const deleteBroadcast = (id: string) => api<void>(`/broadcasts/${id}`, { method: "DELETE" });
export const testBroadcast = (id: string, botId: string, userId: number) =>
  api<void>(`/broadcasts/${id}/test`, { method: "POST", body: { botId, userId } });
export const uploadMedia = (id: string, file: File) => {
  const form = new FormData();
  form.append("file", file);
  return upload<BroadcastDetail>(`/broadcasts/${id}/media`, form);
};
export const removeMedia = (id: string) => api<BroadcastDetail>(`/broadcasts/${id}/media`, { method: "DELETE" });

const STATUS_LABELS: Copy<Record<BroadcastStatus, string>> = {
  en: { draft: "Draft", scheduled: "Scheduled", sending: "Sending", paused: "Paused", done: "Sent", cancelled: "Cancelled" },
  fa: { draft: "پیش‌نویس", scheduled: "زمان‌بندی‌شده", sending: "در حال ارسال", paused: "متوقف", done: "ارسال‌شده", cancelled: "لغوشده" },
};

/** A broadcast's status in the page's language. */
export function broadcastStatusLabel(status: BroadcastStatus, lang: Lang = pageLang()) {
  return STATUS_LABELS[lang][status];
}

export const statusTones: Record<BroadcastStatus, "neutral" | "blue" | "green" | "amber" | "rose" | "outline"> = {
  draft: "outline",
  scheduled: "blue",
  sending: "green",
  paused: "amber",
  done: "neutral",
  cancelled: "rose",
};

const MEDIA_LABELS: Copy<Record<MediaKind, string>> = {
  en: { photo: "Picture", video: "Video", animation: "GIF" },
  fa: { photo: "تصویر", video: "ویدیو", animation: "GIF" },
};

export function mediaLabel(kind: MediaKind, lang: Lang = pageLang()) {
  return MEDIA_LABELS[lang][kind];
}

/** The name a preview puts in {first_name}: a Persian one when the message is in Persian, else an English one. */
export function sampleName(text: string | null | undefined) {
  return /[؀-ۿ]/.test(text ?? "") ? "سارا" : "Sara";
}

/** No filters: the broadcast goes to everyone. */
export function isEveryone(segment: Segment) {
  return (
    !segment.joinedWithinDays &&
    !segment.activeWithinDays &&
    !segment.inactiveForDays &&
    !segment.sources?.length &&
    !segment.languages?.length &&
    !segment.contentIds?.length &&
    !segment.premiumOnly
  );
}

/** The segment in a few words: "Everyone", or its filters ("همه"، "در 7 روز گذشته آمده‌اند"…). */
export function segmentLine(segment: Segment, contentTitles: Record<string, string> = {}, lang: Lang = pageLang()) {
  const parts: string[] = [];
  const n = (value: number) => digits(lang, value);
  if (lang === "fa") {
    if (segment.joinedWithinDays) parts.push(`در ${n(segment.joinedWithinDays)} روز گذشته آمده‌اند`);
    if (segment.activeWithinDays) parts.push(`در ${n(segment.activeWithinDays)} روز گذشته فعال بوده‌اند`);
    if (segment.inactiveForDays) parts.push(`بیش از ${n(segment.inactiveForDays)} روز است نیامده‌اند`);
    if (segment.sources?.length) parts.push(`از ${segment.sources.map((s) => (s ? ltr(s) : "لینک بدون برچسب")).join("، ")} آمده‌اند`);
    if (segment.languages?.length) parts.push(`زبانشان ${segment.languages.map(ltr).join("، ")} است`);
    if (segment.contentIds?.length)
      parts.push(
        segment.contentIds.length === 1
          ? `${contentTitles[segment.contentIds[0]] ?? "یک محتوا"} را گرفته‌اند`
          : `یکی از ${count(segment.contentIds.length, lang)} محتوا را گرفته‌اند`,
      );
    if (segment.premiumOnly) parts.push("تلگرام پریمیوم دارند");
    return parts.length === 0 ? "همه" : parts.join(" · ");
  }
  if (segment.joinedWithinDays) parts.push(`new in the last ${segment.joinedWithinDays} days`);
  if (segment.activeWithinDays) parts.push(`active in the last ${segment.activeWithinDays} days`);
  if (segment.inactiveForDays) parts.push(`away for ${segment.inactiveForDays}+ days`);
  if (segment.sources?.length)
    parts.push(`came from ${segment.sources.map((s) => (s ? s : "an untagged link")).join(", ")}`);
  if (segment.languages?.length) parts.push(`speaking ${segment.languages.join(", ")}`);
  if (segment.contentIds?.length)
    parts.push(
      `took ${segment.contentIds.length === 1 ? (contentTitles[segment.contentIds[0]] ?? "one piece of content") : `any of ${segment.contentIds.length} pieces of content`}`,
    );
  if (segment.premiumOnly) parts.push("Telegram Premium");
  return parts.length === 0 ? "Everyone" : parts.join(" · ");
}

/** Done, failed or blocked: everyone the broadcast is finished with. */
export function handled(b: Pick<BroadcastRow, "sent" | "failed" | "blocked" | "skipped">) {
  return b.sent + b.failed + b.blocked + b.skipped;
}
