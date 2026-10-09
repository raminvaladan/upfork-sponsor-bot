"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";

export type ChannelHealth = "ready" | "notAdmin" | "noJoinLink" | "gone";
export type GateOrder = "inOrder" | "spread" | "random";
export type RegateMode = "off" | "remind" | "remove";

export interface ChannelRow {
  id: string;
  botId: string;
  botUsername: string;
  chatId: number;
  type: "channel" | "supergroup" | string;
  title: string;
  username: string | null;
  memberCount: number | null;
  hasPhoto: boolean;
  botStatus: string;
  canInviteUsers: boolean;
  canPostMessages: boolean;
  canDeleteMessages: boolean;
  health: ChannelHealth;
  healthDetail: string | null;
  joinUrl: string | null;
  inviteLink: string | null;
  customJoinUrl: string | null;
  buttonText: string | null;
  inGate: boolean;
  pinned: boolean;
  position: number;
  addedAt: string;
  checkedAt: string;
  joinsToday: number;
  joinsWeek: number;
  joinsTotal: number;
  shownWeek: number;
}

export interface AvailableChat {
  botId: string;
  botUsername: string;
  chatId: number;
  type: string;
  title: string | null;
  username: string | null;
  isAdmin: boolean;
  canInviteUsers: boolean;
}

export interface ChannelList {
  channels: ChannelRow[];
  available: AvailableChat[];
}

export interface BotCheck {
  botId: string;
  botUsername: string;
  status: string | null;
  canInviteUsers: boolean;
  canPostMessages: boolean;
  canDeleteMessages: boolean;
  health: ChannelHealth;
  problem: string | null;
  channelId: string | null;
}

export interface Inspection {
  chatId: number;
  type: string;
  title: string;
  username: string | null;
  memberCount: number | null;
  bots: BotCheck[];
}

export interface GateSettings {
  gateOn: boolean;
  perVisit: number | null;
  order: GateOrder;
  regate: RegateMode;
  regateHours: number;
}

export interface TextRow {
  key: string;
  name: string;
  hint: string;
  format: "html" | "plain";
  limit: number;
  default: string;
  value: string;
  custom: boolean;
  variables: { name: string; hint: string }[];
}

export interface ClaimStatus {
  opened: boolean;
  expired: boolean;
  chatId: number | null;
  title: string | null;
  username: string | null;
  type: string | null;
}

export const channelsKey = ["channels"] as const;

export function useChannels(botId: string | null) {
  return useQuery({
    queryKey: [...channelsKey, botId],
    queryFn: ({ signal }) => api<ChannelList>(botId ? `/channels?bot=${botId}` : "/channels", { signal }),
    refetchInterval: 15_000,
  });
}

export function useChannel(id: string | null) {
  return useQuery({
    queryKey: [...channelsKey, "detail", id],
    queryFn: ({ signal }) => api<{ channel: ChannelRow; joinsByDay: { day: string; count: number }[] }>(`/channels/${id}`, { signal }),
    enabled: !!id,
  });
}

export function useGateSettings(botId: string | null) {
  return useQuery({
    queryKey: ["bots", botId, "gate"],
    queryFn: ({ signal }) => api<GateSettings>(`/bots/${botId}/gate`, { signal }),
    enabled: !!botId,
  });
}

export function useTexts(botId: string | null) {
  return useQuery({
    queryKey: ["bots", botId, "texts"],
    queryFn: ({ signal }) => api<TextRow[]>(`/bots/${botId}/texts`, { signal }),
    enabled: !!botId,
  });
}

/** Runs a change and refreshes everything that shows channels or the gate. */
export function useGateMutation<V, T = unknown>(fn: (vars: V) => Promise<T>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: () => {
      client.invalidateQueries({ queryKey: channelsKey });
      client.invalidateQueries({ queryKey: ["overview"] });
    },
  });
}

export const healthLabels: Record<ChannelHealth, string> = {
  ready: "In the gate",
  notAdmin: "Bot isn’t an admin",
  noJoinLink: "No join link",
  gone: "Can’t be reached",
};

export const healthTones: Record<ChannelHealth, "green" | "amber" | "rose"> = {
  ready: "green",
  notAdmin: "rose",
  noJoinLink: "amber",
  gone: "rose",
};

/** What the owner should do about a channel that isn't ready, in one sentence. */
export function healthAdvice(channel: Pick<ChannelRow, "health" | "botUsername" | "username" | "type">) {
  const where = channel.type === "channel" ? "channel" : "group";
  switch (channel.health) {
    case "notAdmin":
      return `Make @${channel.botUsername} an admin of the ${where}, with “Invite users via link” on. It joins the gate the moment Telegram says so.`;
    case "noJoinLink":
      return `It’s private and @${channel.botUsername} may not make invite links. Turn on “Invite users via link” for it, or give a join link below.`;
    case "gone":
      return `Telegram doesn’t show this ${where} to @${channel.botUsername} any more. It may have been deleted, or the bot was removed.`;
    default:
      return null;
  }
}

export const orderLabels: Record<GateOrder, { label: string; hint: string }> = {
  inOrder: { label: "In order", hint: "The first ones in the list, for everyone." },
  spread: { label: "Spread", hint: "Each visitor gets their own steady share; every channel is shown equally often." },
  random: { label: "Random", hint: "A fresh pick on every visit." },
};
