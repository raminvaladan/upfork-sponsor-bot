"use client";

import { useQuery } from "@tanstack/react-query";
import { ExternalLink, Link2Off } from "lucide-react";
import * as React from "react";
import { ActivityChart } from "@/components/overview/activity-chart";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { Badge, StatusDot } from "@/components/ui/badge";
import { CountUp, EmptyState, ProgressDashes, Stat } from "@/components/ui/data";
import { Corners, HatchDivider } from "@/components/ui/marks";
import { Reveal } from "@/components/ui/reveal";
import { Skeleton } from "@/components/ui/skeleton";
import { api, ApiError } from "@/lib/api";
import { finishLabels, pace, type SponsorReport } from "@/lib/campaigns";
import { count } from "@/lib/format";
import { dateTime, fromNow } from "@/lib/time";
import { cn, initials, tintFor } from "@/lib/utils";

/** Hairlines between four stat cells laid out 2×2 on narrow screens and 4 across on wide ones. */
const statCell = ["border-r border-b xl:border-b-0", "border-b xl:border-r xl:border-b-0", "border-r", ""];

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

function statusBadge(report: SponsorReport, now: number) {
  switch (report.status) {
    case "running":
      return { tone: "green" as const, text: report.endsAt ? `Running · ends ${fromNow(report.endsAt, now)}` : "Running", pulse: true };
    case "paused":
      return { tone: "amber" as const, text: "Paused for now", pulse: false };
    case "scheduled":
      return { tone: "blue" as const, text: `Starts ${fromNow(report.startsAt, now)}`, pulse: false };
    default:
      return { tone: "neutral" as const, text: report.finishedFor ? finishLabels[report.finishedFor] : "Finished", pulse: false };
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
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  React.useEffect(() => {
    if (data) document.title = `${data.channelTitle} · ${data.name}`;
  }, [data]);

  const r = data?.retention;
  const percent = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "—");
  const status = data ? statusBadge(data, now) : null;
  const p = data ? pace({ ...data, status: data.status }) : null;
  const share = data?.target ? Math.min(1, data.progress / data.target) : null;

  return (
    <div className="min-h-dvh overflow-x-clip bg-background">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-[1120px] items-center justify-between gap-4 px-6 py-4">
          <div className="min-w-0 truncate text-[14px]">
            <span className="font-medium">{data?.workspace ?? "Sponsor report"}</span>
            {data && <span className="text-muted-foreground"> · sponsor report</span>}
          </div>
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto max-w-[1120px] border-x border-border">
        {error instanceof ApiError && error.status === 404 ? (
          <EmptyState
            className="py-28"
            icon={<Link2Off />}
            title="This report link doesn’t work any more"
            description="It may have been replaced with a new one. Ask whoever sent it for the current link."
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
                      <a href={`https://t.me/${data.channelUsername}`} target="_blank" rel="noreferrer" className="focus-ring ml-2 inline-flex items-center gap-1 rounded font-mono text-[13px] text-foreground hover:underline">
                        @{data.channelUsername} <ExternalLink className="size-3" />
                      </a>
                    )}
                  </p>
                </div>
              </div>
              <div className="shrink-0 text-[13px] text-muted-foreground md:text-right">
                <div>
                  {data.startedAt ? `Started ${dateTime(data.startedAt, data.timeZone)}` : `Starts ${dateTime(data.startsAt, data.timeZone)}`}
                </div>
                {data.finishedAt ? <div>Ended {dateTime(data.finishedAt, data.timeZone)}</div> : data.endsAt && <div>Ends {dateTime(data.endsAt, data.timeZone)}</div>}
              </div>
            </section>
            <HatchDivider />

            <section className="relative grid grid-cols-1 border-b border-border lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
              <Reveal className="border-b border-border px-6 py-9 sm:px-10 lg:border-r lg:border-b-0">
                <div className="font-mono text-xs tracking-wide text-subtle uppercase">{data.countNet ? "New members who stayed" : "New members"}</div>
                <div className="mt-3 flex flex-wrap items-baseline gap-x-3">
                  <span className="font-display tabular text-[clamp(64px,9vw,112px)] leading-none font-medium">
                    <CountUp to={data.progress} />
                  </span>
                  {data.target && <span className="font-display text-[32px] text-muted-foreground">of {count(data.target)}</span>}
                </div>
                {data.target && share !== null && (
                  <>
                    <ProgressDashes total={32} done={Math.min(32, Math.round(share * 32))} className="mt-6" label="Progress to the target" />
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[13px] text-muted-foreground">
                      <span>{Math.round(share * 100)}% of the target</span>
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
                  <div className="font-mono text-xs tracking-wide text-subtle uppercase">Still in the channel</div>
                  <div className="mt-2 font-display tabular text-[44px] leading-none font-medium">{count(r!.stillIn)}</div>
                  <div className="mt-1.5 text-[13px] text-muted-foreground">
                    of {count(data.joins)} who joined · {count(data.left)} left again
                  </div>
                </div>
                <ProgressDashes total={20} done={data.joins ? Math.round((r!.stillIn / data.joins) * 20) : 0} label="Share still in the channel" />
              </Reveal>
            </section>

            <section className="grid grid-cols-2 border-b border-border xl:grid-cols-4">
              {[
                { label: "Joined today", value: count(data.joinsToday), hint: "Since midnight", tone: "blue" as const },
                { label: "Stayed a day", value: percent(r!.stayed1, r!.joined1), hint: r!.joined1 ? `${count(r!.stayed1)} of ${count(r!.joined1)}` : "Shows after the first day", tone: "green" as const },
                { label: "Stayed a week", value: percent(r!.stayed7, r!.joined7), hint: r!.joined7 ? `${count(r!.stayed7)} of ${count(r!.joined7)}` : "Shows after the first week", tone: "violet" as const },
                { label: "Total joins", value: count(data.joins), hint: data.countNet ? "Before leaves came off" : "Everyone the campaign brought", tone: "neutral" as const },
              ].map((stat, i) => (
                <Reveal key={stat.label} delay={i * 0.05} className={cn("border-border px-6 py-7 sm:px-10", statCell[i])}>
                  <Stat label={stat.label} value={stat.value} hint={stat.hint} tone={stat.tone} />
                </Reveal>
              ))}
            </section>

            <section className="relative border-b border-border px-6 pt-8 pb-3 sm:px-10">
              <Corners />
              <h2 className="font-display text-[24px] font-medium">Joins per day</h2>
              <p className="mt-1 mb-6 text-sm text-muted-foreground">Times are in {data.timeZone.replace("_", " ")}.</p>
              <ActivityChart
                series={data.joinsByDay}
                unit={["join", "joins"]}
                emptyTitle={data.status === "scheduled" ? "Not started yet" : "No joins yet"}
                emptyText="Joins show up here as they happen."
              />
            </section>

            <footer className="grid gap-2 px-6 py-8 text-[12.5px] leading-relaxed text-muted-foreground sm:px-10">
              <p>
                A join counts when someone joins through this campaign’s own invite link, or joins while the bot asks them to.
                Everyone counts once. Leaves are noted as they happen, while the bot is an admin of the channel.
              </p>
              <p className="text-subtle">
                Updated {dataUpdatedAt ? dateTime(new Date(dataUpdatedAt), data.timeZone) : ""} · refreshes on its own every minute.
              </p>
            </footer>
          </>
        )}
      </main>
    </div>
  );
}
