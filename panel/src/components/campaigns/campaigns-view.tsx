"use client";

import { AlertTriangle, Plus, Target } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { ChannelAvatar } from "@/components/channels/channel-avatar";
import { useLang } from "@/components/i18n/lang-provider";
import { PageHeader, PageSection } from "@/components/shell/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, ProgressDashes, Stat } from "@/components/ui/data";
import { Corners } from "@/components/ui/marks";
import { Reveal } from "@/components/ui/reveal";
import { ExportButton } from "@/components/ui/export-button";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TD, TH, THead, TRow } from "@/components/ui/table";
import { useBotScope } from "@/lib/bot-scope";
import { listExportUrl } from "@/lib/statistics";
import { useBots } from "@/lib/bots";
import { money, pace, statusLine, statusTones, useCampaigns, type CampaignRow } from "@/lib/campaigns";
import { useChannels } from "@/lib/channels";
import { useContentPage } from "@/lib/content";
import { count } from "@/lib/format";
import { digits, ltr, type Copy } from "@/lib/i18n";
import { useMe } from "@/lib/session";
import { dateTime, fromNow } from "@/lib/time";
import { cn } from "@/lib/utils";
import { CampaignDialog } from "./campaign-dialog";

/** Hairlines between four stat cells laid out 2×2 on narrow screens and 4 across on wide ones. */
const statCell = ["border-e border-b xl:border-b-0", "border-b xl:border-e xl:border-b-0", "border-e", ""];

const COPY: Copy<{
  progressLabel: string;
  timeGone: string;
  ofTarget: (progress: string, target: string) => React.ReactNode;
  net: string;
  timeShare: (progress: string, percent: string) => React.ReactNode;
  starts: (when: string) => string;
  ended: (when: string) => string;
  ends: (when: string) => string;
  untilTarget: string;
  stats: {
    running: string;
    scheduled: (n: number) => string;
    inGateNow: string;
    joinsToday: string;
    credited: string;
    booked: string;
    startedIn30: string;
    attention: string;
    lostRights: string;
  };
  summary: (n: number, username: string | null) => string;
  title: string;
  description: string;
  export: string;
  newCampaign: string;
  pausedOne: (name: string) => string;
  pausedMany: (n: number) => string;
  pausedReason: string;
  resumeHint: string;
  seeMissing: string;
  show: string;
  open: string;
  finished: string;
  all: string;
  nothingFinished: string;
  noCampaigns: string;
  nothingFinishedText: string;
  noCampaignsText: string;
  columns: { campaign: string; status: string; progress: string; when: string; today: string; price: string };
}> = {
  en: {
    progressLabel: "Progress to the target",
    timeGone: "Time gone",
    ofTarget: (progress, target) => (
      <>
        <span className="font-medium text-foreground tabular">{progress}</span> of {target}
      </>
    ),
    net: "· net",
    timeShare: (progress, percent) => (
      <>
        <span className="font-medium text-foreground tabular">{progress}</span> joins · {percent} of the time
      </>
    ),
    starts: (when) => `Starts ${when}`,
    ended: (when) => `Ended ${when}`,
    ends: (when) => `Ends ${when}`,
    untilTarget: "Until the target",
    stats: {
      running: "Running",
      scheduled: (n) => `${n} scheduled`,
      inGateNow: "In the gate right now",
      joinsToday: "Joins today",
      credited: "Credited to campaigns",
      booked: "Booked, 30 days",
      startedIn30: "Campaigns started in 30 days",
      attention: "Need attention",
      lostRights: "Paused: a bot lost its rights",
    },
    summary: (n, username) => `${n} running${username ? ` in @${username}` : ""}`,
    title: "Campaigns",
    description:
      "Sponsor slots you sold. Each runs in the gate with its own invite link, credits every join and leave, ends on its own, and has a private report page for the sponsor.",
    export: "Export CSV",
    newCampaign: "New campaign",
    pausedOne: (name) => `“${name}” is paused`,
    pausedMany: (n) => `${n} campaigns are paused`,
    pausedReason: ": a bot lost its admin rights in the sponsor’s channel.",
    resumeHint: "They resume on their own once the bot is an admin again with “Invite users via link”.",
    seeMissing: "See what’s missing",
    show: "Show",
    open: "Open",
    finished: "Finished",
    all: "All",
    nothingFinished: "Nothing finished yet",
    noCampaigns: "No campaigns yet",
    nothingFinishedText: "Campaigns land here when they reach their target or end date.",
    noCampaignsText: "Sold a sponsor slot? Add it here: the sponsor’s channel joins the gate, every join is counted, and it ends by itself.",
    columns: { campaign: "Campaign", status: "Status", progress: "Progress", when: "When", today: "Today", price: "Price" },
  },
  fa: {
    progressLabel: "پیشرفت تا هدف",
    timeGone: "زمان گذشته",
    ofTarget: (progress, target) => (
      <>
        <span className="font-medium text-foreground tabular">{progress}</span> از {target}
      </>
    ),
    net: "· خالص",
    timeShare: (progress, percent) => (
      <>
        <span className="font-medium text-foreground tabular">{progress}</span> عضویت · {percent} از زمان
      </>
    ),
    starts: (when) => `شروع ${when}`,
    ended: (when) => `پایان ${when}`,
    ends: (when) => `پایان ${when}`,
    untilTarget: "تا رسیدن به هدف",
    stats: {
      running: "در حال اجرا",
      scheduled: (n) => `${count(n, "fa")} زمان‌بندی‌شده`,
      inGateNow: "همین حالا در قفل عضویت",
      joinsToday: "عضویت امروز",
      credited: "به حساب کمپین‌ها",
      booked: "رزروشده، ۳۰ روز",
      startedIn30: "کمپین‌هایی که در ۳۰ روز شروع شدند",
      attention: "نیاز به رسیدگی",
      lostRights: "متوقف: رباتی دسترسی‌اش را از دست داده",
    },
    summary: (n, username) => `${count(n, "fa")} در حال اجرا${username ? ` در ${ltr(`@${username}`)}` : ""}`,
    title: "کمپین‌ها",
    description:
      "جایگاه‌های اسپانسری که فروخته‌اید. هر کدام با لینک دعوت خودش در قفل عضویت اجرا می‌شود، هر عضویت و ترک را حساب می‌کند، خودش تمام می‌شود و برای اسپانسر صفحهٔ گزارش خصوصی دارد.",
    export: "خروجی CSV",
    newCampaign: "کمپین تازه",
    pausedOne: (name) => `«${name}» متوقف شده`,
    pausedMany: (n) => `${count(n, "fa")} کمپین متوقف شده‌اند`,
    pausedReason: "؛ رباتی دسترسی ادمین خود را در کانال اسپانسر از دست داده است.",
    resumeHint: "وقتی ربات دوباره با «Invite users via link» ادمین شود، خودشان ادامه پیدا می‌کنند.",
    seeMissing: "ببینید چه کم است",
    show: "نمایش",
    open: "باز",
    finished: "تمام‌شده",
    all: "همه",
    nothingFinished: "هنوز چیزی تمام نشده",
    noCampaigns: "هنوز کمپینی نیست",
    nothingFinishedText: "کمپین‌ها وقتی به هدف یا تاریخ پایانشان برسند اینجا می‌آیند.",
    noCampaignsText: "یک جایگاه اسپانسری فروخته‌اید؟ اینجا اضافه‌اش کنید: کانال اسپانسر به قفل عضویت می‌پیوندد، هر عضویت شمرده می‌شود و خودش تمام می‌شود.",
    columns: { campaign: "کمپین", status: "وضعیت", progress: "پیشرفت", when: "زمان", today: "امروز", price: "قیمت" },
  },
};

/** Progress towards the target as dashes, or (without a target) the time gone towards the end. */
export function CampaignProgress({ campaign, now, className }: { campaign: CampaignRow; now: number; className?: string }) {
  const { target, progress, startedAt, startsAt, endsAt, status } = campaign;
  const lang = useLang();
  const t = COPY[lang];
  if (target)
    return (
      <div className={cn("grid gap-1.5", className)}>
        <ProgressDashes total={14} done={Math.min(14, Math.round((progress / target) * 14))} label={t.progressLabel} />
        <div className="flex items-baseline gap-1.5 text-[12px] text-muted-foreground">
          {t.ofTarget(count(progress, lang), count(target, lang))}
          {campaign.countNet && <span className="text-subtle">{t.net}</span>}
        </div>
      </div>
    );
  const start = new Date(startedAt ?? startsAt).getTime();
  const end = endsAt ? new Date(endsAt).getTime() : start;
  const share = status === "scheduled" ? 0 : end > start ? Math.min(1, Math.max(0, (now - start) / (end - start))) : 1;
  return (
    <div className={cn("grid gap-1.5", className)}>
      <ProgressDashes total={14} done={Math.round(share * 14)} label={t.timeGone} />
      <div className="text-[12px] text-muted-foreground">{t.timeShare(count(progress, lang), digits(lang, `${Math.round(share * 100)}%`))}</div>
    </div>
  );
}

function useNow() {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

function When({ campaign, timeZone, now }: { campaign: CampaignRow; timeZone: string; now: number }) {
  const lang = useLang();
  const t = COPY[lang];
  if (campaign.status === "scheduled") return <>{t.starts(fromNow(campaign.startsAt, now, lang))}</>;
  if (campaign.status === "finished" && campaign.finishedAt) return <>{t.ended(dateTime(campaign.finishedAt, timeZone, lang))}</>;
  if (campaign.endsAt) return <>{t.ends(fromNow(campaign.endsAt, now, lang))}</>;
  return <>{t.untilTarget}</>;
}

export function CampaignsView() {
  const { botId } = useBotScope();
  const { data: list } = useBots();
  const { data: me } = useMe();
  const [state, setState] = React.useState<"open" | "finished" | "all">("open");
  const { data, isLoading } = useCampaigns(state, botId);
  const { data: channelList } = useChannels(botId);
  const { data: contentPage } = useContentPage({ bot: botId, q: "", category: null, state: "all", page: 1 });
  const [creating, setCreating] = React.useState(false);
  const now = useNow();
  const canManage = !!me?.user.can.manage;
  const bots = list?.bots ?? [];
  const scoped = bots.find((b) => b.id === botId);
  const timeZone = me?.workspace.timeZone ?? "UTC";
  const summary = data?.summary;
  const attention = data?.campaigns.filter((c) => c.status === "paused" && c.pausedFor === "lostRights") ?? [];
  const lang = useLang();
  const t = COPY[lang];

  const stats = [
    {
      label: t.stats.running,
      value: count(summary?.running ?? 0, lang),
      hint: summary?.scheduled ? t.stats.scheduled(summary.scheduled) : t.stats.inGateNow,
      tone: "green" as const,
    },
    { label: t.stats.joinsToday, value: count(summary?.joinsToday ?? 0, lang), hint: t.stats.credited, tone: "blue" as const },
    {
      label: t.stats.booked,
      value: summary?.booked[0] ? count(summary.booked[0].amount, lang) : count(0, lang),
      unit: summary?.booked[0]?.currency === "IRT" && lang === "fa" ? "تومان" : (summary?.booked[0]?.currency ?? "USDT"),
      hint:
        summary && summary.booked.length > 1
          ? `+ ${summary.booked.slice(1).map((m) => money(m.amount, m.currency, lang)).join(lang === "fa" ? "، " : ", ")}`
          : t.stats.startedIn30,
      tone: "violet" as const,
    },
    {
      label: t.stats.attention,
      value: count(summary?.attention ?? 0, lang),
      hint: t.stats.lostRights,
      tone: (summary?.attention ? "rose" : "neutral") as "rose" | "neutral",
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow={summary ? <Badge tone="outline">{t.summary(summary.running, scoped?.username ?? null)}</Badge> : undefined}
        title={t.title}
        description={t.description}
        actions={
          <>
            <ExportButton href={listExportUrl("campaigns", botId)} label={t.export} variant="secondary" />
            {canManage && bots.length > 0 && (
              <Button onClick={() => setCreating(true)}>
                <Plus /> {t.newCampaign}
              </Button>
            )}
          </>
        }
      />

      {attention.length > 0 && (
        <PageSection className="pb-0">
          <div className="flex flex-col gap-3 rounded-xl border border-rose/25 bg-rose-soft px-5 py-4 text-rose-text sm:flex-row sm:items-center">
            <AlertTriangle className="size-5 shrink-0" />
            <div className="flex-1 text-[13.5px]">
              <div className="font-medium">
                {attention.length === 1 ? t.pausedOne(attention[0].name) : t.pausedMany(attention.length)}
                {t.pausedReason}
              </div>
              <div className="mt-0.5 opacity-90">{t.resumeHint}</div>
            </div>
            <Button asChild size="sm" variant="secondary">
              <Link href={`/campaigns/${attention[0].id}`}>{t.seeMissing}</Link>
            </Button>
          </div>
        </PageSection>
      )}

      <PageSection className="pb-0">
        <div className="relative grid grid-cols-2 border border-border xl:grid-cols-4">
          <Corners />
          {stats.map((stat, i) => (
            <Reveal key={i} delay={i * 0.05} className={cn("border-border px-5 py-6 sm:px-8", statCell[i])}>
              <Stat
                label={stat.label}
                tone={stat.tone}
                hint={stat.hint}
                value={
                  <>
                    {stat.value}
                    {stat.unit && <span className="ms-1.5 inline-block font-sans text-sm font-normal tracking-normal text-muted-foreground">{stat.unit}</span>}
                  </>
                }
              />
            </Reveal>
          ))}
        </div>
      </PageSection>

      <PageSection>
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <Segmented
            label={t.show}
            value={state}
            onChange={setState}
            options={[
              { value: "open", label: t.open },
              { value: "finished", label: t.finished },
              { value: "all", label: t.all },
            ]}
          />
        </div>
        <div className="relative border border-border">
          <Corners />
          {isLoading || !data ? (
            <div className="grid gap-px">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-16 rounded-none" />
              ))}
            </div>
          ) : data.campaigns.length === 0 ? (
            <EmptyState
              className="py-14"
              icon={<Target />}
              title={state === "finished" ? t.nothingFinished : t.noCampaigns}
              description={state === "finished" ? t.nothingFinishedText : t.noCampaignsText}
              action={
                canManage && state !== "finished" && bots.length > 0 ? (
                  <Button onClick={() => setCreating(true)}>
                    <Plus /> {t.newCampaign}
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <Table>
              <THead>
                <TH>{t.columns.campaign}</TH>
                <TH>{t.columns.status}</TH>
                <TH className="hidden md:table-cell">{t.columns.progress}</TH>
                <TH className="hidden lg:table-cell">{t.columns.when}</TH>
                <TH align="right" className="hidden sm:table-cell">{t.columns.today}</TH>
                <TH align="right" className="hidden xl:table-cell">{t.columns.price}</TH>
              </THead>
              <tbody>
                {data.campaigns.map((c) => {
                  const p = pace(c, lang);
                  return (
                    <TRow key={c.id} href={`/campaigns/${c.id}`}>
                      <TD>
                        <span className="flex items-center gap-3">
                          <ChannelAvatar channel={{ id: c.photoChannelId ?? undefined, title: c.chatTitle, hasPhoto: !!c.photoChannelId }} size={36} />
                          <span className="min-w-0">
                            <span className="block max-w-[34ch] truncate font-medium">{c.name}</span>
                            <span className="block truncate text-[12px] text-muted-foreground">
                              {c.chatUsername ? (
                                <span dir="ltr" className="font-mono">
                                  @{c.chatUsername}
                                </span>
                              ) : (
                                c.chatTitle
                              )}
                              <span className="text-subtle">
                                {" "}
                                · <span dir="ltr">{c.bots.map((b) => `@${b.botUsername}`).join(", ")}</span>
                              </span>
                            </span>
                          </span>
                        </span>
                      </TD>
                      <TD>
                        <span className="grid justify-items-start gap-1">
                          <Badge tone={c.status === "paused" && c.pausedFor === "lostRights" ? "rose" : statusTones[c.status]} pulse={c.status === "running"} dot={c.status !== "running"}>
                            {statusLine(c, lang)}
                          </Badge>
                          {p && <span className={cn("text-[11.5px]", p.tone === "green" ? "text-green-text" : p.tone === "amber" ? "text-amber-text" : "text-muted-foreground")}>{p.text}</span>}
                        </span>
                      </TD>
                      <TD className="hidden w-[220px] md:table-cell">
                        <CampaignProgress campaign={c} now={now} />
                      </TD>
                      <TD className="hidden whitespace-nowrap text-[13px] text-muted-foreground lg:table-cell">
                        <When campaign={c} timeZone={timeZone} now={now} />
                      </TD>
                      <TD align="right" className="hidden font-display tabular text-[18px] sm:table-cell">{count(c.joinsToday, lang)}</TD>
                      <TD align="right" className="hidden whitespace-nowrap text-[13px] xl:table-cell">
                        {c.price !== null ? money(c.price, c.currency, lang) : <span className="text-subtle">—</span>}
                      </TD>
                    </TRow>
                  );
                })}
              </tbody>
            </Table>
          )}
        </div>
      </PageSection>

      <CampaignDialog
        open={creating}
        onOpenChange={setCreating}
        bots={bots}
        defaultBotId={botId}
        channels={channelList?.channels ?? []}
        categories={contentPage?.categories ?? []}
        timeZone={timeZone}
      />
    </>
  );
}
