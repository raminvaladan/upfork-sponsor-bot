"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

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
export function summarize(status: SystemStatus | undefined, failed: boolean) {
  if (failed) return { tone: "rose" as const, label: "API unreachable" };
  if (!status) return { tone: "neutral" as const, label: "Checking…" };
  if (!status.database.ok) return { tone: "rose" as const, label: "Database down" };
  if (!status.worker.ok) return { tone: "amber" as const, label: "Worker offline" };
  return { tone: "green" as const, label: "All systems normal" };
}
