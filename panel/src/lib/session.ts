"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { api, ApiError } from "./api";
import { pageLang, type Copy, type Lang } from "./i18n";

export type Role = "owner" | "admin" | "operator" | "viewer";

export interface Workspace {
  name: string;
  timeZone: string;
}

/**
 * What the signed-in user may do, worked out by the server: run everything (manage), handle content, orders and channel
 * posts (operate), see more than the Overview and Statistics (staff), and change workspace-wide things such as the
 * team, the audit log, the ad shop and payments (everything: an owner or admin without bot limits).
 */
export interface Permissions {
  manage: boolean;
  operate: boolean;
  staff: boolean;
  everything: boolean;
}

export interface Me {
  user: {
    id: string;
    name: string;
    email: string;
    role: Role;
    /** The bots this member is limited to; empty for all of them. */
    bots: string[];
    twoStep: boolean;
    can: Permissions;
  };
  workspace: Workspace;
}

const nothing: Permissions = { manage: false, operate: false, staff: false, everything: false };

/** What the signed-in user may do; nothing while it loads. */
export function useCan(): Permissions {
  const { data } = useMe();
  return data?.user.can ?? nothing;
}

export const meKey = ["me"] as const;

/** Who is signed in. Resolves to null (not an error) when nobody is. */
export function useMe() {
  return useQuery({
    queryKey: meKey,
    queryFn: async ({ signal }) => {
      try {
        return await api<Me>("/auth/me", { signal });
      } catch (error) {
        if (error instanceof ApiError && error.isUnauthenticated) return null;
        throw error;
      }
    },
    staleTime: 60_000,
    retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
  });
}

/** A public demo's shared account, and how often its data goes back to the start (the API's Demo settings). */
export interface DemoInfo {
  email: string;
  password: string;
  resetMinutes: number;
}

export function useSetupStatus(enabled = true) {
  return useQuery({
    queryKey: ["setup"],
    queryFn: ({ signal }) => api<{ needsSetup: boolean; needsCode?: boolean; demo?: DemoInfo | null }>("/setup", { signal }),
    enabled,
    staleTime: 10_000,
  });
}

export function useSignOut() {
  const client = useQueryClient();
  const router = useRouter();
  return useMutation({
    mutationFn: () => api<void>("/auth/sign-out", { method: "POST" }),
    onSettled: () => {
      client.clear();
      router.replace("/sign-in");
    },
  });
}

const ROLE_LABELS: Copy<Record<Role, string>> = {
  en: { owner: "Owner", admin: "Admin", operator: "Operator", viewer: "Viewer" },
  fa: { owner: "مالک", admin: "مدیر", operator: "اپراتور", viewer: "بیننده" },
};

const ROLE_DESCRIPTIONS: Copy<Record<Role, string>> = {
  en: {
    owner: "Everything, including the team and its admins.",
    admin: "Everything except managing other admins.",
    operator: "Content, channel posts and orders. No users, broadcasts or settings.",
    viewer: "The Overview and Statistics, nothing else.",
  },
  fa: {
    owner: "همه‌چیز، از جمله تیم و مدیرانش.",
    admin: "همه‌چیز به جز مدیریت مدیران دیگر.",
    operator: "محتوا، پست‌های کانال و سفارش‌ها. بدون کاربران، ارسال همگانی و تنظیمات.",
    viewer: "فقط نمای کلی و آمار.",
  },
};

/** A role's name: "Owner" (مالک). */
export function roleLabel(role: Role, lang: Lang = pageLang()) {
  return ROLE_LABELS[lang][role];
}

/** What a role can do, in a sentence. */
export function roleDescription(role: Role, lang: Lang = pageLang()) {
  return ROLE_DESCRIPTIONS[lang][role];
}
