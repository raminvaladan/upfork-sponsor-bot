"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";

export type ViewMode = "stays" | "timed";

export interface ContentRow {
  id: string;
  botId: string;
  botUsername: string;
  code: string;
  link: string;
  title: string;
  category: string | null;
  kind: string;
  itemCount: number;
  totalBytes: number;
  viewMode: ViewMode;
  viewSeconds: number | null;
  protect: boolean;
  gated: boolean;
  active: boolean;
  expiresAt: string | null;
  available: boolean;
  createdAt: string;
  deliveries: number;
  lastDeliveredAt: string | null;
}

export interface ContentPage {
  items: ContentRow[];
  total: number;
  page: number;
  pageSize: number;
  categories: string[];
}

export interface ContentDetail {
  content: ContentRow;
  items: { position: number; kind: string; fileName: string | null; mimeType: string | null; fileSize: number | null; duration: number | null; text: string | null; inAlbum: boolean }[];
  uploadedByName: string | null;
  uploadedByUsername: string | null;
  deliveriesToday: number;
  timedPending: number;
  deliveriesByDay: { day: string; count: number }[];
  sources: { source: string; count: number }[];
}

export interface ContentFilters {
  bot: string | null;
  q: string;
  category: string | null;
  state: "all" | "on" | "off" | "timed";
  page: number;
}

export function useContentPage(filters: ContentFilters) {
  const params = new URLSearchParams();
  if (filters.bot) params.set("bot", filters.bot);
  if (filters.q.trim()) params.set("q", filters.q.trim());
  if (filters.category) params.set("category", filters.category);
  if (filters.state !== "all") params.set("state", filters.state);
  if (filters.page > 1) params.set("page", String(filters.page));
  const query = params.toString();
  return useQuery({
    queryKey: ["content", query],
    queryFn: ({ signal }) => api<ContentPage>(`/content${query ? `?${query}` : ""}`, { signal }),
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
  });
}

export function useContentDetail(id: string) {
  return useQuery({
    queryKey: ["content", "detail", id],
    queryFn: ({ signal }) => api<ContentDetail>(`/content/${id}`, { signal }),
    refetchInterval: 10_000,
  });
}

export function useContentMutation<V, T = ContentRow>(fn: (vars: V) => Promise<T>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: () => {
      client.invalidateQueries({ queryKey: ["content"] });
      client.invalidateQueries({ queryKey: ["overview"] });
    },
  });
}

export interface Uploader {
  userId: number;
  name: string;
  username: string | null;
  addedAt: string;
}

export function useUploaders(botId: string) {
  return useQuery({
    queryKey: ["bots", botId, "uploaders"],
    queryFn: ({ signal }) => api<Uploader[]>(`/bots/${botId}/uploaders`, { signal }),
  });
}

export const kindLabels: Record<string, [one: string, many: string]> = {
  video: ["video", "videos"],
  photo: ["photo", "photos"],
  document: ["file", "files"],
  audio: ["audio file", "audio files"],
  voice: ["voice message", "voice messages"],
  animation: ["GIF", "GIFs"],
  video_note: ["video note", "video notes"],
  sticker: ["sticker", "stickers"],
  text: ["text", "texts"],
  mixed: ["item", "items"],
};

export function itemsLabel(kind: string, count: number) {
  const [one, many] = kindLabels[kind] ?? ["item", "items"];
  return `${count} ${count === 1 ? one : many}`;
}

export function bytes(n: number) {
  if (!n) return "";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = n;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value >= 100 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

export function clockDuration(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

/** "30 min", "1 h 30 min", "2 days" — compact, for badges. */
export function shortDuration(seconds: number) {
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`;
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  if (h >= 24 && m === 0 && h % 24 === 0) return h === 24 ? "1 day" : `${h / 24} days`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** The longest timed view, as the server allows it: Telegram lets a bot delete its messages for 48 hours. */
export const maxViewSeconds = 47 * 3600;
