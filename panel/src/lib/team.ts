"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import type { Role } from "./session";

export interface BotRef {
  id: string;
  username: string;
}

export interface Member {
  id: string;
  name: string;
  email: string;
  role: Role;
  /** Empty: every bot. */
  bots: BotRef[];
  twoStep: boolean;
  sessions: number;
  createdAt: string;
  lastSignInAt: string | null;
  lockedUntil: string | null;
  you: boolean;
  /** Whether the signed-in user may change them (the owner anyone else; an admin operators and viewers). */
  canChange: boolean;
}

export interface Invite {
  id: string;
  email: string;
  role: Role;
  bots: BotRef[];
  createdAt: string;
  expiresAt: string;
  invitedBy: string | null;
}

export interface Team {
  members: Member[];
  invites: Invite[];
}

export const teamKey = ["team"] as const;

export function useTeam() {
  return useQuery({ queryKey: teamKey, queryFn: ({ signal }) => api<Team>("/team", { signal }) });
}

/** The link someone opens to join: its token is shown once, when the invite is made. */
export function joinLink(token: string) {
  return `${window.location.origin}/join?token=${encodeURIComponent(token)}`;
}

export function useInvite() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { email: string; role: Role; bots: string[] }) =>
      api<{ invite: Invite; token: string }>("/team/invites", { method: "POST", body }),
    onSuccess: () => client.invalidateQueries({ queryKey: teamKey }),
  });
}

export function useTeamAction() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ path, method = "POST", body }: { path: string; method?: "POST" | "PUT" | "DELETE"; body?: unknown }) =>
      api<unknown>(`/team${path}`, { method, body }),
    onSuccess: () => client.invalidateQueries({ queryKey: teamKey }),
  });
}

export interface JoinInfo {
  email: string;
  role: Role;
  workspace: string;
  invitedBy: string | null;
}

export function useJoinInfo(token: string | null) {
  return useQuery({
    queryKey: ["join", token],
    queryFn: ({ signal }) => api<JoinInfo>(`/join/${encodeURIComponent(token!)}`, { signal }),
    enabled: !!token,
    retry: false,
    staleTime: Infinity,
  });
}

// The audit log.

export interface AuditEntry {
  id: number;
  at: string;
  userId: string | null;
  userName: string | null;
  userEmail: string | null;
  action: string;
  target: string | null;
  /** JSON, as it was written. */
  data: string | null;
  ip: string | null;
}

export interface AuditPage {
  entries: AuditEntry[];
  total: number;
  page: number;
  pageSize: number;
  groups: { group: string; count: number }[];
}

export interface AuditQuery {
  q: string;
  group: string;
  user: string;
  page: number;
}

function auditParams(query: Omit<AuditQuery, "page"> & { page?: number }) {
  const params = new URLSearchParams();
  if (query.q.trim()) params.set("q", query.q.trim());
  if (query.group) params.set("group", query.group);
  if (query.user) params.set("user", query.user);
  if (query.page && query.page > 1) params.set("page", String(query.page));
  return params.toString();
}

export function useAudit(query: AuditQuery) {
  return useQuery({
    queryKey: ["audit", query],
    queryFn: ({ signal }) => api<AuditPage>(`/audit?${auditParams(query)}`, { signal }),
    placeholderData: keepPreviousData,
  });
}

export function auditExportUrl(query: Omit<AuditQuery, "page">) {
  const params = auditParams(query);
  return `/api/audit/export${params ? `?${params}` : ""}`;
}

// Backups (deploy/backup.sh writes them; Settings → Backups reads them).

export interface BackupRun {
  at: string;
  ok: boolean;
  file: string | null;
  bytes: number | null;
  kept: number | null;
  keepDaily: number | null;
  keepWeekly: number | null;
  time: string | null;
  error: string | null;
}

export function useBackupStatus(enabled: boolean) {
  return useQuery({
    queryKey: ["backup"],
    queryFn: ({ signal }) => api<{ configured: boolean; last: BackupRun | null; late: boolean }>("/system/backup", { signal }),
    enabled,
    refetchInterval: 5 * 60_000,
  });
}
