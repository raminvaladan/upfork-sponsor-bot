"use client";

import { Check, ChevronLeft, ChevronRight, Copy, Lock, Search, Timer, UserPlus } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";
import { BotAvatar } from "@/components/bots/bot-avatar";
import { useLang } from "@/components/i18n/lang-provider";
import { PageHeader, PageSection } from "@/components/shell/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/data";
import { Input } from "@/components/ui/input";
import { Corners, IconTile } from "@/components/ui/marks";
import { ExportButton } from "@/components/ui/export-button";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TD, TH, THead, TRow } from "@/components/ui/table";
import { Tooltip } from "@/components/ui/tooltip";
import { useBotScope } from "@/lib/bot-scope";
import { listExportUrl } from "@/lib/statistics";
import { useBots, type BotSummary } from "@/lib/bots";
import { bytes, itemsLabel, shortDuration, useContentPage, type ContentFilters, type ContentRow } from "@/lib/content";
import { count, relativeTime } from "@/lib/format";
import { digits, ltr, type Copy as Words, type Lang } from "@/lib/i18n";
import { useMe } from "@/lib/session";
import { KindIcon, kindTones } from "./kind-icon";
import { InviteDialog } from "./uploaders";

const COPY: Words<{
  copied: string;
  copyLink: string;
  linkCopied: string;
  off: string;
  expired: string;
  live: string;
  connectFirst: string;
  connectFirstText: string;
  connect: string;
  steps: { title: string; text: string }[];
  nothingYet: string;
  uploadTitle: string;
  uploadText: string;
  inviteTo: (username: string) => string;
  inviteHint: string;
  summary: (n: number, username: string | null) => string;
  title: string;
  description: string;
  export: string;
  exportTitle: string;
  search: string;
  searchLabel: string;
  show: string;
  all: string;
  timed: string;
  allCategories: string;
  updating: string;
  nothingMatches: string;
  nothingMatchesText: string;
  clear: string;
  columns: { content: string; bot: string; what: string; viewing: string; delivered: string; added: string };
  protected: string;
  range: (from: number, to: number, total: number) => string;
  newer: string;
  older: string;
}> = {
  en: {
    copied: "Copied",
    copyLink: "Copy the link",
    linkCopied: "Link copied",
    off: "Off",
    expired: "Expired",
    live: "Live",
    connectFirst: "Connect a bot first",
    connectFirstText: "Content lives in a bot: you upload by sending it files in Telegram. Connect one, then come back.",
    connect: "Connect a bot",
    steps: [
      { title: "Become an uploader", text: "Open the invite link in Telegram and tap Start. Do it once per bot." },
      { title: "Send the bot a file", text: "A video, a photo, an album, any file. /pack bundles several under one link." },
      { title: "Forward the post", text: "The bot answers with the link and a post with a Watch button for your channel." },
    ],
    nothingYet: "Nothing here yet",
    uploadTitle: "Upload from Telegram, manage here",
    uploadText:
      "There’s no upload button on this page on purpose: files of any size go straight from your Telegram to your bot, never through this server.",
    inviteTo: (username) => `Invite an uploader to @${username}`,
    inviteHint: "A one-time link, with a QR code",
    summary: (n, username) => `${count(n, "en")} ${n === 1 ? "item" : "items"}${username ? ` in @${username}` : ""}`,
    title: "Content",
    description:
      "Everything your bots hand out. You upload by sending files to a bot in Telegram; titles, timed views and protection are set here.",
    export: "Export CSV",
    exportTitle: "Every item, with its link and deliveries, as CSV",
    search: "Search titles and codes",
    searchLabel: "Search content",
    show: "Show",
    all: "All",
    timed: "Timed",
    allCategories: "All categories",
    updating: "Updating…",
    nothingMatches: "Nothing matches",
    nothingMatchesText: "No content fits these filters. Try another word, or show all.",
    clear: "Clear the filters",
    columns: { content: "Content", bot: "Bot", what: "What", viewing: "Viewing", delivered: "Delivered", added: "Added" },
    protected: "Protected: no forwarding or saving",
    range: (from, to, total) => `${from}–${to} of ${count(total, "en")}`,
    newer: "Newer",
    older: "Older",
  },
  fa: {
    copied: "کپی شد",
    copyLink: "کپی لینک",
    linkCopied: "لینک کپی شد",
    off: "خاموش",
    expired: "منقضی",
    live: "فعال",
    connectFirst: "اول یک ربات وصل کنید",
    connectFirstText: "محتوا در ربات است: با فرستادن فایل به ربات در تلگرام آپلود می‌کنید. یکی وصل کنید و برگردید.",
    connect: "اتصال ربات",
    steps: [
      { title: "آپلودکننده شوید", text: "لینک دعوت را در تلگرام باز کنید و Start را بزنید. برای هر ربات یک بار." },
      { title: "برای ربات فایل بفرستید", text: "ویدیو، عکس، آلبوم یا هر فایلی. /pack چند فایل را زیر یک لینک جمع می‌کند." },
      { title: "پست را فوروارد کنید", text: "ربات با لینک و پستی با دکمهٔ Watch برای کانالتان جواب می‌دهد." },
    ],
    nothingYet: "هنوز اینجا چیزی نیست",
    uploadTitle: "از تلگرام آپلود کنید، اینجا مدیریت کنید",
    uploadText:
      "این صفحه عمداً دکمهٔ آپلود ندارد: فایل‌ها با هر حجمی مستقیم از تلگرام شما به ربات‌تان می‌روند و هیچ‌وقت از این سرور رد نمی‌شوند.",
    inviteTo: (username) => `دعوت آپلودکننده به ${ltr(`@${username}`)}`,
    inviteHint: "لینکی یک‌بارمصرف، با کد QR",
    summary: (n, username) => `${count(n, "fa")} مورد${username ? ` در ${ltr(`@${username}`)}` : ""}`,
    title: "محتوا",
    description:
      "هر چه ربات‌هایتان تحویل می‌دهند. با فرستادن فایل به ربات در تلگرام آپلود می‌کنید؛ عنوان، مشاهدهٔ زمان‌دار و محافظت اینجا تنظیم می‌شود.",
    export: "خروجی CSV",
    exportTitle: "همهٔ موارد، با لینک و تحویل‌هایشان، به صورت CSV",
    search: "جست‌وجو در عنوان‌ها و کدها",
    searchLabel: "جست‌وجوی محتوا",
    show: "نمایش",
    all: "همه",
    timed: "زمان‌دار",
    allCategories: "همهٔ دسته‌ها",
    updating: "در حال به‌روزرسانی…",
    nothingMatches: "چیزی پیدا نشد",
    nothingMatchesText: "هیچ محتوایی با این فیلترها جور نیست. کلمهٔ دیگری امتحان کنید یا همه را نشان دهید.",
    clear: "پاک کردن فیلترها",
    columns: { content: "محتوا", bot: "ربات", what: "چه چیزی", viewing: "مشاهده", delivered: "تحویل", added: "افزوده‌شده" },
    protected: "محافظت‌شده: بدون فوروارد یا ذخیره",
    range: (from, to, total) => `${digits("fa", from)}–${digits("fa", to)} از ${count(total, "fa")}`,
    newer: "جدیدتر",
    older: "قدیمی‌تر",
  },
};

function CopyLink({ link }: { link: string }) {
  const [copied, setCopied] = React.useState(false);
  const t = COPY[useLang()];
  return (
    <Tooltip content={copied ? t.copied : t.copyLink}>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t.copyLink}
        onClick={(event) => {
          event.stopPropagation();
          navigator.clipboard.writeText(link).then(() => {
            setCopied(true);
            toast.success(t.linkCopied);
            setTimeout(() => setCopied(false), 1500);
          });
        }}
      >
        {copied ? <Check className="text-green-text" /> : <Copy />}
      </Button>
    </Tooltip>
  );
}

export function StateBadge({ row, lang }: { row: Pick<ContentRow, "active" | "available">; lang: Lang }) {
  const t = COPY[lang];
  if (!row.active) return <Badge tone="neutral" dot>{t.off}</Badge>;
  if (!row.available) return <Badge tone="rose" dot>{t.expired}</Badge>;
  return <Badge tone="green" dot>{t.live}</Badge>;
}

/** The first-time screen: how content gets in, with the invite for each bot right there. */
function GettingContentIn({ bots, canManage }: { bots: BotSummary[]; canManage: boolean }) {
  const [inviteFor, setInviteFor] = React.useState<BotSummary | null>(null);
  const lang = useLang();
  const t = COPY[lang];
  if (bots.length === 0)
    return (
      <EmptyState
        icon={<KindIcon kind="video" />}
        title={t.connectFirst}
        description={t.connectFirstText}
        action={
          <Button asChild>
            <Link href="/bots?connect=1">{t.connect}</Link>
          </Button>
        }
      />
    );

  return (
    <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="border-b border-border p-8 lg:border-e lg:border-b-0">
        <div className="font-mono text-xs tracking-wide text-subtle uppercase">{t.nothingYet}</div>
        <h2 className="mt-2 font-display text-[30px] leading-tight font-medium">{t.uploadTitle}</h2>
        <p className="mt-3 max-w-[48ch] text-[14px] leading-relaxed text-muted-foreground">{t.uploadText}</p>
        {canManage && (
          <div className="mt-6 grid gap-2">
            {bots.map((bot) => (
              <button
                key={bot.id}
                type="button"
                onClick={() => setInviteFor(bot)}
                className="focus-ring flex items-center gap-3 rounded-xl border border-border bg-card px-3.5 py-3 text-start shadow-[0_1px_1px_rgb(0_0_0/0.03)] transition-colors hover:bg-muted/60"
              >
                <BotAvatar bot={bot} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-medium">{t.inviteTo(bot.username)}</span>
                  <span className="block text-[12.5px] text-muted-foreground">{t.inviteHint}</span>
                </span>
                <UserPlus className="size-4 text-muted-foreground" />
              </button>
            ))}
          </div>
        )}
      </div>
      <ol className="divide-y divide-border">
        {t.steps.map((step, i) => (
          <li key={step.title} className="flex gap-4 px-8 py-6">
            <span className="grid size-7 shrink-0 place-items-center rounded-full border border-border font-mono text-[12px]">
              {digits(lang, i + 1)}
            </span>
            <div>
              <div className="text-[15px] font-medium">{step.title}</div>
              <p className="mt-1 text-[13.5px] leading-relaxed text-muted-foreground">{step.text}</p>
            </div>
          </li>
        ))}
      </ol>
      {inviteFor && (
        <InviteDialog botId={inviteFor.id} botUsername={inviteFor.username} open onOpenChange={(o) => !o && setInviteFor(null)} />
      )}
    </div>
  );
}

export function ContentView() {
  const { botId } = useBotScope();
  const { data: list } = useBots();
  const { data: me } = useMe();
  const canManage = !!me?.user.can.operate;
  const lang = useLang();
  const t = COPY[lang];
  const [filters, setFilters] = React.useState<Omit<ContentFilters, "bot">>({ q: "", category: null, state: "all", page: 1 });
  const [search, setSearch] = React.useState("");

  // Typing searches after a short pause, and always from the first page.
  React.useEffect(() => {
    const id = setTimeout(() => setFilters((f) => (f.q === search ? f : { ...f, q: search, page: 1 })), 250);
    return () => clearTimeout(id);
  }, [search]);

  const { data, isLoading, isFetching } = useContentPage({ ...filters, bot: botId });
  const bots = list?.bots ?? [];
  const scoped = bots.find((b) => b.id === botId);
  const showBot = !botId && bots.length > 1;
  const filtered = !!(filters.q || filters.category || filters.state !== "all");
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const botsById = new Map(bots.map((b) => [b.id, b]));

  return (
    <>
      <PageHeader
        eyebrow={data && data.total > 0 ? <Badge tone="outline">{t.summary(data.total, scoped?.username ?? null)}</Badge> : undefined}
        title={t.title}
        description={t.description}
        actions={
          data && data.total > 0 ? (
            <ExportButton href={listExportUrl("content", botId)} label={t.export} variant="secondary" title={t.exportTitle} />
          ) : undefined
        }
      />
      <PageSection>
        {isLoading ? (
          <div className="grid gap-3">
            <Skeleton className="h-10 w-full max-w-md" />
            {Array.from({ length: 5 }, (_, i) => (
              <Skeleton key={i} className="h-14" />
            ))}
          </div>
        ) : data && data.total === 0 && !filtered ? (
          <div className="relative border border-border">
            <Corners />
            <GettingContentIn bots={scoped ? [scoped] : bots} canManage={canManage} />
          </div>
        ) : (
          <>
            <div className="mb-5 flex flex-wrap items-center gap-3">
              <div className="w-full max-w-[360px]">
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t.search}
                  leading={<Search />}
                  aria-label={t.searchLabel}
                />
              </div>
              <Segmented
                label={t.show}
                value={filters.state}
                onChange={(state) => setFilters((f) => ({ ...f, state, page: 1 }))}
                options={[
                  { value: "all", label: t.all },
                  { value: "on", label: t.live },
                  { value: "off", label: t.off },
                  { value: "timed", label: t.timed, icon: <Timer /> },
                ]}
              />
              {data && data.categories.length > 0 && (
                <div className="w-[200px]">
                  <Select
                    value={filters.category ?? "__all"}
                    onValueChange={(v) => setFilters((f) => ({ ...f, category: v === "__all" ? null : v, page: 1 }))}
                    options={[{ value: "__all", label: t.allCategories }, ...data.categories.map((c) => ({ value: c, label: c }))]}
                  />
                </div>
              )}
              {isFetching && <span className="text-[12px] text-subtle">{t.updating}</span>}
            </div>

            <div className="relative border border-border">
              <Corners />
              {data && data.items.length === 0 ? (
                <EmptyState
                  icon={<Search />}
                  title={t.nothingMatches}
                  description={t.nothingMatchesText}
                  action={
                    <Button variant="secondary" onClick={() => { setSearch(""); setFilters({ q: "", category: null, state: "all", page: 1 }); }}>
                      {t.clear}
                    </Button>
                  }
                />
              ) : (
                <Table>
                  <THead>
                    <TH>{t.columns.content}</TH>
                    {showBot && <TH className="hidden lg:table-cell">{t.columns.bot}</TH>}
                    <TH className="hidden md:table-cell">{t.columns.what}</TH>
                    <TH className="hidden md:table-cell">{t.columns.viewing}</TH>
                    <TH align="right">{t.columns.delivered}</TH>
                    <TH className="hidden xl:table-cell">{t.columns.added}</TH>
                    <TH />
                  </THead>
                  <tbody>
                    {data?.items.map((row) => {
                      const bot = botsById.get(row.botId);
                      return (
                        <TRow key={row.id} href={`/content/${row.id}`}>
                          <TD>
                            <span className="flex items-center gap-3.5">
                              <IconTile tone={kindTones[row.kind] ?? "neutral"}>
                                <KindIcon kind={row.kind} />
                              </IconTile>
                              <span className="min-w-0">
                                <span className="block max-w-[38ch] truncate font-medium">{row.title}</span>
                                <span className="mt-0.5 flex items-center gap-2 text-[12px] text-muted-foreground">
                                  <span className="font-mono">{row.code}</span>
                                  {row.category && <span className="truncate">· {row.category}</span>}
                                </span>
                              </span>
                            </span>
                          </TD>
                          {showBot && (
                            <TD className="hidden lg:table-cell">
                              {bot && (
                                <span className="flex items-center gap-2 text-[13px]">
                                  <BotAvatar bot={bot} size={22} />
                                  <span dir="ltr" className="truncate font-mono text-[12px] text-muted-foreground">
                                    @{bot.username}
                                  </span>
                                </span>
                              )}
                            </TD>
                          )}
                          <TD className="hidden whitespace-nowrap text-[13px] text-muted-foreground md:table-cell">
                            {itemsLabel(row.kind, row.itemCount, lang)}
                            {row.totalBytes > 0 && <span className="text-subtle"> · {bytes(row.totalBytes, lang)}</span>}
                          </TD>
                          <TD className="hidden md:table-cell">
                            <span className="flex items-center gap-2">
                              <StateBadge row={row} lang={lang} />
                              {row.viewMode === "timed" && row.viewSeconds ? (
                                <Badge tone="amber">
                                  <Timer /> {shortDuration(row.viewSeconds, lang)}
                                </Badge>
                              ) : null}
                              {row.protect && (
                                <Tooltip content={t.protected}>
                                  <Lock className="size-3.5 text-subtle" />
                                </Tooltip>
                              )}
                            </span>
                          </TD>
                          <TD align="right" className="font-display tabular text-[18px]">{count(row.deliveries, lang)}</TD>
                          <TD className="hidden whitespace-nowrap text-[13px] text-muted-foreground xl:table-cell">
                            {relativeTime(row.createdAt, undefined, lang)}
                          </TD>
                          <TD align="right">
                            <CopyLink link={row.link} />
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
                <span>{t.range((data.page - 1) * data.pageSize + 1, Math.min(data.page * data.pageSize, data.total), data.total)}</span>
                <div className="flex gap-2">
                  <Button variant="secondary" size="sm" disabled={data.page <= 1} onClick={() => setFilters((f) => ({ ...f, page: f.page - 1 }))}>
                    <ChevronLeft /> {t.newer}
                  </Button>
                  <Button variant="secondary" size="sm" disabled={data.page >= pages} onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}>
                    {t.older} <ChevronRight />
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </PageSection>
    </>
  );
}
