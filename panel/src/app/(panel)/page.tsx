"use client";

import { AlertTriangle, ArrowRight, BarChart3, Bot, Check, Clapperboard, Database, Home, Inbox, Plus, RadioTower, Server, Settings2, Store, Undo2, Workflow } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { ActivityChart } from "@/components/overview/activity-chart";
import { PageHeader, PageSection, SectionTitle } from "@/components/shell/page";
import { useSystemStatus } from "@/components/shell/system-status";
import { StatusDot } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CalendarChip, ProgressDashes, Stat } from "@/components/ui/data";
import { Corners, IconTile } from "@/components/ui/marks";
import { Reveal } from "@/components/ui/reveal";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip } from "@/components/ui/tooltip";
import { stateFills, stateLabels, usdt } from "@/lib/ad-shop";
import { useBotScope } from "@/lib/bot-scope";
import { useBots } from "@/lib/bots";
import { count, plural } from "@/lib/format";
import { useOverview, type Overview } from "@/lib/overview";
import { useMe } from "@/lib/session";
import { clock, greeting, longDate, offsetLabel, partsIn } from "@/lib/time";
import { cn } from "@/lib/utils";

/** Hairlines between four stat cells laid out 2×2 on narrow screens and 4 across on wide ones. */
const statCell = ["border-r border-b xl:border-b-0", "border-b xl:border-r xl:border-b-0", "border-r", ""];

/** Re-renders every 30 seconds so clocks and greetings stay right. */
function useNow() {
  const [now, setNow] = React.useState(() => new Date());
  React.useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

const steps = [
  { key: "workspace", title: "Create your workspace", href: "/settings", icon: Home, phase: 1 },
  { key: "bot", title: "Connect a bot", text: "Paste a token from @BotFather; the panel does the rest.", href: "/bots?connect=1", icon: Bot, phase: 2 },
  { key: "content", title: "Add content", text: "Invite yourself as an uploader, then send your bot a file.", href: "/content", icon: Clapperboard, phase: 3 },
  { key: "channels", title: "Build the gate", text: "Add the channels visitors join before they get the file.", href: "/channels", icon: RadioTower, phase: 4 },
  { key: "shop", title: "Open the ad shop", text: "Rate cards, a booking calendar, and USDT payments on TRON.", href: "/ad-shop/rate-cards", icon: Store, phase: 6 },
] as const;

function GettingStarted({ workspace, timeZone, bots, contents, gateChannels, rateCards, openPlaces, canAct }: { workspace: string; timeZone: string; bots: string[]; contents: number; gateChannels: number; rateCards: number; openPlaces: number; canAct: boolean }) {
  // Steps unlock in order: each later one is done once its phase is built and used.
  const done = bots.length === 0 ? 1 : contents === 0 ? 2 : gateChannels === 0 ? 3 : rateCards === 0 || openPlaces === 0 ? 4 : 5;
  const doneText: Record<string, string> = {
    workspace: `“${workspace}”, with times in ${timeZone}.`,
    bot: bots.length === 1 ? `@${bots[0]} is connected.` : `${bots.length} bots connected: ${bots.map((b) => `@${b}`).join(", ")}.`,
    content: `${plural(contents, "piece", "pieces")} of content so far.`,
    channels: `${plural(gateChannels, "channel")} in the gate.`,
    shop: `${plural(rateCards, "rate card")} on sale, ${plural(openPlaces, "place")} open in the next 30 days.`,
  };
  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-end justify-between gap-4 px-6 pt-6 sm:px-8">
        <div>
          <div className="font-mono text-xs tracking-wide text-subtle uppercase">Getting started</div>
          <h2 className="mt-2 font-display text-[28px] font-medium">Get your first bot earning</h2>
        </div>
        <div className="text-[13px] text-muted-foreground">
          {done >= steps.length ? (
            <span className="font-medium text-green-text">All set</span>
          ) : (
            <>
              <span className="font-medium text-foreground">Step {done + 1}</span> of {steps.length}
            </>
          )}
        </div>
      </div>
      <ProgressDashes total={12} done={Math.round((done / steps.length) * 12)} className="mx-6 mt-5 sm:mx-8" label="Setup progress" />
      <ol className="mt-5 divide-y divide-border border-t border-border">
        {steps.map((step, index) => {
          const state = index < done ? "done" : index === done ? "next" : "later";
          const Icon = step.icon;
          return (
            <li key={step.key} className={cn("flex items-center gap-4 px-6 py-4 sm:px-8", state === "later" && "opacity-70")}>
              <IconTile tone={state === "done" ? "green" : state === "next" ? "blue" : "neutral"}>
                <Icon />
              </IconTile>
              <div className="min-w-0 flex-1">
                <div className={cn("text-[14.5px] font-medium", state === "done" && "text-muted-foreground line-through decoration-border-strong")}>
                  {step.title}
                </div>
                <div className="mt-0.5 line-clamp-2 text-[13px] text-muted-foreground sm:truncate">
                  {state === "done" ? doneText[step.key] : "text" in step ? step.text : ""}
                </div>
              </div>
              {state === "done" ? (
                <span className="grid size-7 place-items-center rounded-full bg-green-soft text-green-text" aria-label="Done">
                  <Check className="size-4" strokeWidth={2.5} />
                </span>
              ) : state === "next" && canAct ? (
                <Button asChild variant="secondary" size="sm">
                  <Link href={step.href}>
                    Start <ArrowRight />
                  </Link>
                </Button>
              ) : (
                <span className="font-mono text-[11px] text-subtle">P{step.phase}</span>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Today as a 24-hour line with "now" on it, and today's ad slots along it: hollow while free, filled once booked. */
function DayTrack({ timeZone, now, slots }: { timeZone: string; now: Date; slots: Overview["adToday"] }) {
  const { hour, minute } = partsIn(timeZone, now);
  const at = ((hour * 60 + minute) / 1440) * 100;
  const taken = slots.reduce((n, s) => n + s.taken, 0);
  const places = slots.reduce((n, s) => n + s.capacity, 0);
  return (
    <div className="mt-8">
      <div className="flex items-baseline justify-between">
        <span className="font-mono text-xs tracking-wide text-subtle uppercase">Today</span>
        <span className="text-[12px] text-muted-foreground">
          {slots.length === 0 ? "Nothing scheduled" : `${plural(slots.length, "ad slot")} · ${taken} of ${places} booked`}
        </span>
      </div>
      <div className="relative mt-4 h-9">
        <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-border-strong" />
        <div className="absolute top-1/2 left-0 h-[3px] -translate-y-1/2 rounded-full bg-blue/70" style={{ width: `${at}%` }} />
        {[0, 6, 12, 18, 24].map((h) => (
          <span key={h} className="absolute top-1/2 h-2 w-px -translate-y-1/2 bg-border-strong" style={{ left: `${(h / 24) * 100}%` }} />
        ))}
        <span
          className="absolute top-1/2 grid size-3 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-blue text-blue ring-4 ring-blue-soft"
          style={{ left: `${at}%` }}
        />
        {slots.map((slot) => {
          const p = partsIn(timeZone, new Date(slot.startsAt));
          const left = ((p.hour * 60 + p.minute) / 1440) * 100;
          const past = new Date(slot.startsAt) < now;
          const state = slot.states[0];
          return (
            <Tooltip
              key={slot.startsAt}
              content={`${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")} · ${slot.blocked ? "blocked" : `${slot.taken} of ${slot.capacity} booked`}${state ? ` · ${stateLabels[state].toLowerCase()}` : ""}`}
            >
              <Link
                href="/ad-shop/calendar"
                aria-label="Open the calendar"
                className={cn(
                  "focus-ring absolute top-1/2 z-[1] h-4 w-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 transition-transform hover:scale-125",
                  slot.blocked ? "border-rose bg-rose-soft" : state ? cn("border-transparent", stateFills[state]) : "border-blue bg-card",
                  past && "opacity-45",
                )}
                style={{ left: `${left}%` }}
              />
            </Tooltip>
          );
        })}
      </div>
      <div className="relative h-4 font-mono text-[10.5px] text-subtle">
        {["00", "06", "12", "18", "24"].map((label, i) => (
          <span key={label} className="absolute -translate-x-1/2 first:translate-x-0 last:-translate-x-full" style={{ left: `${i * 25}%` }}>
            {label}
          </span>
        ))}
      </div>
      <p className="mt-3 text-[12.5px] leading-relaxed text-muted-foreground">
        {slots.length === 0 ? (
          <>
            No ad slots today.{" "}
            <Link href="/ad-shop/calendar" className="text-blue-text hover:underline">
              The calendar
            </Link>{" "}
            puts them here as weekly patterns fill it.
          </>
        ) : (
          "Hollow marks are free places, filled ones booked. Hover one for its time."
        )}
      </p>
    </div>
  );
}

function SystemCard({ timeZone, now, slots }: { timeZone: string; now: Date; slots: Overview["adToday"] }) {
  const { data, isError, isLoading } = useSystemStatus();
  const rows = [
    {
      icon: Server,
      label: "API",
      ok: !isError,
      detail: isError ? "Unreachable" : data ? `v${data.version} · ${data.role}` : "…",
    },
    {
      icon: Database,
      label: "Database",
      ok: !!data?.database.ok,
      detail: data ? (data.database.ok ? `${data.database.latencyMs} ms` : "Down") : "…",
    },
    {
      icon: Workflow,
      label: "Worker",
      ok: !!data?.worker.ok,
      detail: data ? (data.worker.ok ? "Online" : data.worker.lastSeen ? "Not seen lately" : "Never started") : "…",
    },
  ];

  return (
    <div className="flex h-full flex-col">
      <div className="px-6 pt-6 sm:px-8">
        <div className="font-mono text-xs tracking-wide text-subtle uppercase">Workspace time</div>
        <div className="mt-2 flex items-end gap-3">
          <span className="font-display tabular text-[52px] leading-none font-medium">{clock(timeZone, now)}</span>
          <span className="mb-1.5 font-mono text-xs text-muted-foreground">{offsetLabel(timeZone, now)}</span>
        </div>
        <div className="mt-2 truncate text-[13px] text-muted-foreground">{timeZone.replaceAll("_", " ")}</div>
        <DayTrack timeZone={timeZone} now={now} slots={slots} />
      </div>
      <div className="mt-auto border-t border-border">
        <div className="px-6 pt-5 pb-2 font-mono text-xs tracking-wide text-subtle uppercase sm:px-8">System</div>
        <ul className="px-6 pb-5 sm:px-8">
          {rows.map((row) => {
            const Icon = row.icon;
            return (
              <li key={row.label} className="flex items-center gap-3 py-2">
                <Icon className="size-4 text-subtle" />
                <span className="flex-1 text-[14px]">{row.label}</span>
                {isLoading ? (
                  <Skeleton className="h-3.5 w-20" />
                ) : (
                  <span className="flex items-center gap-2 font-mono text-[12px] text-muted-foreground">
                    {row.detail}
                    <StatusDot tone={row.ok ? "green" : row.label === "Worker" ? "amber" : "rose"} pulse={row.ok} />
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

export default function OverviewPage() {
  const { data: me } = useMe();
  const now = useNow();
  const { botId } = useBotScope();
  const { data: list } = useBots();
  const { data: overview, isLoading } = useOverview(botId);
  const [series, setSeries] = React.useState<"people" | "deliveries">("people");
  if (!me) return null;

  const staff = me.user.can.staff;
  const bots = list?.bots ?? [];
  const scoped = bots.find((b) => b.id === botId);
  const value = (n: number | undefined) => (isLoading || n === undefined ? "–" : count(n));
  const description =
    bots.length === 0
      ? "Nothing is running yet. Connect your first bot and this page fills with live numbers: visitors, sponsor joins, deliveries and ad revenue."
      : scoped
        ? `Numbers for @${scoped.username}. Pick “All bots” in the top bar to see everything together.`
        : `${plural(overview?.activeBots ?? bots.length, "bot")} running${overview ? `, ${plural(overview.newToday, "new person", "new people")} today` : ""}. Content, sponsors and the ad shop add their numbers here as they arrive.`;

  const { timeZone, name: workspace } = me.workspace;
  const today = partsIn(timeZone, now);
  const firstName = me.user.name.split(/\s+/)[0];

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <CalendarChip weekday={today.weekday} day={today.day} tone="rose" className="w-10" />
            <span>
              {longDate(timeZone, now)}
              <span className="mx-2 text-border-strong">·</span>
              <span className="font-mono text-[12px]">{clock(timeZone, now)}</span>
            </span>
          </>
        }
        title={`${greeting(timeZone, now)}, ${firstName}`}
        description={description}
        actions={
          <>
            <Button asChild variant="secondary">
              <Link href="/settings">
                <Settings2 /> Settings
              </Link>
            </Button>
            {me.user.can.everything && (
              <Button asChild>
                <Link href="/bots?connect=1">
                  <Plus /> Connect a bot
                </Link>
              </Button>
            )}
          </>
        }
      />

      {staff && overview && overview.ordersInReview > 0 && (
        <PageSection className="pb-0">
          <Link
            href="/ad-shop/orders"
            className="focus-ring flex items-center gap-3 rounded-xl border border-amber/30 bg-amber-soft px-5 py-3.5 text-[13.5px] text-amber-text transition-colors hover:border-amber/50"
          >
            <Inbox className="size-4 shrink-0" />
            <span className="flex-1">
              <span className="font-medium">
                {overview.ordersInReview === 1 ? "An ad order waits for your review" : `${overview.ordersInReview} ad orders wait for your review`}
              </span>
              : {overview.ordersInReview === 1 ? "its times are" : "their times are"} held until you decide.
            </span>
            <ArrowRight className="size-4" />
          </Link>
        </PageSection>
      )}

      {staff && overview && overview.runsWaiting > 0 && (
        <PageSection className="pb-0">
          <Link
            href="/ad-shop/orders"
            className="focus-ring flex items-center gap-3 rounded-xl border border-rose/25 bg-rose-soft px-5 py-3.5 text-[13.5px] text-rose-text transition-colors hover:border-rose/40"
          >
            <AlertTriangle className="size-4 shrink-0" />
            <span className="flex-1">
              <span className="font-medium">
                {overview.runsWaiting === 1 ? "A paid ad can’t run" : `${overview.runsWaiting} paid ads can’t run`}
              </span>
              : its order’s page says why. Fix it within two hours, or its share is owed back.
            </span>
            <ArrowRight className="size-4" />
          </Link>
        </PageSection>
      )}

      {staff && overview && overview.refundsDue > 0 && (
        <PageSection className="pb-0">
          <Link
            href="/ad-shop/payments"
            className="focus-ring flex items-center gap-3 rounded-xl border border-border bg-muted px-5 py-3.5 text-[13.5px] transition-colors hover:border-border-strong"
          >
            <Undo2 className="size-4 shrink-0 text-muted-foreground" />
            <span className="flex-1">
              <span className="font-medium">{overview.refundsDue === 1 ? "A refund is due" : `${overview.refundsDue} refunds are due`}</span>
              <span className="text-muted-foreground">: send it back from your wallet, then mark it refunded on the order.</span>
            </span>
            <ArrowRight className="size-4 text-muted-foreground" />
          </Link>
        </PageSection>
      )}

      {staff && overview && overview.campaignsAttention > 0 && (
        <PageSection className="pb-0">
          <Link
            href="/campaigns"
            className="focus-ring flex items-center gap-3 rounded-xl border border-rose/25 bg-rose-soft px-5 py-3.5 text-[13.5px] text-rose-text transition-colors hover:border-rose/40"
          >
            <AlertTriangle className="size-4 shrink-0" />
            <span className="flex-1">
              <span className="font-medium">
                {overview.campaignsAttention === 1 ? "A campaign is paused" : `${overview.campaignsAttention} campaigns are paused`}
              </span>
              : a bot lost its admin rights in a sponsor’s channel.
            </span>
            <ArrowRight className="size-4" />
          </Link>
        </PageSection>
      )}

      <PageSection className="pb-0">
        <div className="relative grid grid-cols-2 border border-border xl:grid-cols-4">
          <Corners />
          {[
            { label: "Bot users", value: value(overview?.botUsers), hint: overview ? `${plural(overview.newToday, "new person", "new people")} today${overview.blocked ? `, ${count(overview.blocked)} blocked` : ""}` : "People who started your bots", tone: "neutral" as const },
            { label: "Deliveries today", value: value(overview?.deliveriesToday), hint: overview ? `From ${plural(overview.contents, "piece", "pieces")} of content` : "Files handed out after the gate", tone: "blue" as const },
            { label: "Gate joins today", value: value(overview?.joinsToday), hint: overview ? `Into ${plural(overview.gateChannels, "channel")} in the gate` : "Channel joins the gate brought", tone: "green" as const },
            { label: "Ad revenue, 30 days", value: overview ? usdt(overview.revenue30).replace(" USDT", "") : "–", unit: "USDT", hint: "Paid orders from the ad shop", tone: "violet" as const },
          ].map((stat, i) => (
            <Reveal
              key={stat.label}
              delay={i * 0.06}
              className={cn("border-border px-5 py-7 sm:px-8", statCell[i])}
            >
              <Stat
                label={stat.label}
                tone={stat.tone}
                value={
                  <>
                    {stat.value}
                    {stat.unit && <span className="ml-1.5 font-sans text-sm font-normal tracking-normal text-muted-foreground">{stat.unit}</span>}
                  </>
                }
                hint={stat.hint}
              />
            </Reveal>
          ))}
        </div>
      </PageSection>

      <PageSection className="pb-0">
        <div className="relative grid grid-cols-1 border border-border lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <Corners />
          <Reveal className="border-b border-border pb-2 lg:border-r lg:border-b-0">
            <GettingStarted
              workspace={workspace}
              timeZone={timeZone}
              bots={bots.map((b) => b.username)}
              contents={overview?.contents ?? 0}
              gateChannels={overview?.gateChannels ?? 0}
              rateCards={overview?.rateCards ?? 0}
              openPlaces={overview?.openPlaces ?? 0}
              canAct={me.user.can.everything}
            />
          </Reveal>
          <Reveal delay={0.08}>
            <SystemCard timeZone={timeZone} now={now} slots={overview?.adToday ?? []} />
          </Reveal>
        </div>
      </PageSection>

      <PageSection>
        <SectionTitle
          title={series === "people" ? "New people" : "Deliveries"}
          description={
            series === "people"
              ? `First visits per day over the last two weeks${scoped ? ` to @${scoped.username}` : ""}, in your workspace's time zone.`
              : `Content handed out per day over the last two weeks${scoped ? ` by @${scoped.username}` : ""}, in your workspace's time zone.`
          }
          actions={
            <>
              <Segmented
                label="Chart"
                size="sm"
                value={series}
                onChange={setSeries}
                options={[
                  { value: "people", label: "New people" },
                  { value: "deliveries", label: "Deliveries" },
                ]}
              />
              <Button asChild size="sm" variant="ghost">
                <Link href="/statistics">
                  <BarChart3 /> Statistics
                </Link>
              </Button>
            </>
          }
        />
        <div className="relative border border-border px-4 pt-6 pb-2 sm:px-6">
          <Corners />
          <ActivityChart
            key={series}
            series={(series === "people" ? overview?.newUsersByDay : overview?.deliveriesByDay) ?? []}
            unit={series === "people" ? ["new person", "new people"] : ["delivery", "deliveries"]}
            emptyTitle={bots.length === 0 ? "No bots yet" : series === "people" ? "Nobody new yet" : "Nothing handed out yet"}
            emptyText={
              bots.length === 0
                ? "Connect a bot and every first visit shows up here."
                : series === "people"
                  ? "The line climbs as people open your bots from channel posts."
                  : "Every time a link hands out its files, it counts here."
            }
          />
        </div>
      </PageSection>
    </>
  );
}
