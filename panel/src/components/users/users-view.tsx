"use client";

import { Ban, ChevronLeft, ChevronRight, Search, ShieldOff, Sparkles, Users as UsersIcon } from "lucide-react";
import * as React from "react";
import { PageHeader, PageSection } from "@/components/shell/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar, EmptyState } from "@/components/ui/data";
import { ExportButton } from "@/components/ui/export-button";
import { Input } from "@/components/ui/input";
import { Corners } from "@/components/ui/marks";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TD, TH, THead, TRow } from "@/components/ui/table";
import { useBotScope } from "@/lib/bot-scope";
import { useBots } from "@/lib/bots";
import { count, relativeTime } from "@/lib/format";
import { useMe } from "@/lib/session";
import { listExportUrl } from "@/lib/statistics";
import { dateTime } from "@/lib/time";
import { displayName, profilePath, useUsers, type UserFilter, type UserQuery, type UserRow, type UserSort } from "@/lib/users";
import { cn } from "@/lib/utils";

/** Re-renders every minute so "3 min ago" stays true. */
function useNow() {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** Where someone came from, in a few words: the link's tag, a content link, the ad shop, or a plain /start. */
export function cameFrom(u: Pick<UserRow, "source" | "firstSource">) {
  if (u.source) return { text: u.source, mono: true };
  if (!u.firstSource) return { text: "No link", mono: false };
  if (u.firstSource === "ads") return { text: "The ad shop", mono: false };
  return { text: "Untagged link", mono: false };
}

export function UserBadges({ user, className }: { user: Pick<UserRow, "blockedAt" | "bannedAt" | "premium">; className?: string }) {
  return (
    <span className={cn("flex flex-wrap gap-1.5", className)}>
      {user.bannedAt && (
        <Badge tone="rose">
          <Ban /> Banned
        </Badge>
      )}
      {user.blockedAt && (
        <Badge tone="amber">
          <ShieldOff /> Blocked the bot
        </Badge>
      )}
      {user.premium && (
        <Badge tone="violet">
          <Sparkles /> Premium
        </Badge>
      )}
    </span>
  );
}

export function UsersView() {
  const { botId } = useBotScope();
  const { data: list } = useBots();
  const { data: me } = useMe();
  const now = useNow();
  const canManage = me?.user.role === "owner" || me?.user.role === "admin";
  const timeZone = me?.workspace.timeZone ?? "UTC";
  const [query, setQuery] = React.useState<Omit<UserQuery, "bot">>({ q: "", filter: "all", sort: "new", page: 1 });
  const [search, setSearch] = React.useState("");

  // Typing searches after a short pause, and always from the first page.
  React.useEffect(() => {
    const id = setTimeout(() => setQuery((q) => (q.q === search ? q : { ...q, q: search, page: 1 })), 250);
    return () => clearTimeout(id);
  }, [search]);

  const { data, isLoading, isFetching, isPlaceholderData } = useUsers({ ...query, bot: botId });
  const bots = list?.bots ?? [];
  const scoped = bots.find((b) => b.id === botId);
  const showBot = !botId && bots.length > 1;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const counts = data?.counts;
  const label = (text: string, n: number | undefined) => (
    <>
      {text}
      {n !== undefined && <span className="ml-1.5 font-mono text-[11px] text-subtle">{count(n)}</span>}
    </>
  );

  return (
    <>
      <PageHeader
        eyebrow={counts ? <Badge tone="outline">{count(counts.all)} people{scoped ? ` in @${scoped.username}` : ""}</Badge> : undefined}
        title="Users"
        description="Everyone who started your bots: where they came from, what they took, what they joined and ordered. Ban the ones who shouldn’t be here."
        actions={
          canManage && counts && counts.all > 0 ? (
            <ExportButton href={listExportUrl("users", botId)} label="Export CSV" variant="secondary" title="Everyone, with names and Telegram ids, as CSV" />
          ) : undefined
        }
      />
      <PageSection>
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <div className="w-full max-w-[340px]">
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search names, @usernames or ids" leading={<Search />} aria-label="Search people" />
          </div>
          <div className="max-w-full overflow-x-auto">
            <Segmented<UserFilter>
              label="Show"
              value={query.filter}
              onChange={(filter) => setQuery((q) => ({ ...q, filter, page: 1 }))}
              options={[
                { value: "all", label: label("All", counts?.all) },
                { value: "new", label: label("New this week", counts?.new) },
                { value: "active", label: label("Active this week", counts?.active) },
                { value: "blocked", label: label("Blocked", counts?.blocked) },
                { value: "banned", label: label("Banned", counts?.banned) },
              ]}
            />
          </div>
          <div className="w-[170px]">
            <Select
              value={query.sort}
              onValueChange={(sort) => setQuery((q) => ({ ...q, sort: sort as UserSort, page: 1 }))}
              options={[
                { value: "new", label: "Newest first" },
                { value: "seen", label: "Last seen first" },
                { value: "name", label: "By name" },
              ]}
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
          ) : data.users.length === 0 ? (
            counts?.all === 0 ? (
              <EmptyState
                icon={<UsersIcon />}
                title="Nobody yet"
                description="People show up here the moment they start one of your bots, from a channel post’s Watch button or its t.me link."
              />
            ) : (
              <EmptyState
                icon={<Search />}
                title="Nobody matches"
                description="Try part of a name, an @username, or a Telegram id."
                action={
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setSearch("");
                      setQuery({ q: "", filter: "all", sort: "new", page: 1 });
                    }}
                  >
                    Show everyone
                  </Button>
                }
              />
            )
          ) : (
            <Table>
              <THead>
                <TH>Person</TH>
                {showBot && <TH className="hidden lg:table-cell">Bot</TH>}
                <TH className="hidden md:table-cell">Came from</TH>
                <TH className="hidden sm:table-cell">First seen</TH>
                <TH className="hidden xl:table-cell">Last seen</TH>
                <TH align="right" className="hidden lg:table-cell">Visits</TH>
              </THead>
              <tbody>
                {data.users.map((u) => {
                  const came = cameFrom(u);
                  return (
                    <TRow key={`${u.botId}-${u.userId}`} href={profilePath(u)}>
                      <TD>
                        <span className="flex items-center gap-3">
                          <Avatar name={displayName(u)} size={34} />
                          <span className="min-w-0">
                            <span className="flex items-center gap-2">
                              <span dir="auto" className="truncate font-medium">{displayName(u)}</span>
                              <UserBadges user={u} className="hidden sm:flex" />
                            </span>
                            <span className="block truncate font-mono text-[11.5px] text-muted-foreground">
                              {u.username ? `@${u.username} · ` : ""}
                              {u.userId}
                            </span>
                          </span>
                        </span>
                      </TD>
                      {showBot && <TD className="hidden text-[13px] text-muted-foreground lg:table-cell">@{u.botUsername}</TD>}
                      <TD className="hidden md:table-cell">
                        <span className={cn("text-[13px]", came.mono ? "font-mono text-[12.5px]" : "text-muted-foreground")}>{came.text}</span>
                      </TD>
                      <TD className="hidden text-[13px] whitespace-nowrap sm:table-cell" >
                        <span title={dateTime(u.firstSeenAt, timeZone)}>{relativeTime(u.firstSeenAt, now)}</span>
                      </TD>
                      <TD className="hidden text-[13px] whitespace-nowrap text-muted-foreground xl:table-cell">
                        <span title={dateTime(u.lastSeenAt, timeZone)}>{relativeTime(u.lastSeenAt, now)}</span>
                      </TD>
                      <TD align="right" className="hidden tabular lg:table-cell">{count(u.starts)}</TD>
                    </TRow>
                  );
                })}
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
                <ChevronLeft /> Back
              </Button>
              <Button variant="secondary" size="sm" disabled={data.page >= pages} onClick={() => setQuery((q) => ({ ...q, page: q.page + 1 }))}>
                More <ChevronRight />
              </Button>
            </div>
          </div>
        )}
      </PageSection>
    </>
  );
}
