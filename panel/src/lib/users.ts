"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import type { Money, PayCoin } from "./ad-shop";
import type { OrderStatus } from "./orders";

export type UserFilter = "all" | "new" | "active" | "blocked" | "banned";
export type UserSort = "new" | "seen" | "name";

export interface UserRow {
  botId: string;
  botUsername: string;
  userId: number;
  firstName: string;
  lastName: string | null;
  username: string | null;
  language: string | null;
  premium: boolean;
  firstSeenAt: string;
  lastSeenAt: string;
  /** The /start payload of their first visit. */
  firstSource: string | null;
  /** Its source tag, when it was a tagged content link. */
  source: string | null;
  starts: number;
  blockedAt: string | null;
  bannedAt: string | null;
}

export interface UsersPage {
  users: UserRow[];
  total: number;
  page: number;
  pageSize: number;
  counts: { all: number; new: number; active: number; blocked: number; banned: number };
}

export interface UserProfile {
  user: UserRow;
  banReason: string | null;
  bannedBy: string | null;
  numbers: {
    deliveries: number;
    contents: number;
    gatesPassed: number;
    channelJoins: number;
    sponsorJoins: number;
    activeDays: number;
    orders: number;
    /** What they paid, per coin. */
    paid: Money;
  };
  /** The last 30 workspace days, 1 where they used the bot. */
  activity: { day: string; count: number }[];
  content: { contentId: string; title: string; code: string | null; source: string | null; at: string; removed: boolean }[];
  channels: { channelId: string; title: string; username: string | null; at: string }[];
  campaigns: { campaignId: string; name: string; chatTitle: string; joinedAt: string; leftAt: string | null; via: string }[];
  orders: { id: string; number: number; cardName: string; status: OrderStatus; total: number; paid: number; createdAt: string; coin: PayCoin }[];
  otherBots: { botId: string; username: string; firstSeenAt: string; blockedAt: string | null; bannedAt: string | null }[];
}

export interface UserQuery {
  bot: string | null;
  q: string;
  filter: UserFilter;
  sort: UserSort;
  page: number;
}

export const usersKey = ["users"] as const;

export function useUsers(query: UserQuery) {
  const params = new URLSearchParams({ filter: query.filter, sort: query.sort, page: String(query.page) });
  if (query.bot) params.set("bot", query.bot);
  if (query.q.trim()) params.set("q", query.q.trim());
  return useQuery({
    queryKey: [...usersKey, "list", query],
    queryFn: ({ signal }) => api<UsersPage>(`/users?${params}`, { signal }),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });
}

export function useUserProfile(botId: string, userId: string) {
  return useQuery({
    queryKey: [...usersKey, "profile", botId, userId],
    queryFn: ({ signal }) => api<UserProfile>(`/users/${botId}/${userId}`, { signal }),
    refetchInterval: 30_000,
  });
}

export function useUserMutation<V>(fn: (vars: V) => Promise<unknown>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: () => client.invalidateQueries({ queryKey: usersKey }),
  });
}

export const banUser = (botId: string, userId: number, reason: string, everywhere: boolean) =>
  api<void>(`/users/${botId}/${userId}/ban`, { method: "POST", body: { reason, everywhere } });

export const unbanUser = (botId: string, userId: number, everywhere: boolean) =>
  api<void>(`/users/${botId}/${userId}/unban`, { method: "POST", body: { everywhere } });

export const messageUser = (botId: string, userId: number, text: string) =>
  api<void>(`/users/${botId}/${userId}/message`, { method: "POST", body: { text } });

export function displayName(u: Pick<UserRow, "firstName" | "lastName">) {
  return u.lastName ? `${u.firstName} ${u.lastName}` : u.firstName;
}

export function profilePath(u: Pick<UserRow, "botId" | "userId">) {
  return `/users/${u.botId}/${u.userId}`;
}
