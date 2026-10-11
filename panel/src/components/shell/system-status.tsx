"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { pageLang, type Lang } from "@/lib/i18n";

export interface SystemStatus {
  version: string;
  role: string;
  serverTime: string;
  database: { ok: boolean; latencyMs: number | null };
  worker: { ok: boolean; lastSeen: string | null; machine: string | null };
}

export function useSystemStatus() {
  return useQuery({
    queryKey: ["system-status"],
    queryFn: ({ signal }) => api<SystemStatus>("/system/status", { signal }),
    refetchInterval: 30_000,
  });
}

/** One verdict for the top bar: all good, or the first thing that isn't. */
export function summarize(status: SystemStatus | undefined, failed: boolean, lang: Lang = pageLang()) {
  const fa = lang === "fa";
  if (failed) return { tone: "rose" as const, label: fa ? "API در دسترس نیست" : "API unreachable" };
  if (!status) return { tone: "neutral" as const, label: fa ? "در حال بررسی…" : "Checking…" };
  if (!status.database.ok) return { tone: "rose" as const, label: fa ? "دیتابیس از کار افتاده" : "Database down" };
  if (!status.worker.ok) return { tone: "amber" as const, label: fa ? "ورکر آفلاین است" : "Worker offline" };
  return { tone: "green" as const, label: fa ? "همه‌چیز عادی است" : "All systems normal" };
}
