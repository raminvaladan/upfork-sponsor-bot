"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, upload } from "./api";
import { pageLang, type Copy, type Lang } from "./i18n";

export type PostStatus = "scheduled" | "sending" | "posted" | "failed" | "cancelled";
export type PostTab = "all" | "scheduled" | "posted" | "failed";

export interface ChannelPost {
  id: string;
  botId: string;
  botUsername: string;
  channelId: string;
  chatTitle: string;
  chatUsername: string | null;
  contentId: string;
  contentTitle: string;
  contentCode: string | null;
  text: string;
  buttonText: string;
  source: string | null;
  watchLink: string;
  pin: boolean;
  silent: boolean;
  hasCover: boolean;
  postAt: string;
  status: PostStatus;
  postedAt: string | null;
  link: string | null;
  problem: string | null;
  createdAt: string;
}

export interface PostTarget {
  id: string;
  botId: string;
  title: string;
  username: string | null;
  hasPhoto: boolean;
  canPost: boolean;
  canPin: boolean;
  problem: string | null;
  memberCount: number | null;
}

export interface PostInput {
  contentId: string;
  channelId: string;
  text: string;
  buttonText: string;
  source: string | null;
  pin: boolean;
  silent: boolean;
  postAt: string | null;
}

export const postsKey = ["channel-posts"] as const;

export function useChannelPosts(tab: PostTab, botId: string | null) {
  const params = new URLSearchParams({ status: tab });
  if (botId) params.set("bot", botId);
  return useQuery({
    queryKey: [...postsKey, "list", tab, botId],
    queryFn: ({ signal }) => api<ChannelPost[]>(`/channel-posts?${params}`, { signal }),
    placeholderData: keepPreviousData,
    refetchInterval: (query) => (query.state.data?.some((p) => p.status === "sending" || p.status === "scheduled") ? 5_000 : 30_000),
  });
}

export function usePostTargets(botId: string | null) {
  return useQuery({
    queryKey: [...postsKey, "targets", botId],
    queryFn: ({ signal }) => api<PostTarget[]>(`/channel-posts/targets?bot=${botId}`, { signal }),
    enabled: !!botId,
  });
}

export function usePostMutation<V, T = ChannelPost>(fn: (vars: V) => Promise<T>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: () => client.invalidateQueries({ queryKey: postsKey }),
  });
}

export const createPost = (input: PostInput, cover: File | null) => {
  const form = new FormData();
  form.append("data", JSON.stringify(input));
  if (cover) form.append("cover", cover);
  return upload<ChannelPost>("/channel-posts", form);
};
export const updatePost = (id: string, input: PostInput) => api<ChannelPost>(`/channel-posts/${id}`, { method: "PUT", body: input });
export const cancelPost = (id: string) => api<ChannelPost>(`/channel-posts/${id}/cancel`, { method: "POST" });
export const deletePost = (id: string) => api<void>(`/channel-posts/${id}`, { method: "DELETE" });

const POST_STATUS_LABELS: Copy<Record<PostStatus, string>> = {
  en: { scheduled: "Scheduled", sending: "Going up", posted: "Posted", failed: "Failed", cancelled: "Cancelled" },
  fa: { scheduled: "زمان‌بندی‌شده", sending: "در حال انتشار", posted: "منتشرشده", failed: "ناموفق", cancelled: "لغوشده" },
};

/** A channel post's status in the page's language. */
export function postStatusLabel(status: PostStatus, lang: Lang = pageLang()) {
  return POST_STATUS_LABELS[lang][status];
}

export const postStatusTones: Record<PostStatus, "blue" | "green" | "amber" | "rose" | "neutral"> = {
  scheduled: "blue",
  sending: "amber",
  posted: "green",
  failed: "rose",
  cancelled: "neutral",
};

/** A source tag from a channel: its username, or its title made tag-safe. */
export function tagFor(username: string | null, title: string) {
  const raw = (username ?? title).replace(/[^A-Za-z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
  return raw.length === 0 ? "post" : raw.slice(0, 32);
}

/** Under a post's title: where the button leads, in the bot's language (as UploadDesk says it). */
export function watchHint(botUsername: string, botLang: Lang = "en") {
  return botLang === "fa" ? `روی «مشاهده» بزنید تا آن را از @${botUsername} بگیرید.` : `Tap Watch to get it from @${botUsername}.`;
}

/** The post a content gets by default: its title, and where the button leads. */
export function defaultPostText(title: string, botUsername: string, botLang: Lang = "en") {
  const escaped = title.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return `<b>${escaped}</b>\n\n${watchHint(botUsername, botLang)}`;
}

/** The Watch button's default words, in the bot's language. */
export function watchLabel(botLang: Lang = "en") {
  return botLang === "fa" ? "▶️ مشاهده" : "▶️ Watch";
}
