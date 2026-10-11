"use client";

import { useQuery } from "@tanstack/react-query";
import { ExternalLink, Link2Off } from "lucide-react";
import * as React from "react";
import { useLang } from "@/components/i18n/lang-provider";
import { LangSwitch } from "@/components/i18n/lang-switch";
import { ActivityChart } from "@/components/overview/activity-chart";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { Badge, StatusDot } from "@/components/ui/badge";
import { CountUp, EmptyState, ProgressDashes, Stat } from "@/components/ui/data";
import { Corners, HatchDivider } from "@/components/ui/marks";
import { Reveal } from "@/components/ui/reveal";
import { Skeleton } from "@/components/ui/skeleton";
import { api, ApiError } from "@/lib/api";
import { finishLabel, pace, type SponsorReport } from "@/lib/campaigns";
import { count } from "@/lib/format";
import { digits, ltr, type Copy, type Lang } from "@/lib/i18n";
import { dateTime, fromNow } from "@/lib/time";
import { cn, initials, tintFor } from "@/lib/utils";

/** Hairlines between four stat cells laid out 2×2 on narrow screens and 4 across on wide ones. */
const statCell = ["border-e border-b xl:border-b-0", "border-b xl:border-e xl:border-b-0", "border-e", ""];

const COPY: Copy<{
  running: string;
  runningEnds: (when: string) => string;
  paused: string;
  starts: (when: string) => string;
  finished: string;
  title: string;
  subtitle: string;
  gone: string;
  goneText: string;
  started: (when: string) => string;
  ends: (when: string) => string;
  ended: (when: string) => string;
  stayed: string;
  members: string;
  of: (target: string) => string;
  progressLabel: string;
  ofTarget: (percent: string) => string;
  stillIn: string;
  stillInText: (joins: string, left: string) => string;
  shareLabel: string;
  stats: {
    joinedToday: string;
    sinceMidnight: string;
    stayedDay: string;
    stayedWeek: string;
    of: (stayed: string, joined: string) => string;
    afterDay: string;
    afterWeek: string;
    total: string;
    beforeLeaves: string;
    everyone: string;
  };
  perDay: string;
  zone: (zone: string) => string;
  unit: [string, string];
  notStarted: string;
  noJoins: string;
  asTheyHappen: string;
  howCounted: string;
  updated: (when: string) => string;
}> = {
  en: {
    running: "Running",
    runningEnds: (when) => `Running · ends ${when}`,
    paused: "Paused for now",
    starts: (when) => `Starts ${when}`,
    finished: "Finished",
    title: "Sponsor report",
    subtitle: " · sponsor report",
    gone: "This report link doesn’t work any more",
    goneText: "It may have been replaced with a new one. Ask whoever sent it for the current link.",
    started: (when) => `Started ${when}`,
    ends: (when) => `Ends ${when}`,
    ended: (when) => `Ended ${when}`,
    stayed: "New members who stayed",
    members: "New members",
    of: (target) => `of ${target}`,
    progressLabel: "Progress to the target",
    ofTarget: (percent) => `${percent} of the target`,
    stillIn: "Still in the channel",
    stillInText: (joins, left) => `of ${joins} who joined · ${left} left again`,
    shareLabel: "Share still in the channel",
    stats: {
      joinedToday: "Joined today",
      sinceMidnight: "Since midnight",
      stayedDay: "Stayed a day",
      stayedWeek: "Stayed a week",
      of: (stayed, joined) => `${stayed} of ${joined}`,
      afterDay: "Shows after the first day",
      afterWeek: "Shows after the first week",
      total: "Total joins",
      beforeLeaves: "Before leaves came off",
      everyone: "Everyone the campaign brought",
    },
    perDay: "Joins per day",
    zone: (zone) => `Times are in ${zone}.`,
    unit: ["join", "joins"],
    notStarted: "Not started yet",
    noJoins: "No joins yet",
    asTheyHappen: "Joins show up here as they happen.",
    howCounted:
      "A join counts when someone joins through this campaign’s own invite link, or joins while the bot asks them to. Everyone counts once. Leaves are noted as they happen, while the bot is an admin of the channel.",
    updated: (when) => `Updated ${when} · refreshes on its own every minute.`,
  },
  fa: {
    running: "در حال اجرا",
    runningEnds: (when) => `در حال اجرا · پایان ${when}`,
    paused: "فعلاً متوقف",
    starts: (when) => `شروع ${when}`,
    finished: "تمام‌شده",
    title: "گزارش اسپانسر",
    subtitle: " · گزارش اسپانسر",
    gone: "این لینک گزارش دیگر کار نمی‌کند",
    goneText: "شاید با لینک تازه‌ای جایگزین شده باشد. لینک فعلی را از کسی که فرستاده بخواهید.",
    started: (when) => `شروع ${when}`,
    ends: (when) => `پایان ${when}`,
    ended: (when) => `پایان‌یافته ${when}`,
    stayed: "عضوهای تازه‌ای که ماندند",
    members: "عضوهای تازه",
    of: (target) => `از ${target}`,
    progressLabel: "پیشرفت تا هدف",
    ofTarget: (percent) => `${percent} از هدف`,
    stillIn: "هنوز در کانال",
    stillInText: (joins, left) => `از ${joins} نفری که عضو شدند · ${left} نفر دوباره ترک کردند`,
    shareLabel: "سهم کسانی که هنوز در کانال‌اند",
    stats: {
      joinedToday: "عضو امروز",
      sinceMidnight: "از نیمه‌شب",
      stayedDay: "یک روز ماندند",
      stayedWeek: "یک هفته ماندند",
      of: (stayed, joined) => `${stayed} از ${joined}`,
      afterDay: "بعد از روز اول نمایش داده می‌شود",
      afterWeek: "بعد از هفتهٔ اول نمایش داده می‌شود",
      total: "کل عضویت‌ها",
      beforeLeaves: "پیش از کم شدن ترک‌ها",
      everyone: "همهٔ کسانی که کمپین آورد",
    },
    perDay: "عضویت در هر روز",
    zone: (zone) => `ساعت‌ها به وقت ${ltr(zone)} است.`,
    unit: ["عضویت", "عضویت"],
    notStarted: "هنوز شروع نشده",
    noJoins: "هنوز عضویتی نیست",
    asTheyHappen: "عضویت‌ها همان لحظه که رخ می‌دهند اینجا دیده می‌شوند.",
    howCounted:
      "عضویت وقتی حساب می‌شود که کسی از راه لینک دعوت خود این کمپین عضو شود، یا وقتی ربات از او بخواهد عضو شود. هر کس یک بار حساب می‌شود. ترک‌ها همان لحظه ثبت می‌شوند، تا وقتی ربات ادمین کانال است.",
    updated: (when) => `به‌روزشده ${when} · هر دقیقه خودش تازه می‌شود.`,
  },
};

const tints = {
  blue: "bg-blue-soft text-blue-text",
  green: "bg-green-soft text-green-text",
  violet: "bg-violet-soft text-violet-text",
  amber: "bg-amber-soft text-amber-text",
  rose: "bg-rose-soft text-rose-text",
} as const;

function ChannelPhoto({ token, title, hasPhoto }: { token: string; title: string; hasPhoto: boolean }) {
  const [failed, setFailed] = React.useState(false);
  if (hasPhoto && !failed)
    return (
      // eslint-disable-next-line @next/next/no-img-element -- served by the panel's API, public for this report
      <img src={`/api/reports/${token}/photo`} alt="" width={64} height={64} onError={() => setFailed(true)} className="size-16 shrink-0 rounded-full object-cover ring-1 ring-border" />
    );
  return (
    <span aria-hidden className={cn("grid size-16 shrink-0 place-items-center rounded-full text-[22px] font-semibold ring-1 ring-border", tints[tintFor(title)])}>
      {initials(title)}
    </span>
  );
}

function statusBadge(report: SponsorReport, now: number, lang: Lang) {
  const t = COPY[lang];
  switch (report.status) {
    case "running":
      return { tone: "green" as const, text: report.endsAt ? t.runningEnds(fromNow(report.endsAt, now, lang)) : t.running, pulse: true };
    case "paused":
      return { tone: "amber" as const, text: t.paused, pulse: false };
    case "scheduled":
      return { tone: "blue" as const, text: t.starts(fromNow(report.startsAt, now, lang)), pulse: false };
    default:
      return { tone: "neutral" as const, text: report.finishedFor ? finishLabel(report.finishedFor, lang) : t.finished, pulse: false };
  }
}

/**
 * The page a sponsor gets: their channel, the joins the campaign brought, how many stayed, and how close it is to the
 * target. Public behind its unguessable link; it shows no bot names and no price.
 */
export function SponsorReportView({ token }: { token: string }) {
  const { data, error, isLoading, dataUpdatedAt } = useQuery({
    queryKey: ["report", token],
    queryFn: ({ signal }) => api<SponsorReport>(`/reports/${token}`, { signal }),
    refetchInterval: 60_000,
    retry: (failures, e) => !(e instanceof ApiError && e.status === 404) && failures < 2,
  });
  const lang = useLang();
  const t = COPY[lang];
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  React.useEffect(() => {
    if (data) document.title = `${data.channelTitle} · ${data.name}`;
  }, [data]);

  const r = data?.retention;
  const percent = (part: number, whole: number) => (whole > 0 ? digits(lang, `${Math.round((part / whole) * 100)}%`) : "—");
  const status = data ? statusBadge(data, now, lang) : null;
  const p = data ? pace({ ...data, status: data.status }, lang) : null;
  const share = data?.target ? Math.min(1, data.progress / data.target) : null;

  return (
    <div className="min-h-dvh overflow-x-clip bg-background">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-[1120px] items-center justify-between gap-4 px-6 py-4">
          <div className="min-w-0 truncate text-[14px]">
            <span className="font-medium">{data?.workspace ?? t.title}</span>
            {data && <span className="text-muted-foreground">{t.subtitle}</span>}
          </div>
          <div className="flex items-center gap-1">
            <LangSwitch />
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1120px] border-x border-border">
        {error instanceof ApiError && error.status === 404 ? (
          <EmptyState
            className="py-28"
            icon={<Link2Off />}
            title={t.gone}
            description={t.goneText}
          />
        ) : isLoading || !data || !status ? (
          <div className="grid gap-4 px-6 py-12">
            <div className="flex items-center gap-4">
              <Skeleton className="size-16 rounded-full" />
              <Skeleton className="h-12 w-80" />
            </div>
            <Skeleton className="h-48" />
            <Skeleton className="h-64" />
          </div>
        ) : (
          <>
            <section className="flex flex-col gap-6 px-6 pt-12 pb-10 sm:px-10 md:flex-row md:items-end md:justify-between">
              <div className="flex min-w-0 items-center gap-5">
                <ChannelPhoto token={token} title={data.channelTitle} hasPhoto={data.hasPhoto} />
                <div className="min-w-0">
                  <Badge tone={status.tone} pulse={status.pulse} dot={!status.pulse}>
                    {status.text}
                  </Badge>
                  <h1 className="mt-3 truncate font-display text-[clamp(34px,5vw,54px)] leading-[1.02] font-medium">{data.channelTitle}</h1>
                  <p className="mt-2 text-[14.5px] text-muted-foreground">
                    {data.name}
                    {data.channelUsername && (
                      <a
                        href={`https://t.me/${data.channelUsername}`}
                        target="_blank"
                        rel="noreferrer"
                        className="focus-ring ms-2 inline-flex items-center gap-1 rounded font-mono text-[13px] text-foreground hover:underline"
                      >
                        <span dir="ltr">@{data.channelUsername}</span> <ExternalLink className="size-3" />
                      </a>
                    )}
                  </p>
                </div>
              </div>
              <div className="shrink-0 text-[13px] text-muted-foreground md:text-end">
                <div>
                  {data.startedAt ? t.started(dateTime(data.startedAt, data.timeZone, lang)) : t.starts(dateTime(data.startsAt, data.timeZone, lang))}
                </div>
                {data.finishedAt ? (
                  <div>{t.ended(dateTime(data.finishedAt, data.timeZone, lang))}</div>
                ) : (
                  data.endsAt && <div>{t.ends(dateTime(data.endsAt, data.timeZone, lang))}</div>
                )}
              </div>
            </section>
            <HatchDivider />

            <section className="relative grid grid-cols-1 border-b border-border lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
              <Reveal className="border-b border-border px-6 py-9 sm:px-10 lg:border-e lg:border-b-0">
                <div className="font-mono text-xs tracking-wide text-subtle uppercase">{data.countNet ? t.stayed : t.members}</div>
                <div className="mt-3 flex flex-wrap items-baseline gap-x-3">
                  <span className="font-display tabular text-[clamp(64px,9vw,112px)] leading-none font-medium">
                    <CountUp to={data.progress} />
                  </span>
                  {data.target && <span className="font-display text-[32px] text-muted-foreground">{t.of(count(data.target, lang))}</span>}
                </div>
                {data.target && share !== null && (
                  <>
                    <ProgressDashes total={32} done={Math.min(32, Math.round(share * 32))} className="mt-6" label={t.progressLabel} />
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[13px] text-muted-foreground">
                      <span>{t.ofTarget(digits(lang, `${Math.round(share * 100)}%`))}</span>
                      {p && (
                        <span className={cn("inline-flex items-center gap-1.5", p.tone === "green" ? "text-green-text" : p.tone === "amber" ? "text-amber-text" : "")}>
                          <StatusDot tone={p.tone === "neutral" ? "blue" : p.tone} /> {p.text}
                        </span>
                      )}
                    </div>
                  </>
                )}
              </Reveal>
              <Reveal delay={0.06} className="grid content-center gap-5 px-6 py-9 sm:px-10">
                <div>
                  <div className="font-mono text-xs tracking-wide text-subtle uppercase">{t.stillIn}</div>
                  <div className="mt-2 font-display tabular text-[44px] leading-none font-medium">{count(r!.stillIn, lang)}</div>
                  <div className="mt-1.5 text-[13px] text-muted-foreground">{t.stillInText(count(data.joins, lang), count(data.left, lang))}</div>
                </div>
                <ProgressDashes total={20} done={data.joins ? Math.round((r!.stillIn / data.joins) * 20) : 0} label={t.shareLabel} />
              </Reveal>
            </section>

            <section className="grid grid-cols-2 border-b border-border xl:grid-cols-4">
              {[
                { label: t.stats.joinedToday, value: count(data.joinsToday, lang), hint: t.stats.sinceMidnight, tone: "blue" as const },
                {
                  label: t.stats.stayedDay,
                  value: percent(r!.stayed1, r!.joined1),
                  hint: r!.joined1 ? t.stats.of(count(r!.stayed1, lang), count(r!.joined1, lang)) : t.stats.afterDay,
                  tone: "green" as const,
                },
                {
                  label: t.stats.stayedWeek,
                  value: percent(r!.stayed7, r!.joined7),
                  hint: r!.joined7 ? t.stats.of(count(r!.stayed7, lang), count(r!.joined7, lang)) : t.stats.afterWeek,
                  tone: "violet" as const,
                },
                {
                  label: t.stats.total,
                  value: count(data.joins, lang),
                  hint: data.countNet ? t.stats.beforeLeaves : t.stats.everyone,
                  tone: "neutral" as const,
                },
              ].map((stat, i) => (
                <Reveal key={i} delay={i * 0.05} className={cn("border-border px-6 py-7 sm:px-10", statCell[i])}>
                  <Stat label={stat.label} value={stat.value} hint={stat.hint} tone={stat.tone} />
                </Reveal>
              ))}
            </section>

            <section className="relative border-b border-border px-6 pt-8 pb-3 sm:px-10">
              <Corners />
              <h2 className="font-display text-[24px] font-medium">{t.perDay}</h2>
              <p className="mt-1 mb-6 text-sm text-muted-foreground">{t.zone(data.timeZone.replace("_", " "))}</p>
              <ActivityChart
                series={data.joinsByDay}
                unit={t.unit}
                emptyTitle={data.status === "scheduled" ? t.notStarted : t.noJoins}
                emptyText={t.asTheyHappen}
              />
            </section>

            <footer className="grid gap-2 px-6 py-8 text-[12.5px] leading-relaxed text-muted-foreground sm:px-10">
              <p>{t.howCounted}</p>
              <p className="text-subtle">{t.updated(dataUpdatedAt ? dateTime(new Date(dataUpdatedAt), data.timeZone, lang) : "")}</p>
            </footer>
          </>
        )}
      </main>
    </div>
  );
}
