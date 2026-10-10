"use client";

import { ChevronLeft, ChevronRight, ScrollText, Search } from "lucide-react";
import * as React from "react";
import { PageHeader, PageSection } from "@/components/shell/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar, EmptyState } from "@/components/ui/data";
import { ExportButton } from "@/components/ui/export-button";
import { Input } from "@/components/ui/input";
import { Corners } from "@/components/ui/marks";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TD, TH, THead, TRow } from "@/components/ui/table";
import { count, relativeTime } from "@/lib/format";
import { useMe } from "@/lib/session";
import { auditExportUrl, useAudit, useTeam, type AuditEntry, type AuditQuery } from "@/lib/team";
import { dateTime } from "@/lib/time";
import { cn } from "@/lib/utils";

const groupLabels: Record<string, string> = {
  account: "Accounts",
  adshop: "Ad shop",
  auth: "Sign-ins",
  bot: "Bots",
  broadcast: "Broadcasts",
  campaign: "Campaigns",
  channel: "Channels",
  "channel-post": "Channel posts",
  content: "Content",
  export: "Exports",
  gate: "Gate",
  setup: "Setup",
  team: "Team",
  uploader: "Uploaders",
  user: "Users",
  workspace: "Workspace",
};

function groupLabel(group: string) {
  return groupLabels[group] ?? group.charAt(0).toUpperCase() + group.slice(1);
}

/** The details as "key: value" pairs on one line; the full JSON is in the tooltip. */
function details(data: string | null) {
  if (!data) return null;
  try {
    const value = JSON.parse(data) as unknown;
    if (value && typeof value === "object" && !Array.isArray(value))
      return Object.entries(value as Record<string, unknown>)
        .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`)
        .join(" · ");
    return JSON.stringify(value);
  } catch {
    return data;
  }
}

function tone(action: string): "rose" | "amber" | "green" | "neutral" {
  if (/delete|remove|ban\b|failed|reset|withdrawn/.test(action)) return "rose";
  if (/two-step|password|sign-out|signed-out|session/.test(action)) return "amber";
  if (/create|add|joined|connect|invite$|complete/.test(action)) return "green";
  return "neutral";
}

function Row({ entry, timeZone, now }: { entry: AuditEntry; timeZone: string; now: number }) {
  const text = details(entry.data);
  return (
    <TRow>
      <TD className="text-[13px] whitespace-nowrap">
        <span title={dateTime(entry.at, timeZone)}>{relativeTime(entry.at, now)}</span>
        <span className="block font-mono text-[11px] text-subtle">{dateTime(entry.at, timeZone)}</span>
      </TD>
      <TD className="hidden sm:table-cell">
        {entry.userName ? (
          <span className="flex items-center gap-2.5">
            <Avatar name={entry.userName} size={26} />
            <span className="min-w-0">
              <span className="block truncate text-[13px] font-medium">{entry.userName}</span>
              <span className="block truncate text-[11.5px] text-muted-foreground">{entry.userEmail}</span>
            </span>
          </span>
        ) : (
          <span className="text-[13px] text-subtle">{entry.userId ? "Removed member" : "Nobody signed in"}</span>
        )}
      </TD>
      <TD>
        <span className="grid gap-1">
          <Badge tone={tone(entry.action)} className="justify-self-start font-mono text-[11px]">
            {entry.action}
          </Badge>
          {entry.target && <span className="max-w-[min(260px,calc(100vw-190px))] truncate text-[12.5px] text-muted-foreground" title={entry.target}>{entry.target}</span>}
          <span className="text-[12px] text-subtle sm:hidden">{entry.userName ?? (entry.userId ? "Removed member" : "Nobody signed in")}</span>
        </span>
      </TD>
      <TD className="hidden lg:table-cell">
        {text ? (
          <span className="line-clamp-2 max-w-[420px] font-mono text-[11.5px] break-all text-muted-foreground" title={entry.data ?? undefined}>
            {text}
          </span>
        ) : (
          <span className="text-subtle">–</span>
        )}
      </TD>
      <TD className="hidden font-mono text-[12px] text-muted-foreground md:table-cell">{entry.ip ?? "–"}</TD>
    </TRow>
  );
}

const emptyQuery: AuditQuery = { q: "", group: "", user: "", page: 1 };

export function AuditView() {
  const { data: me } = useMe();
  const { data: team } = useTeam();
  const [query, setQuery] = React.useState<AuditQuery>(emptyQuery);
  const [search, setSearch] = React.useState("");
  const [now] = React.useState(() => Date.now());

  React.useEffect(() => {
    const id = setTimeout(() => setQuery((q) => (q.q === search ? q : { ...q, q: search, page: 1 })), 250);
    return () => clearTimeout(id);
  }, [search]);

  const { data, isLoading, isFetching, isPlaceholderData } = useAudit(query);
  const timeZone = me?.workspace.timeZone ?? "UTC";
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const filtered = !!(query.q || query.group || query.user);

  return (
    <>
      <PageHeader
        eyebrow={data ? <Badge tone="outline">{count(data.total)} entries</Badge> : undefined}
        title="Audit log"
        description="Everything anyone changed in this panel, and every sign-in: who, what, when and from where. Newest first."
        actions={<ExportButton href={auditExportUrl(query)} label="Export CSV" variant="secondary" title="These entries as CSV" />}
      />
      <PageSection>
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <div className="w-full max-w-[340px]">
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search actions, targets or addresses" leading={<Search />} aria-label="Search the audit log" />
          </div>
          <div className="w-[200px]">
            <Select
              value={query.group || "all"}
              onValueChange={(group) => setQuery((q) => ({ ...q, group: group === "all" ? "" : group, page: 1 }))}
              options={[
                { value: "all", label: "Every kind" },
                ...(data?.groups ?? []).map((g) => ({ value: g.group, label: groupLabel(g.group), hint: count(g.count) })),
              ]}
            />
          </div>
          <div className="w-[200px]">
            <Select
              value={query.user || "all"}
              onValueChange={(user) => setQuery((q) => ({ ...q, user: user === "all" ? "" : user, page: 1 }))}
              options={[{ value: "all", label: "Everyone" }, ...(team?.members ?? []).map((m) => ({ value: m.id, label: m.name }))]}
            />
          </div>
          {isFetching && !isLoading && <span className="text-[12px] text-subtle">Updating…</span>}
        </div>

        <div className={cn("relative border border-border transition-opacity", isPlaceholderData && "opacity-60")}>
          <Corners />
          {isLoading || !data ? (
            <div className="grid gap-px">
              {Array.from({ length: 6 }, (_, i) => (
                <Skeleton key={i} className="h-14 rounded-none" />
              ))}
            </div>
          ) : data.entries.length === 0 ? (
            <EmptyState
              icon={filtered ? <Search /> : <ScrollText />}
              title={filtered ? "Nothing matches" : "Nothing yet"}
              description={filtered ? "Try fewer words, another kind, or everyone." : "Changes and sign-ins show up here as they happen."}
              action={
                filtered ? (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setSearch("");
                      setQuery(emptyQuery);
                    }}
                  >
                    Show everything
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <Table>
              <THead>
                <TH>When</TH>
                <TH className="hidden sm:table-cell">Who</TH>
                <TH>What</TH>
                <TH className="hidden lg:table-cell">Details</TH>
                <TH className="hidden md:table-cell">Address</TH>
              </THead>
              <tbody>
                {data.entries.map((e) => (
                  <Row key={e.id} entry={e} timeZone={timeZone} now={now} />
                ))}
              </tbody>
            </Table>
          )}
        </div>

        {data && data.total > data.pageSize && (
          <div className="mt-4 flex items-center justify-between text-[13px] text-muted-foreground">
            <span>
              {(data.page - 1) * data.pageSize + 1}–{Math.min(data.page * data.pageSize, data.total)} of {count(data.total)}
            </span>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" disabled={data.page <= 1} onClick={() => setQuery((q) => ({ ...q, page: q.page - 1 }))}>
                <ChevronLeft /> Newer
              </Button>
              <Button variant="secondary" size="sm" disabled={data.page >= pages} onClick={() => setQuery((q) => ({ ...q, page: q.page + 1 }))}>
                Older <ChevronRight />
              </Button>
            </div>
          </div>
        )}
      </PageSection>
    </>
  );
}
