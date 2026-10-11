"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { digits, pageLang, type Copy, type Lang } from "./i18n";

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

/** Each kind of item, one and many: Persian keeps the noun as it is after a number. */
const KIND_LABELS: Copy<Record<string, [one: string, many: string]>> = {
  en: {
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
  },
  fa: {
    video: ["ویدیو", "ویدیو"],
    photo: ["عکس", "عکس"],
    document: ["فایل", "فایل"],
    audio: ["فایل صوتی", "فایل صوتی"],
    voice: ["پیام صوتی", "پیام صوتی"],
    animation: ["گیف", "گیف"],
    video_note: ["پیام ویدیویی", "پیام ویدیویی"],
    sticker: ["استیکر", "استیکر"],
    text: ["متن", "متن"],
    mixed: ["مورد", "مورد"],
  },
};

/** "3 videos" (۳ ویدیو). */
export function itemsLabel(kind: string, count: number, lang: Lang = pageLang()) {
  const [one, many] = KIND_LABELS[lang][kind] ?? KIND_LABELS[lang].mixed;
  return `${digits(lang, count)} ${count === 1 ? one : many}`;
}

/** One item's kind, as a name: "Video", "Voice message" (ویدیو). */
export function kindName(kind: string, lang: Lang = pageLang()) {
  const one = (KIND_LABELS[lang][kind] ?? KIND_LABELS[lang].mixed)[0];
  return one.charAt(0).toUpperCase() + one.slice(1);
}

const BYTE_UNITS: Copy<string[]> = {
  en: ["B", "KB", "MB", "GB", "TB"],
  fa: ["بایت", "کیلوبایت", "مگابایت", "گیگابایت", "ترابایت"],
};

export function bytes(n: number, lang: Lang = pageLang()) {
  if (!n) return "";
  const units = BYTE_UNITS[lang];
  let value = n;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return digits(lang, `${value >= 100 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`);
}

export function clockDuration(seconds: number, lang: Lang = pageLang()) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return digits(lang, h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`);
}

/** "30 min", "1 h 30 min", "2 days" — compact, for badges ("۳۰ دقیقه", "۱ ساعت و ۳۰ دقیقه", "۲ روز"). */
export function shortDuration(seconds: number, lang: Lang = pageLang()) {
  const fa = lang === "fa";
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  let text: string;
  if (seconds < 3600) text = fa ? `${Math.round(seconds / 60)} دقیقه` : `${Math.round(seconds / 60)} min`;
  else if (h >= 24 && m === 0 && h % 24 === 0) text = fa ? `${h / 24} روز` : h === 24 ? "1 day" : `${h / 24} days`;
  else if (fa) text = m ? `${h} ساعت و ${m} دقیقه` : `${h} ساعت`;
  else text = m ? `${h} h ${m} min` : `${h} h`;
  return digits(lang, text);
}

/** The longest timed view, as the server allows it: Telegram lets a bot delete its messages for 48 hours. */
export const maxViewSeconds = 47 * 3600;
