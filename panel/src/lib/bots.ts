"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { pageLang, type Copy, type Lang } from "./i18n";

export type BotMode = "webhook" | "polling";
export type BotStatus = "active" | "paused" | "tokenInvalid";

export interface BotSummary {
  id: string;
  telegramId: number;
  username: string;
  name: string;
  mode: BotMode;
  /** The language the bot speaks in Telegram: its default texts, dates and menu. */
  language: Lang;
  status: BotStatus;
  statusDetail: string | null;
  tokenHint: string;
  hasPhoto: boolean;
  users: number;
  newToday: number;
  blocked: number;
  lastUpdateAt: string | null;
  createdAt: string;
}

export interface BotList {
  bots: BotSummary[];
  webhookAvailable: boolean;
  fakeTelegram: boolean;
}

export interface BotDetail {
  bot: BotSummary;
  webhookUrl: string | null;
  webhookAvailable: boolean;
  queue: { inboxPending: number; inboxDead: number; outboxPending: number; outboxFailed: number; sentToday: number };
  recentUsers: {
    userId: number;
    name: string;
    username: string | null;
    firstSource: string | null;
    firstSeenAt: string;
    lastSeenAt: string;
    blocked: boolean;
  }[];
  chats: {
    chatId: number;
    type: string;
    title: string | null;
    username: string | null;
    botStatus: string;
    canInviteUsers: boolean;
    canPostMessages: boolean;
    updatedAt: string;
  }[];
}

export interface BotHealthReport {
  checkedAt: string;
  reachable: boolean;
  error: string | null;
  webhook: {
    url: string;
    matches: boolean;
    pendingUpdateCount: number;
    lastErrorAt: string | null;
    lastErrorMessage: string | null;
    ipAddress: string | null;
  } | null;
  sender: { worker: string; expiresAt: string; alive: boolean } | null;
  poller: { worker: string; expiresAt: string; alive: boolean } | null;
}

export interface Inspected {
  telegramId: number;
  username: string;
  name: string;
  alreadyConnected: boolean;
}

export const botsKey = ["bots"] as const;
export const botKey = (id: string) => ["bots", id] as const;

export function useBots() {
  return useQuery({
    queryKey: botsKey,
    queryFn: ({ signal }) => api<BotList>("/bots", { signal }),
    refetchInterval: 15_000,
  });
}

export function useBot(id: string) {
  return useQuery({
    queryKey: botKey(id),
    queryFn: ({ signal }) => api<BotDetail>(`/bots/${id}`, { signal }),
    refetchInterval: 5_000,
  });
}

export function useBotHealth(id: string, enabled = true) {
  return useQuery({
    queryKey: [...botKey(id), "health"],
    queryFn: ({ signal }) => api<BotHealthReport>(`/bots/${id}/health`, { signal }),
    refetchInterval: 30_000,
    enabled,
  });
}

/** Runs an action on a bot and refreshes everything that shows bots. */
export function useBotAction<T = BotSummary, V = void>(fn: (vars: V) => Promise<T>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: () => {
      client.invalidateQueries({ queryKey: botsKey });
      client.invalidateQueries({ queryKey: ["overview"] });
    },
  });
}

/** A bot's language named in the panel's: "Persian" on an English page, «فارسی» on a Persian one. */
const BOT_LANG_NAMES: Copy<Record<Lang, string>> = {
  en: { en: "English", fa: "Persian" },
  fa: { en: "انگلیسی", fa: "فارسی" },
};

export function botLangName(language: Lang, lang: Lang = pageLang()) {
  return BOT_LANG_NAMES[lang][language];
}

const MODE_LABELS: Copy<Record<BotMode, string>> = {
  en: { webhook: "Webhook", polling: "Long polling" },
  fa: { webhook: "وب‌هوک", polling: "لانگ‌پولینگ" },
};

const STATUS_LABELS: Copy<Record<BotStatus, string>> = {
  en: { active: "Running", paused: "Paused", tokenInvalid: "Token refused" },
  fa: { active: "در حال اجرا", paused: "متوقف", tokenInvalid: "توکن رد شد" },
};

/** How Telegram reaches a bot: "Webhook", "Long polling". */
export function modeLabel(mode: BotMode, lang: Lang = pageLang()) {
  return MODE_LABELS[lang][mode];
}

/** A bot's state: "Running", "Paused", "Token refused". */
export function statusLabel(status: BotStatus, lang: Lang = pageLang()) {
  return STATUS_LABELS[lang][status];
}

export const statusTones: Record<BotStatus, "green" | "amber" | "rose"> = {
  active: "green",
  paused: "amber",
  tokenInvalid: "rose",
};

/** Same shape check as the server: digits, a colon, then 30–64 of A-Z a-z 0-9 _ -. */
export function isTokenShaped(token: string) {
  return /^\d{5,16}:[A-Za-z0-9_-]{30,64}$/.test(token.trim());
}

/** A made-up token for the simulated Telegram (development servers only). */
export function demoToken() {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";
  const id = String(Math.floor(1_000_000_000 + Math.random() * 8_000_000_000));
  let secret = "AA";
  for (let i = 0; i < 33; i++) secret += alphabet[Math.floor(Math.random() * alphabet.length)];
  return `${id}:${secret}`;
}
