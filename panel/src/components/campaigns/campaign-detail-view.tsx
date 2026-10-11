"use client";

import {
  AlertTriangle,
  ArrowLeft,
  Copy,
  CopyPlus,
  ExternalLink,
  Link2,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  RefreshCw,
  Square,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import * as React from "react";
import { toast } from "sonner";
import { BotAvatar } from "@/components/bots/bot-avatar";
import { ChannelAvatar } from "@/components/channels/channel-avatar";
import { useLang } from "@/components/i18n/lang-provider";
import { ActivityChart } from "@/components/overview/activity-chart";
import { PageHeader, PageSection, SectionTitle } from "@/components/shell/page";
import { Badge, StatusDot } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, ProgressDashes, Stat } from "@/components/ui/data";
import { Dialog, DialogClose, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Corners } from "@/components/ui/marks";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Reveal } from "@/components/ui/reveal";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip } from "@/components/ui/tooltip";
import { api, ApiError, errorMessage } from "@/lib/api";
import { useBots } from "@/lib/bots";
import {
  money,
  pace,
  priorityLabel,
  statusLine,
  statusTones,
  useCampaign,
  useCampaignMutation,
  viaLabel,
  type CampaignRow,
} from "@/lib/campaigns";
import { healthLabel, healthTones, useChannels } from "@/lib/channels";
import { copyText } from "@/lib/clipboard";
import { useContentPage } from "@/lib/content";
import { count } from "@/lib/format";
import { digits, ltr, type Copy as Words } from "@/lib/i18n";
import { useBrowserValue } from "@/lib/hooks";
import { useMe } from "@/lib/session";
import { dateTime, fromNow } from "@/lib/time";
import { cn } from "@/lib/utils";
import { CampaignDialog } from "./campaign-dialog";

/** Hairlines between four stat cells laid out 2×2 on narrow screens and 4 across on wide ones. */
const statCell = ["border-e border-b xl:border-b-0", "border-b xl:border-e xl:border-b-0", "border-e", ""];


const COPY: Words<{
  report: string;
  qrAlt: string;
  reportText: string;
  copyLink: string;
  reportLink: string;
  open: string;
  newLinkTip: string;
  newLinkDone: string;
  newLinkText: string;
  newLink: string;
  deleteTitle: (name: string) => string;
  deleteText: string;
  deleteJoins: (n: string) => string;
  deleteChannel: string;
  keep: string;
  deleted: (name: string) => string;
  delete: string;
  missing: string;
  missingText: string;
  campaigns: string;
  starts: (when: string) => string;
  started: (when: string) => string;
  pausedDone: string;
  resumedDone: string;
  pause: string;
  resume: string;
  change: string;
  more: string;
  again: string;
  copyReport: string;
  stoppedDone: string;
  endNow: string;
  lostTitle: (title: string) => string;
  lostText: (bots: string) => string;
  theBot: string;
  channels: string;
  stayed: string;
  joins: string;
  progressLabel: string;
  due: (n: string) => string;
  startsIn: (when: string) => string;
  endsAt: (date: string, when: string) => string;
  endedAt: (date: string) => string;
  stats: {
    joinedToday: string;
    ofCap: (n: string) => string;
    workspaceDay: string;
    left: string;
    ofJoined: (percent: string) => string;
    noted: string;
    stayedDay: string;
    ofDay: (stayed: string, joined: string) => string;
    afterDay: string;
    costPerJoin: string;
    stayedWeek: string;
    weekShare: (percent: string) => string;
    of: (stayed: string, joined: string) => string;
    afterWeek: string;
  };
  perDay: string;
  perDayText: (left: string) => string;
  unit: [string, string];
  notStarted: string;
  noJoins: string;
  fromFirstDay: string;
  everyJoin: string;
  botsAndLinks: string;
  ready: string;
  campaignLink: string;
  revoked: string;
  madeAtStart: string;
  noLinkYet: string;
  requestsCount: string;
  howJoined: string;
  nobody: string;
  stillIn: (n: string) => string;
  terms: string;
  target: string;
  targetValue: (n: string, net: boolean) => string;
  none: string;
  ends: string;
  atTarget: string;
  dailyCap: string;
  noLimit: string;
  priority: string;
  shownFor: string;
  allContent: string;
  price: string;
  notRecorded: string;
}> = {
  en: {
    report: "Sponsor’s report",
    qrAlt: "QR code of the report link",
    reportText: "A private page, no sign-in: joins over time, who stayed, and progress. Bots and prices aren’t on it.",
    copyLink: "Copy link",
    reportLink: "Report link",
    open: "Open",
    newLinkTip: "Make a new link; the old one stops working",
    newLinkDone: "New report link",
    newLinkText: "The old one doesn’t open any more.",
    newLink: "New link",
    deleteTitle: (name) => `Delete “${name}”?`,
    deleteText: "Its joins, leaves and report page go with it. Ending it keeps all of that.",
    deleteJoins: (n) => `· ${n} credited joins are deleted.`,
    deleteChannel: "· The sponsor’s channel stays with its bots, switched off.",
    keep: "Keep it",
    deleted: (name) => `${name} was deleted`,
    delete: "Delete",
    missing: "This campaign doesn’t exist",
    missingText: "It may have been deleted. Every campaign is on the Campaigns page.",
    campaigns: "Campaigns",
    starts: (when) => `starts ${when}`,
    started: (when) => `started ${when}`,
    pausedDone: "Paused: the sponsor is out of the gate",
    resumedDone: "Running again",
    pause: "Pause",
    resume: "Resume",
    change: "Change",
    more: "More actions",
    again: "Run it again",
    copyReport: "Copy the report link",
    stoppedDone: "Ended: the sponsor is out of the gate",
    endNow: "End it now",
    lostTitle: (title) => `Paused: the bot can’t check who joined ${title}`,
    lostText: (bots) => `Make ${bots} an admin of the channel with “Invite users via link”. It resumes on its own within a minute.`,
    theBot: "the bot",
    channels: "Channels",
    stayed: "Members who stayed",
    joins: "Joins",
    progressLabel: "Progress to the target",
    due: (n) => `(${n} due by now)`,
    startsIn: (when) => `Starts ${when}`,
    endsAt: (date, when) => `Ends ${date} · ${when}`,
    endedAt: (date) => `Ended ${date}`,
    stats: {
      joinedToday: "Joined today",
      ofCap: (n) => `Of ${n} a day at most`,
      workspaceDay: "In your workspace’s day",
      left: "Left again",
      ofJoined: (percent) => `${percent} of everyone who joined`,
      noted: "Noted while the bot is an admin",
      stayedDay: "Stayed a day",
      ofDay: (stayed, joined) => `${stayed} of ${joined} who joined a day ago`,
      afterDay: "Shows after the first day",
      costPerJoin: "Cost per join",
      stayedWeek: "Stayed a week",
      weekShare: (percent) => `Stayed a week: ${percent}`,
      of: (stayed, joined) => `${stayed} of ${joined}`,
      afterWeek: "Shows after the first week",
    },
    perDay: "Joins per day",
    perDayText: (left) => `Since it started, in your workspace’s time zone. ${left} left again so far.`,
    unit: ["join", "joins"],
    notStarted: "Not started yet",
    noJoins: "No joins yet",
    fromFirstDay: "Joins show up here from the first day.",
    everyJoin: "Every join through its link, or while the gate asks, counts here.",
    botsAndLinks: "Bots and links",
    ready: "Ready",
    campaignLink: "Campaign link",
    revoked: "Its link was revoked when it ended.",
    madeAtStart: "Its link is made when it starts.",
    noLinkYet: "No link of its own yet: joins through the gate still count.",
    requestsCount: "Join requests count as joined",
    howJoined: "How people joined",
    nobody: "Nobody yet.",
    stillIn: (n) => `${n} are still in the channel, as far as the bot can see.`,
    terms: "Terms",
    target: "Target",
    targetValue: (n, net) => `${n} ${net ? "members (net)" : "joins"}`,
    none: "None",
    ends: "Ends",
    atTarget: "At the target",
    dailyCap: "A day, at most",
    noLimit: "No limit",
    priority: "Priority",
    shownFor: "Shown for",
    allContent: "All content",
    price: "Price",
    notRecorded: "Not recorded",
  },
  fa: {
    report: "گزارش اسپانسر",
    qrAlt: "کد QR لینک گزارش",
    reportText: "صفحه‌ای خصوصی، بدون ورود: عضویت‌ها در طول زمان، کسانی که ماندند و پیشرفت. ربات‌ها و قیمت در آن نیست.",
    copyLink: "کپی لینک",
    reportLink: "لینک گزارش",
    open: "باز کردن",
    newLinkTip: "لینک تازه بسازید؛ لینک قبلی از کار می‌افتد",
    newLinkDone: "لینک گزارش تازه",
    newLinkText: "لینک قبلی دیگر باز نمی‌شود.",
    newLink: "لینک تازه",
    deleteTitle: (name) => `«${name}» حذف شود؟`,
    deleteText: "عضویت‌ها، ترک‌ها و صفحهٔ گزارشش هم با آن می‌روند. تمام کردنش همهٔ این‌ها را نگه می‌دارد.",
    deleteJoins: (n) => `· ${n} عضویت ثبت‌شده پاک می‌شود.`,
    deleteChannel: "· کانال اسپانسر با ربات‌هایش می‌ماند، خاموش.",
    keep: "نگه دار",
    deleted: (name) => `${name} حذف شد`,
    delete: "حذف",
    missing: "این کمپین وجود ندارد",
    missingText: "شاید حذف شده باشد. همهٔ کمپین‌ها در صفحهٔ کمپین‌ها هستند.",
    campaigns: "کمپین‌ها",
    starts: (when) => `شروع ${when}`,
    started: (when) => `شروع‌شده ${when}`,
    pausedDone: "متوقف شد: اسپانسر از قفل عضویت بیرون است",
    resumedDone: "دوباره در حال اجرا",
    pause: "توقف",
    resume: "ادامه",
    change: "تغییر",
    more: "کارهای بیشتر",
    again: "اجرای دوباره",
    copyReport: "کپی لینک گزارش",
    stoppedDone: "تمام شد: اسپانسر از قفل عضویت بیرون است",
    endNow: "همین حالا تمامش کن",
    lostTitle: (title) => `متوقف: ربات نمی‌تواند بررسی کند چه کسی عضو ${title} شده`,
    lostText: (bots) => `${bots} را با «Invite users via link» ادمین کانال کنید. ظرف یک دقیقه خودش ادامه پیدا می‌کند.`,
    theBot: "ربات",
    channels: "کانال‌ها",
    stayed: "عضوهایی که ماندند",
    joins: "عضویت‌ها",
    progressLabel: "پیشرفت تا هدف",
    due: (n) => `(${n} تا الان باید می‌شد)`,
    startsIn: (when) => `شروع ${when}`,
    endsAt: (date, when) => `پایان ${date} · ${when}`,
    endedAt: (date) => `پایان‌یافته ${date}`,
    stats: {
      joinedToday: "عضو امروز",
      ofCap: (n) => `از حداکثر ${n} در روز`,
      workspaceDay: "در روز فضای کاری شما",
      left: "دوباره ترک کردند",
      ofJoined: (percent) => `${percent} از همهٔ کسانی که عضو شدند`,
      noted: "وقتی ربات ادمین است ثبت می‌شود",
      stayedDay: "یک روز ماندند",
      ofDay: (stayed, joined) => `${stayed} از ${joined} نفری که دیروز عضو شدند`,
      afterDay: "بعد از روز اول نمایش داده می‌شود",
      costPerJoin: "هزینهٔ هر عضو",
      stayedWeek: "یک هفته ماندند",
      weekShare: (percent) => `یک هفته ماندند: ${percent}`,
      of: (stayed, joined) => `${stayed} از ${joined}`,
      afterWeek: "بعد از هفتهٔ اول نمایش داده می‌شود",
    },
    perDay: "عضویت در هر روز",
    perDayText: (left) => `از شروع، به وقت فضای کاری شما. تا الان ${left} نفر دوباره ترک کرده‌اند.`,
    unit: ["عضویت", "عضویت"],
    notStarted: "هنوز شروع نشده",
    noJoins: "هنوز عضویتی نیست",
    fromFirstDay: "عضویت‌ها از روز اول اینجا دیده می‌شوند.",
    everyJoin: "هر عضویت از راه لینکش، یا وقتی قفل عضویت می‌خواهد، اینجا شمرده می‌شود.",
    botsAndLinks: "ربات‌ها و لینک‌ها",
    ready: "آماده",
    campaignLink: "لینک کمپین",
    revoked: "لینکش وقتی تمام شد باطل شد.",
    madeAtStart: "لینکش وقتی شروع شود ساخته می‌شود.",
    noLinkYet: "هنوز لینک خودش را ندارد: عضویت از راه قفل عضویت باز هم شمرده می‌شود.",
    requestsCount: "درخواست عضویت، عضویت حساب می‌شود",
    howJoined: "افراد چطور عضو شدند",
    nobody: "هنوز کسی نیست.",
    stillIn: (n) => `تا جایی که ربات می‌بیند، ${n} نفر هنوز در کانال‌اند.`,
    terms: "شرایط",
    target: "هدف",
    targetValue: (n, net) => `${n} ${net ? "عضو (خالص)" : "عضویت"}`,
    none: "ندارد",
    ends: "پایان",
    atTarget: "با رسیدن به هدف",
    dailyCap: "حداکثر در روز",
    noLimit: "بدون محدودیت",
    priority: "اولویت",
    shownFor: "نمایش برای",
    allContent: "همهٔ محتوا",
    price: "قیمت",
    notRecorded: "ثبت نشده",
  },
};

function Cell({ title, aside, children, className }: { title: string; aside?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("bg-background px-6 py-6 sm:px-7", className)}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="font-mono text-xs tracking-wide text-subtle uppercase">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2 text-[13.5px]">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 text-end">{children}</span>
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

/** The private page for the sponsor: the link, its QR code, open and reset. */
function ReportCell({ campaign, canManage }: { campaign: CampaignRow; canManage: boolean }) {
  const origin = useBrowserValue(() => window.location.origin, "");
  const [qr, setQr] = React.useState<string | null>(null);
  const url = `${origin}${campaign.reportPath}`;
  React.useEffect(() => {
    if (!origin) return;
    QRCode.toDataURL(url, { margin: 1, width: 240, color: { dark: "#0a0a0a", light: "#ffffff" } }).then(setQr, () => setQr(null));
  }, [origin, url]);
  const reset = useCampaignMutation<void>(() => api<CampaignRow>(`/campaigns/${campaign.id}/report-link`, { method: "POST" }));
  const t = COPY[useLang()];

  return (
    <Cell title={t.report}>
      <div className="flex gap-4">
        <div className="grid size-[92px] shrink-0 place-items-center rounded-xl border border-border bg-white p-1.5">
          {qr && (
            // eslint-disable-next-line @next/next/no-img-element -- a data URL made in the browser
            <img src={qr} alt={t.qrAlt} className="size-full" />
          )}
        </div>
        <div className="grid min-w-0 content-start gap-2">
          <p className="text-[12.5px] leading-relaxed text-muted-foreground">{t.reportText}</p>
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant="secondary" className="h-7 px-2.5 text-xs" onClick={() => copyText(url, t.reportLink)}>
              <Copy /> {t.copyLink}
            </Button>
            <Button asChild size="sm" variant="secondary" className="h-7 px-2.5 text-xs">
              <a href={campaign.reportPath} target="_blank" rel="noreferrer">
                <ExternalLink /> {t.open}
              </a>
            </Button>
            {canManage && (
              <Tooltip content={t.newLinkTip}>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2.5 text-xs"
                  loading={reset.isPending}
                  onClick={() => reset.mutate(undefined, { onSuccess: () => toast.success(t.newLinkDone, { description: t.newLinkText }) })}
                >
                  <RefreshCw /> {t.newLink}
                </Button>
              </Tooltip>
            )}
          </div>
        </div>
      </div>
    </Cell>
  );
}

function DeleteDialog({ campaign, open, onOpenChange }: { campaign: CampaignRow; open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const remove = useCampaignMutation<void, void>(() => api<void>(`/campaigns/${campaign.id}`, { method: "DELETE" }));
  const lang = useLang();
  const t = COPY[lang];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={t.deleteTitle(campaign.name)} description={t.deleteText}>
        <ul className="grid gap-2 text-[13.5px] text-muted-foreground">
          <li>{t.deleteJoins(count(campaign.joins, lang))}</li>
          <li>{t.deleteChannel}</li>
        </ul>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">{t.keep}</Button>
          </DialogClose>
          <Button
            variant="danger"
            loading={remove.isPending}
            onClick={() =>
              remove.mutate(undefined, {
                onSuccess: () => {
                  toast.success(t.deleted(campaign.name));
                  router.replace("/campaigns");
                },
                onError: (e) => toast.error(errorMessage(e)),
              })
            }
          >
            <Trash2 /> {t.delete}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function CampaignDetailView({ id }: { id: string }) {
  const { data, error, isLoading } = useCampaign(id);
  const { data: me } = useMe();
  const { data: list } = useBots();
  const { data: channelList } = useChannels(null);
  const { data: contentPage } = useContentPage({ bot: null, q: "", category: null, state: "all", page: 1 });
  const [editing, setEditing] = React.useState(false);
  const [again, setAgain] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const now = useNow();
  const canManage = !!me?.user.can.manage;
  const timeZone = me?.workspace.timeZone ?? "UTC";
  const lang = useLang();
  const t = COPY[lang];
  const action = useCampaignMutation<string>((path) => api<CampaignRow>(`/campaigns/${id}/${path}`, { method: "POST" }));
  const run = (path: string, done: string) =>
    action.mutate(path, { onSuccess: () => toast.success(done), onError: (e) => toast.error(errorMessage(e)) });

  React.useEffect(() => {
    if (data) document.title = `${data.campaign.name} · Sponsor Bot`;
  }, [data]);

  if (error instanceof ApiError && error.status === 404)
    return (
      <PageSection className="py-24">
        <EmptyState
          icon={<AlertTriangle />}
          title={t.missing}
          description={t.missingText}
          action={
            <Button asChild variant="secondary">
              <Link href="/campaigns">
                <ArrowLeft /> {t.campaigns}
              </Link>
            </Button>
          }
        />
      </PageSection>
    );

  if (isLoading || !data)
    return (
      <div className="grid gap-4 px-6 pt-12 sm:px-8 lg:px-10">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-11 w-96" />
        <Skeleton className="h-40" />
      </div>
    );

  const c = data.campaign;
  const p = pace(c, lang);
  const broken = c.bots.filter((b) => b.health !== "ready");
  const share = c.target ? Math.min(1, c.progress / c.target) : null;
  const costPerJoin = c.price && c.joins > 0 ? c.price / c.joins : null;
  const r = data.retention;
  const percent = (part: number, whole: number) => (whole > 0 ? digits(lang, `${Math.round((part / whole) * 100)}%`) : "—");

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <Link href="/campaigns" className="focus-ring inline-flex items-center gap-1.5 rounded hover:text-foreground">
              <ArrowLeft className="size-3.5" /> {t.campaigns}
            </Link>
            <span className="text-border-strong">/</span>
            <Badge tone={c.status === "paused" && c.pausedFor === "lostRights" ? "rose" : statusTones[c.status]} pulse={c.status === "running"} dot={c.status !== "running"}>
              {statusLine(c, lang)}
            </Badge>
          </>
        }
        title={
          <span className="flex items-center gap-4">
            <ChannelAvatar channel={{ id: c.photoChannelId ?? undefined, title: c.chatTitle, hasPhoto: !!c.photoChannelId }} size={52} />
            <span className="min-w-0 truncate">{c.name}</span>
          </span>
        }
        description={
          <>
            {c.chatTitle}
            {c.chatUsername && (
              // The gap sits on the page's side; the username itself reads left to right.
              <span className="ms-1.5 font-mono text-[14px] text-foreground">
                <span dir="ltr">@{c.chatUsername}</span>
              </span>
            )}
            <span className="mx-2 text-border-strong">·</span>
            {c.status === "scheduled" ? t.starts(dateTime(c.startsAt, timeZone, lang)) : t.started(dateTime(c.startedAt ?? c.startsAt, timeZone, lang))}
            {c.price !== null && (
              <>
                <span className="mx-2 text-border-strong">·</span>
                {money(c.price, c.currency, lang)}
              </>
            )}
          </>
        }
        actions={
          canManage && (
            <>
              {c.status === "running" && (
                <Button variant="secondary" onClick={() => run("pause", t.pausedDone)} loading={action.isPending && action.variables === "pause"}>
                  <Pause /> {t.pause}
                </Button>
              )}
              {c.status === "paused" && (
                <Button onClick={() => run("resume", t.resumedDone)} loading={action.isPending && action.variables === "resume"}>
                  <Play /> {t.resume}
                </Button>
              )}
              <Button variant="secondary" onClick={() => setEditing(true)}>
                <Pencil /> {t.change}
              </Button>
              <Menu>
                <MenuTrigger asChild>
                  <Button variant="secondary" size="icon" aria-label={t.more}>
                    <MoreHorizontal />
                  </Button>
                </MenuTrigger>
                <MenuContent align="end" className="w-[230px]">
                  <MenuItem onSelect={() => setAgain(true)}>
                    <CopyPlus /> {t.again}
                  </MenuItem>
                  <MenuItem onSelect={() => copyText(`${window.location.origin}${c.reportPath}`, t.reportLink)}>
                    <Link2 /> {t.copyReport}
                  </MenuItem>
                  {c.status !== "finished" && (
                    <>
                      <MenuSeparator />
                      <MenuItem onSelect={() => run("stop", t.stoppedDone)}>
                        <Square /> {t.endNow}
                      </MenuItem>
                    </>
                  )}
                  <MenuSeparator />
                  <MenuItem tone="danger" onSelect={() => setDeleting(true)}>
                    <Trash2 /> {t.delete}
                  </MenuItem>
                </MenuContent>
              </Menu>
            </>
          )
        }
      />

      {c.status === "paused" && c.pausedFor === "lostRights" && (
        <PageSection className="pb-0">
          <div className="flex flex-col gap-3 rounded-xl border border-rose/25 bg-rose-soft px-5 py-4 text-rose-text sm:flex-row sm:items-center">
            <AlertTriangle className="size-5 shrink-0" />
            <div className="flex-1 text-[13.5px]">
              <div className="font-medium">{t.lostTitle(c.chatTitle)}</div>
              <div className="mt-0.5 opacity-90">
                {t.lostText(
                  broken.map((b) => (lang === "fa" ? ltr(`@${b.botUsername}`) : `@${b.botUsername}`)).join(lang === "fa" ? " و " : " and ") || t.theBot,
                )}
              </div>
            </div>
            <Button asChild size="sm" variant="secondary">
              <Link href="/channels">{t.channels}</Link>
            </Button>
          </div>
        </PageSection>
      )}

      <PageSection className="pb-0">
        <div className="relative grid grid-cols-1 border border-border lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Corners />
          <Reveal className="border-b border-border px-6 py-7 sm:px-8 lg:border-e lg:border-b-0">
            <div className="font-mono text-xs tracking-wide text-subtle uppercase">{c.countNet ? t.stayed : t.joins}</div>
            <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="font-display tabular text-[clamp(56px,7vw,84px)] leading-none font-medium">{count(c.progress, lang)}</span>
              {c.target && <span className="font-display text-[28px] text-muted-foreground">/ {count(c.target, lang)}</span>}
              {share !== null && <span className="ms-auto font-mono text-[13px] text-muted-foreground">{digits(lang, `${Math.round(share * 100)}%`)}</span>}
            </div>
            {c.target && <ProgressDashes total={30} done={Math.min(30, Math.round((share ?? 0) * 30))} className="mt-5" label={t.progressLabel} />}
            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[13px] text-muted-foreground">
              {p && (
                <span className={cn("inline-flex items-center gap-1.5", p.tone === "green" ? "text-green-text" : p.tone === "amber" ? "text-amber-text" : "")}>
                  <StatusDot tone={p.tone === "neutral" ? "blue" : p.tone} /> {p.text} {t.due(count(c.expected ?? 0, lang))}
                </span>
              )}
              {c.status === "scheduled" && <span>{t.startsIn(fromNow(c.startsAt, now, lang))}</span>}
              {c.endsAt && c.status !== "finished" && <span>{t.endsAt(dateTime(c.endsAt, timeZone, lang), fromNow(c.endsAt, now, lang))}</span>}
              {c.status === "finished" && c.finishedAt && <span>{t.endedAt(dateTime(c.finishedAt, timeZone, lang))}</span>}
            </div>
          </Reveal>
          <Reveal delay={0.06}>
            <ReportCell campaign={c} canManage={canManage} />
          </Reveal>
        </div>
      </PageSection>

      <PageSection className="pb-0">
        <div className="relative grid grid-cols-2 border border-border xl:grid-cols-4">
          <Corners />
          {[
            {
              label: t.stats.joinedToday,
              value: count(c.joinsToday, lang),
              hint: c.dailyCap ? t.stats.ofCap(count(c.dailyCap, lang)) : t.stats.workspaceDay,
              tone: "blue" as const,
            },
            {
              label: t.stats.left,
              value: count(c.left, lang),
              hint: c.joins > 0 ? t.stats.ofJoined(percent(c.left, c.joins)) : t.stats.noted,
              tone: "rose" as const,
            },
            {
              label: t.stats.stayedDay,
              value: percent(r.stayed1, r.joined1),
              hint: r.joined1 ? t.stats.ofDay(count(r.stayed1, lang), count(r.joined1, lang)) : t.stats.afterDay,
              tone: "green" as const,
            },
            {
              label: costPerJoin !== null ? t.stats.costPerJoin : t.stats.stayedWeek,
              value:
                costPerJoin !== null
                  ? money(Number(costPerJoin.toFixed(c.currency === "IRT" ? 0 : 3)), c.currency, lang)
                  : percent(r.stayed7, r.joined7),
              hint:
                costPerJoin !== null
                  ? t.stats.weekShare(percent(r.stayed7, r.joined7))
                  : r.joined7
                    ? t.stats.of(count(r.stayed7, lang), count(r.joined7, lang))
                    : t.stats.afterWeek,
              tone: "violet" as const,
            },
          ].map((stat, i) => (
            <Reveal key={i} delay={i * 0.05} className={cn("border-border px-5 py-6 sm:px-8", statCell[i])}>
              <Stat label={stat.label} value={stat.value} hint={stat.hint} tone={stat.tone} />
            </Reveal>
          ))}
        </div>
      </PageSection>

      <PageSection className="pb-0">
        <SectionTitle title={t.perDay} description={t.perDayText(count(c.left, lang))} />
        <div className="relative border border-border px-4 pt-6 pb-2 sm:px-6">
          <Corners />
          <ActivityChart
            series={data.joinsByDay}
            unit={t.unit}
            emptyTitle={c.status === "scheduled" ? t.notStarted : t.noJoins}
            emptyText={c.status === "scheduled" ? t.fromFirstDay : t.everyJoin}
          />
        </div>
      </PageSection>

      <PageSection>
        <div className="relative">
          <Corners />
          <div className="grid grid-cols-1 gap-px border border-border bg-border lg:grid-cols-3">
            <Cell title={t.botsAndLinks}>
              <ul className="divide-y divide-border">
                {c.bots.map((b) => {
                  const bot = list?.bots.find((x) => x.id === b.botId);
                  return (
                    <li key={b.botId} className="grid gap-1.5 py-2.5">
                      <div className="flex items-center gap-2.5">
                        {bot && <BotAvatar bot={bot} size={24} />}
                        <span dir="ltr" className="min-w-0 flex-1 truncate text-start font-mono text-[12.5px] rtl:text-end">
                          @{b.botUsername}
                        </span>
                        {b.health && (
                          <Badge tone={healthTones[b.health]} dot>
                            {b.health === "ready" ? t.ready : healthLabel(b.health, lang)}
                          </Badge>
                        )}
                      </div>
                      {b.link ? (
                        <button
                          type="button"
                          onClick={() => copyText(b.link!, t.campaignLink)}
                          className="focus-ring flex items-center gap-1.5 rounded ps-[34px] text-start font-mono text-[11.5px] text-muted-foreground hover:text-foreground"
                        >
                          <span dir="ltr" className="truncate">
                            {b.link}
                          </span>
                          <Copy className="size-3 shrink-0" />
                        </button>
                      ) : (
                        <span className="ps-[34px] text-[11.5px] text-subtle">
                          {c.status === "finished" ? t.revoked : c.status === "scheduled" ? t.madeAtStart : t.noLinkYet}
                        </span>
                      )}
                      {b.countRequests && <span className="ps-[34px] text-[11.5px] text-muted-foreground">{t.requestsCount}</span>}
                    </li>
                  );
                })}
              </ul>
            </Cell>
            <Cell title={t.howJoined}>
              {data.via.length === 0 ? (
                <p className="text-[13px] text-muted-foreground">{t.nobody}</p>
              ) : (
                <div className="grid gap-3">
                  {data.via.map((v) => (
                    <div key={v.via}>
                      <div className="flex items-baseline justify-between text-[13px]">
                        <span>{viaLabel(v.via, lang)}</span>
                        <span className="font-mono text-[12px] text-muted-foreground">{count(v.count, lang)}</span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-blue" style={{ width: `${(v.count / Math.max(1, c.joins)) * 100}%` }} />
                      </div>
                    </div>
                  ))}
                  <p className="text-[12px] text-muted-foreground">{t.stillIn(count(r.stillIn, lang))}</p>
                </div>
              )}
            </Cell>
            <Cell
              title={t.terms}
              aside={
                canManage && (
                  <Button size="sm" variant="secondary" className="h-7 px-2.5 text-xs" onClick={() => setEditing(true)}>
                    <Pencil /> {t.change}
                  </Button>
                )
              }
            >
              <div className="divide-y divide-border">
                <Row label={t.target}>{c.target ? t.targetValue(count(c.target, lang), c.countNet) : t.none}</Row>
                <Row label={t.ends}>{c.endsAt ? dateTime(c.endsAt, timeZone, lang) : t.atTarget}</Row>
                <Row label={t.dailyCap}>{c.dailyCap ? count(c.dailyCap, lang) : t.noLimit}</Row>
                <Row label={t.priority}>{priorityLabel(c.priority, lang)}</Row>
                <Row label={t.shownFor}>{c.categories.length ? c.categories.join(lang === "fa" ? "، " : ", ") : t.allContent}</Row>
                <Row label={t.price}>{c.price !== null ? money(c.price, c.currency, lang) : t.notRecorded}</Row>
              </div>
            </Cell>
          </div>
        </div>
      </PageSection>

      <CampaignDialog
        open={editing}
        onOpenChange={setEditing}
        editing={c}
        bots={list?.bots ?? []}
        defaultBotId={null}
        channels={channelList?.channels ?? []}
        categories={contentPage?.categories ?? []}
        timeZone={timeZone}
      />
      <CampaignDialog
        open={again}
        onOpenChange={setAgain}
        template={c}
        bots={list?.bots ?? []}
        defaultBotId={null}
        channels={channelList?.channels ?? []}
        categories={contentPage?.categories ?? []}
        timeZone={timeZone}
      />
      <DeleteDialog campaign={c} open={deleting} onOpenChange={setDeleting} />
    </>
  );
}
