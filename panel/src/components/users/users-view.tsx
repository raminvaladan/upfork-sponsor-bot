"use client";

import { Ban, ChevronLeft, ChevronRight, Search, ShieldOff, Sparkles, Users as UsersIcon } from "lucide-react";
import * as React from "react";
import { useLang } from "@/components/i18n/lang-provider";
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
import { digits, ltr, pageLang, type Copy, type Lang } from "@/lib/i18n";
import { useMe } from "@/lib/session";
import { listExportUrl } from "@/lib/statistics";
import { dateTime } from "@/lib/time";
import { displayName, profilePath, useUsers, type UserFilter, type UserQuery, type UserRow, type UserSort } from "@/lib/users";
import { cn } from "@/lib/utils";

const COPY: Copy<{
  noLink: string;
  adShop: string;
  untagged: string;
  banned: string;
  blockedBot: string;
  premium: string;
  people: (n: number, bot: string | null) => string;
  title: string;
  description: string;
  export: string;
  exportTitle: string;
  search: string;
  searchLabel: string;
  show: string;
  filters: Record<UserFilter, string>;
  sorts: Record<UserSort, string>;
  updating: string;
  nobody: string;
  nobodyText: string;
  noMatch: string;
  noMatchText: string;
  everyone: string;
  head: { person: string; bot: string; came: string; first: string; last: string; visits: string };
  page: (from: number, to: number, total: number) => string;
  back: string;
  more: string;
}> = {
  en: {
    noLink: "No link",
    adShop: "The ad shop",
    untagged: "Untagged link",
    banned: "Banned",
    blockedBot: "Blocked the bot",
    premium: "Premium",
    people: (n, bot) => `${count(n, "en")} people${bot ? ` in @${bot}` : ""}`,
    title: "Users",
    description: "Everyone who started your bots: where they came from, what they took, what they joined and ordered. Ban the ones who shouldn’t be here.",
    export: "Export CSV",
    exportTitle: "Everyone, with names and Telegram ids, as CSV",
    search: "Search names, @usernames or ids",
    searchLabel: "Search people",
    show: "Show",
    filters: { all: "All", new: "New this week", active: "Active this week", blocked: "Blocked", banned: "Banned" },
    sorts: { new: "Newest first", seen: "Last seen first", name: "By name" },
    updating: "Updating…",
    nobody: "Nobody yet",
    nobodyText: "People show up here the moment they start one of your bots, from a channel post’s Watch button or its t.me link.",
    noMatch: "Nobody matches",
    noMatchText: "Try part of a name, an @username, or a Telegram id.",
    everyone: "Show everyone",
    head: { person: "Person", bot: "Bot", came: "Came from", first: "First seen", last: "Last seen", visits: "Visits" },
    page: (from, to, total) => `${from}–${to} of ${count(total, "en")}`,
    back: "Back",
    more: "More",
  },
  fa: {
    noLink: "بدون لینک",
    adShop: "فروشگاه تبلیغات",
    untagged: "لینک بدون برچسب",
    banned: "محروم",
    blockedBot: "ربات را مسدود کرده",
    premium: "پریمیوم",
    people: (n, bot) => `${count(n, "fa")} نفر${bot ? ` در ${ltr(`@${bot}`)}` : ""}`,
    title: "کاربران",
    description: "همهٔ کسانی که ربات‌هایتان را استارت کرده‌اند: از کجا آمدند، چه گرفتند، در چه عضو شدند و چه سفارش دادند. آن‌هایی را که نباید اینجا باشند محروم کنید.",
    export: "خروجی CSV",
    exportTitle: "همه، با نام و شناسهٔ تلگرام، به صورت CSV",
    search: "جستجوی نام، نام کاربری یا شناسه",
    searchLabel: "جستجوی افراد",
    show: "نمایش",
    filters: { all: "همه", new: "جدید این هفته", active: "فعال این هفته", blocked: "مسدودکرده", banned: "محروم" },
    sorts: { new: "جدیدترین اول", seen: "آخرین بازدید اول", name: "بر اساس نام" },
    updating: "در حال به‌روزرسانی…",
    nobody: "هنوز کسی نیست",
    nobodyText: "افراد همان لحظه که یکی از ربات‌هایتان را استارت کنند اینجا دیده می‌شوند، از دکمهٔ Watch یک پست کانال یا لینک t.me آن.",
    noMatch: "کسی پیدا نشد",
    noMatchText: "بخشی از یک نام، یک نام کاربری یا یک شناسهٔ تلگرام را امتحان کنید.",
    everyone: "نمایش همه",
    head: { person: "فرد", bot: "ربات", came: "از کجا آمده", first: "اولین بازدید", last: "آخرین بازدید", visits: "بازدیدها" },
    page: (from, to, total) => `${digits("fa", from)}–${digits("fa", to)} از ${count(total, "fa")}`,
    back: "قبلی",
    more: "بیشتر",
  },
};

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
export function cameFrom(u: Pick<UserRow, "source" | "firstSource">, lang: Lang = pageLang()) {
  const t = COPY[lang];
  if (u.source) return { text: u.source, mono: true };
  if (!u.firstSource) return { text: t.noLink, mono: false };
  if (u.firstSource === "ads") return { text: t.adShop, mono: false };
  return { text: t.untagged, mono: false };
}

export function UserBadges({ user, className }: { user: Pick<UserRow, "blockedAt" | "bannedAt" | "premium">; className?: string }) {
  const t = COPY[useLang()];
  return (
    <span className={cn("flex flex-wrap gap-1.5", className)}>
      {user.bannedAt && (
        <Badge tone="rose">
          <Ban /> {t.banned}
        </Badge>
      )}
      {user.blockedAt && (
        <Badge tone="amber">
          <ShieldOff /> {t.blockedBot}
        </Badge>
      )}
      {user.premium && (
        <Badge tone="violet">
          <Sparkles /> {t.premium}
        </Badge>
      )}
    </span>
  );
}

export function UsersView() {
  const lang = useLang();
  const t = COPY[lang];
  const { botId } = useBotScope();
  const { data: list } = useBots();
  const { data: me } = useMe();
  const now = useNow();
  const canManage = !!me?.user.can.manage;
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
      {n !== undefined && <span className="ms-1.5 inline-block font-mono text-[11px] text-subtle">{count(n, lang)}</span>}
    </>
  );

  return (
    <>
      <PageHeader
        eyebrow={counts ? <Badge tone="outline">{t.people(counts.all, scoped?.username ?? null)}</Badge> : undefined}
        title={t.title}
        description={t.description}
        actions={canManage && counts && counts.all > 0 ? <ExportButton href={listExportUrl("users", botId)} label={t.export} variant="secondary" title={t.exportTitle} /> : undefined}
      />
      <PageSection>
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <div className="w-full max-w-[340px]">
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t.search} leading={<Search />} aria-label={t.searchLabel} />
          </div>
          <div className="max-w-full overflow-x-auto">
            <Segmented<UserFilter>
              label={t.show}
              value={query.filter}
              onChange={(filter) => setQuery((q) => ({ ...q, filter, page: 1 }))}
              options={(["all", "new", "active", "blocked", "banned"] as const).map((f) => ({ value: f, label: label(t.filters[f], counts?.[f]) }))}
            />
          </div>
          <div className="w-[170px]">
            <Select
              value={query.sort}
              onValueChange={(sort) => setQuery((q) => ({ ...q, sort: sort as UserSort, page: 1 }))}
              options={(["new", "seen", "name"] as const).map((s) => ({ value: s, label: t.sorts[s] }))}
            />
          </div>
          {isFetching && !isLoading && <span className="text-[12px] text-subtle">{t.updating}</span>}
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
              <EmptyState icon={<UsersIcon />} title={t.nobody} description={t.nobodyText} />
            ) : (
              <EmptyState
                icon={<Search />}
                title={t.noMatch}
                description={t.noMatchText}
                action={
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setSearch("");
                      setQuery({ q: "", filter: "all", sort: "new", page: 1 });
                    }}
                  >
                    {t.everyone}
                  </Button>
                }
              />
            )
          ) : (
            <Table>
              <THead>
                <TH>{t.head.person}</TH>
                {showBot && <TH className="hidden lg:table-cell">{t.head.bot}</TH>}
                <TH className="hidden md:table-cell">{t.head.came}</TH>
                <TH className="hidden sm:table-cell">{t.head.first}</TH>
                <TH className="hidden xl:table-cell">{t.head.last}</TH>
                <TH align="right" className="hidden lg:table-cell">
                  {t.head.visits}
                </TH>
              </THead>
              <tbody>
                {data.users.map((u) => {
                  const came = cameFrom(u, lang);
                  return (
                    <TRow key={`${u.botId}-${u.userId}`} href={profilePath(u)}>
                      <TD>
                        <span className="flex items-center gap-3">
                          <Avatar name={displayName(u)} size={34} />
                          <span className="min-w-0">
                            <span className="flex items-center gap-2">
                              <span dir="auto" className="truncate font-medium">
                                {displayName(u)}
                              </span>
                              <UserBadges user={u} className="hidden sm:flex" />
                            </span>
                            <span className="block truncate font-mono text-[11.5px] text-muted-foreground">
                              <span dir="ltr">
                                {u.username ? `@${u.username} · ` : ""}
                                {u.userId}
                              </span>
                            </span>
                          </span>
                        </span>
                      </TD>
                      {showBot && (
                        <TD className="hidden text-[13px] text-muted-foreground lg:table-cell">
                          <span dir="ltr">@{u.botUsername}</span>
                        </TD>
                      )}
                      <TD className="hidden md:table-cell">
                        <span className={cn("text-[13px]", came.mono ? "font-mono text-[12.5px]" : "text-muted-foreground")}>{came.mono ? <bdi>{came.text}</bdi> : came.text}</span>
                      </TD>
                      <TD className="hidden text-[13px] whitespace-nowrap sm:table-cell">
                        <span title={dateTime(u.firstSeenAt, timeZone, lang)}>{relativeTime(u.firstSeenAt, now, lang)}</span>
                      </TD>
                      <TD className="hidden text-[13px] whitespace-nowrap text-muted-foreground xl:table-cell">
                        <span title={dateTime(u.lastSeenAt, timeZone, lang)}>{relativeTime(u.lastSeenAt, now, lang)}</span>
                      </TD>
                      <TD align="right" className="hidden tabular lg:table-cell">
                        {count(u.starts, lang)}
                      </TD>
                    </TRow>
                  );
                })}
              </tbody>
            </Table>
          )}
        </div>

        {data && data.total > data.pageSize && (
          <div className="mt-4 flex items-center justify-between text-[13px] text-muted-foreground">
            <span>{t.page((data.page - 1) * data.pageSize + 1, Math.min(data.page * data.pageSize, data.total), data.total)}</span>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" disabled={data.page <= 1} onClick={() => setQuery((q) => ({ ...q, page: q.page - 1 }))}>
                <ChevronLeft /> {t.back}
              </Button>
              <Button variant="secondary" size="sm" disabled={data.page >= pages} onClick={() => setQuery((q) => ({ ...q, page: q.page + 1 }))}>
                {t.more} <ChevronRight />
              </Button>
            </div>
          </div>
        )}
      </PageSection>
    </>
  );
}
