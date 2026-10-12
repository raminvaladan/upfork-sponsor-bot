"use client";

import { ChevronLeft, ChevronRight, ScrollText, Search } from "lucide-react";
import * as React from "react";
import { useLang } from "@/components/i18n/lang-provider";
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
import { type Copy, type Lang } from "@/lib/i18n";
import { useMe } from "@/lib/session";
import { auditExportUrl, useAudit, useTeam, type AuditEntry, type AuditQuery } from "@/lib/team";
import { dateTime } from "@/lib/time";
import { cn } from "@/lib/utils";

const GROUP_LABELS: Copy<Record<string, string>> = {
  en: {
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
  },
  fa: {
    account: "حساب‌ها",
    adshop: "فروشگاه تبلیغات",
    auth: "ورودها",
    bot: "ربات‌ها",
    broadcast: "ارسال همگانی",
    campaign: "کمپین‌ها",
    channel: "کانال‌ها",
    "channel-post": "پست‌های کانال",
    content: "محتوا",
    export: "خروجی‌ها",
    gate: "قفل عضویت",
    setup: "راه‌اندازی",
    team: "تیم",
    uploader: "آپلودکننده‌ها",
    user: "کاربران",
    workspace: "فضای کاری",
  },
};

const COPY: Copy<{
  removed: string;
  nobody: string;
  entries: (n: string) => string;
  title: string;
  description: string;
  export: string;
  exportTitle: string;
  search: string;
  searchLabel: string;
  everyKind: string;
  everyone: string;
  updating: string;
  noMatch: string;
  nothingYet: string;
  noMatchText: string;
  nothingYetText: string;
  showAll: string;
  head: { when: string; who: string; what: string; details: string; address: string };
  page: (from: number, to: number, total: string) => string;
  newer: string;
  older: string;
}> = {
  en: {
    removed: "Removed member",
    nobody: "Nobody signed in",
    entries: (n) => `${n} entries`,
    title: "Audit log",
    description: "Everything anyone changed in this panel, and every sign-in: who, what, when and from where. Newest first.",
    export: "Export CSV",
    exportTitle: "These entries as CSV",
    search: "Search actions, targets or addresses",
    searchLabel: "Search the audit log",
    everyKind: "Every kind",
    everyone: "Everyone",
    updating: "Updating…",
    noMatch: "Nothing matches",
    nothingYet: "Nothing yet",
    noMatchText: "Try fewer words, another kind, or everyone.",
    nothingYetText: "Changes and sign-ins show up here as they happen.",
    showAll: "Show everything",
    head: { when: "When", who: "Who", what: "What", details: "Details", address: "Address" },
    page: (from, to, total) => `${from}–${to} of ${total}`,
    newer: "Newer",
    older: "Older",
  },
  fa: {
    removed: "عضو حذف‌شده",
    nobody: "کسی وارد نشده بود",
    entries: (n) => `${n} رویداد`,
    title: "گزارش رویدادها",
    description: "هر تغییری که هر کسی در این پنل داده، و هر ورود: چه کسی، چه کاری، کی و از کجا. جدیدترین‌ها اول.",
    export: "خروجی CSV",
    exportTitle: "همین رویدادها به صورت CSV",
    search: "جستجوی کارها، هدف‌ها یا آدرس‌ها",
    searchLabel: "جستجو در گزارش رویدادها",
    everyKind: "همهٔ نوع‌ها",
    everyone: "همه",
    updating: "در حال به‌روزرسانی…",
    noMatch: "چیزی پیدا نشد",
    nothingYet: "هنوز چیزی نیست",
    noMatchText: "کلمه‌های کمتر، نوع دیگری، یا همه را امتحان کنید.",
    nothingYetText: "تغییرها و ورودها همان‌طور که رخ می‌دهند اینجا دیده می‌شوند.",
    showAll: "نمایش همه",
    head: { when: "زمان", who: "چه کسی", what: "چه کاری", details: "جزئیات", address: "آدرس" },
    page: (from, to, total) => `${from}–${to} از ${total}`,
    newer: "جدیدتر",
    older: "قدیمی‌تر",
  },
};

function groupLabel(group: string, lang: Lang) {
  return GROUP_LABELS[lang][group] ?? group.charAt(0).toUpperCase() + group.slice(1);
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
  if (/two-step|password|sign-out|signed-out|session|owner/.test(action)) return "amber";
  if (/create|add|joined|connect|invite$|complete/.test(action)) return "green";
  return "neutral";
}

/**
 * One entry. The action codes, the details (the record as written) and the address stay as the server keeps them,
 * left to right in either language: they're the log's own words, made to be searched and exported.
 */
function Row({ entry, timeZone, now }: { entry: AuditEntry; timeZone: string; now: number }) {
  const lang = useLang();
  const t = COPY[lang];
  const text = details(entry.data);
  return (
    <TRow>
      <TD className="text-[13px] whitespace-nowrap">
        <span title={dateTime(entry.at, timeZone, lang)}>{relativeTime(entry.at, now, lang)}</span>
        <span className="block font-mono text-[11px] text-subtle">{dateTime(entry.at, timeZone, lang)}</span>
      </TD>
      <TD className="hidden sm:table-cell">
        {entry.userName ? (
          <span className="flex items-center gap-2.5">
            <Avatar name={entry.userName} size={26} />
            <span className="min-w-0">
              <span className="block truncate text-[13px] font-medium">
                <bdi>{entry.userName}</bdi>
              </span>
              <span className="block truncate text-[11.5px] text-muted-foreground">
                <span dir="ltr">{entry.userEmail}</span>
              </span>
            </span>
          </span>
        ) : (
          <span className="text-[13px] text-subtle">{entry.userId ? t.removed : t.nobody}</span>
        )}
      </TD>
      <TD>
        <span className="grid gap-1">
          <Badge tone={tone(entry.action)} className="justify-self-start font-mono text-[11px]">
            <span dir="ltr">{entry.action}</span>
          </Badge>
          {entry.target && (
            <span className="max-w-[min(260px,calc(100vw-190px))] truncate text-[12.5px] text-muted-foreground" title={entry.target}>
              <bdi>{entry.target}</bdi>
            </span>
          )}
          <span className="text-[12px] text-subtle sm:hidden">{entry.userName ?? (entry.userId ? t.removed : t.nobody)}</span>
        </span>
      </TD>
      <TD className="hidden lg:table-cell">
        {text ? (
          <span dir="ltr" className="line-clamp-2 max-w-[420px] text-start font-mono text-[11.5px] break-all text-muted-foreground" title={entry.data ?? undefined}>
            {text}
          </span>
        ) : (
          <span className="text-subtle">–</span>
        )}
      </TD>
      <TD className="hidden font-mono text-[12px] text-muted-foreground md:table-cell">
        <span dir="ltr">{entry.ip ?? "–"}</span>
      </TD>
    </TRow>
  );
}

const emptyQuery: AuditQuery = { q: "", group: "", user: "", page: 1 };

export function AuditView() {
  const lang = useLang();
  const t = COPY[lang];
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
        eyebrow={data ? <Badge tone="outline">{t.entries(count(data.total, lang))}</Badge> : undefined}
        title={t.title}
        description={t.description}
        actions={<ExportButton href={auditExportUrl(query)} label={t.export} variant="secondary" title={t.exportTitle} />}
      />
      <PageSection>
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <div className="w-full max-w-[340px]">
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t.search} leading={<Search />} aria-label={t.searchLabel} />
          </div>
          <div className="w-[200px]">
            <Select
              value={query.group || "all"}
              onValueChange={(group) => setQuery((q) => ({ ...q, group: group === "all" ? "" : group, page: 1 }))}
              options={[
                { value: "all", label: t.everyKind },
                ...(data?.groups ?? []).map((g) => ({ value: g.group, label: groupLabel(g.group, lang), hint: count(g.count, lang) })),
              ]}
            />
          </div>
          <div className="w-[200px]">
            <Select
              value={query.user || "all"}
              onValueChange={(user) => setQuery((q) => ({ ...q, user: user === "all" ? "" : user, page: 1 }))}
              options={[{ value: "all", label: t.everyone }, ...(team?.members ?? []).map((m) => ({ value: m.id, label: m.name }))]}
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
          ) : data.entries.length === 0 ? (
            <EmptyState
              icon={filtered ? <Search /> : <ScrollText />}
              title={filtered ? t.noMatch : t.nothingYet}
              description={filtered ? t.noMatchText : t.nothingYetText}
              action={
                filtered ? (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setSearch("");
                      setQuery(emptyQuery);
                    }}
                  >
                    {t.showAll}
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <Table>
              <THead>
                <TH>{t.head.when}</TH>
                <TH className="hidden sm:table-cell">{t.head.who}</TH>
                <TH>{t.head.what}</TH>
                <TH className="hidden lg:table-cell">{t.head.details}</TH>
                <TH className="hidden md:table-cell">{t.head.address}</TH>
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
            <span>{t.page((data.page - 1) * data.pageSize + 1, Math.min(data.page * data.pageSize, data.total), count(data.total, lang))}</span>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" disabled={data.page <= 1} onClick={() => setQuery((q) => ({ ...q, page: q.page - 1 }))}>
                <ChevronLeft /> {t.newer}
              </Button>
              <Button variant="secondary" size="sm" disabled={data.page >= pages} onClick={() => setQuery((q) => ({ ...q, page: q.page + 1 }))}>
                {t.older} <ChevronRight />
              </Button>
            </div>
          </div>
        )}
      </PageSection>
    </>
  );
}
