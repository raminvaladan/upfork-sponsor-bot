"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { pageLang, type Lang } from "./i18n";
import { meKey } from "./session";

export interface PanelSession {
  id: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  persistent: boolean;
  ip: string | null;
  userAgent: string | null;
  current: boolean;
}

export const sessionsKey = ["account", "sessions"] as const;
export const twoStepKey = ["account", "two-step"] as const;

export function useSessions() {
  return useQuery({ queryKey: sessionsKey, queryFn: ({ signal }) => api<PanelSession[]>("/account/sessions", { signal }) });
}

export function useEndSession() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      if (id === "others") await api<{ ended: number }>("/account/sessions/sign-out-others", { method: "POST" });
      else await api<void>(`/account/sessions/${id}`, { method: "DELETE" });
    },
    onSuccess: () => client.invalidateQueries({ queryKey: sessionsKey }),
  });
}

export interface TwoStepStatus {
  enabled: boolean;
  enabledAt: string | null;
  recoveryLeft: number;
}

export function useTwoStep() {
  return useQuery({ queryKey: twoStepKey, queryFn: ({ signal }) => api<TwoStepStatus>("/account/two-step", { signal }) });
}

/** After two-step sign-in goes on or off: the status, Me's flag, and the sessions (turning it on ends the others). */
export function useTwoStepRefresh() {
  const client = useQueryClient();
  return () => {
    client.invalidateQueries({ queryKey: twoStepKey });
    client.invalidateQueries({ queryKey: meKey });
    client.invalidateQueries({ queryKey: sessionsKey });
  };
}

/** "Chrome on Windows" (Chrome روی Windows) from a user agent: enough to recognise a device, nothing more. */
export function deviceName(userAgent: string | null, lang: Lang = pageLang()) {
  const fa = lang === "fa";
  if (!userAgent) return fa ? "دستگاه ناشناس" : "Unknown device";
  const ua = userAgent;
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Chrome\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : /curl|HttpClient|python|okhttp/i.test(ua)
              ? fa
                ? "یک اسکریپت"
                : "A script"
              : fa
                ? "یک مرورگر"
                : "A browser";
  const system = /iPhone|iPad/.test(ua)
    ? "iOS"
    : /Android/.test(ua)
      ? "Android"
      : /Windows/.test(ua)
        ? "Windows"
        : /Mac OS X|Macintosh/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : null;
  return system ? `${browser} ${fa ? "روی" : "on"} ${system}` : browser;
}
