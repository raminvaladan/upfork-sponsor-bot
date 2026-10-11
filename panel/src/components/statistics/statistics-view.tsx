"use client";

import { AlertTriangle, BarChart3, Bot, ChevronLeft, ChevronRight, RotateCw } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import * as React from "react";
import { ActivityChart } from "@/components/overview/activity-chart";
import { PageHeader, PageSection } from "@/components/shell/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, Stat } from "@/components/ui/data";
import { ExportButton } from "@/components/ui/export-button";
import { Corners } from "@/components/ui/marks";
import { Reveal } from "@/components/ui/reveal";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TD, TH, THead, TRow } from "@/components/ui/table";
import { kindLabels, usdt } from "@/lib/ad-shop";
import { errorMessage } from "@/lib/api";
import { useBotScope } from "@/lib/bot-scope";
import { useBots } from "@/lib/bots";
import { campaignStatusLabel, money, statusTones } from "@/lib/campaigns";
import { count, plural } from "@/lib/format";
import { useMe } from "@/lib/session";
import {
  change,
  dayKey,
  daysBetween,
  percent,
  presetRange,
  rangeLabel,
  statsExportUrl,
  useStatistics,
  type Statistics,
  type StatsRange,
  type StatsTable,
} from "@/lib/statistics";
import { clock, offsetLabel, wallClock } from "@/lib/time";
import { cn } from "@/lib/utils";
import { Funnel } from "./funnel";
import { Heatmap } from "./heatmap";
import { maxDays, RangePicker, stepRange } from "./range-picker";

/** Re-renders every minute, so "today" turns over at the workspace's midnight. */
function useNow() {
  const [now, setNow] = React.useState(() => new Date());
  React.useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

const isDay = (value: string | null): value is string => !!value && /^\d{4}-\d{2}-\d{2}$/.test(value);

/** Hairlines between eight stat cells: 2 across on narrow screens, 4 across on wide ones. */
const statCell = [
  "border-e border-b",
  "border-b xl:border-e",
  "border-e border-b",
  "border-b",
  "border-e border-b xl:border-b-0",
  "border-b xl:border-e xl:border-b-0",
  "border-e",
  "",
];

/** A cell of a hairline bento grid: a small mono title, an aside (a switch, a CSV link), and its body. */
function Cell({
  title,
  aside,
  children,
  flush,
  className,
}: {
  title: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
  /** For tables: the body runs to the cell's edges. */
  flush?: boolean;
  className?: string;
}) {
  return (
    <section className={cn("min-w-0 bg-background", flush ? "pt-6 pb-2" : "px-6 py-6 sm:px-7", className)}>
      <div className={cn("mb-4 flex min-h-8 flex-wrap items-center justify-between gap-x-3 gap-y-2", flush && "px-6 sm:px-7")}>
        <h2 className="font-mono text-xs tracking-wide text-subtle uppercase">{title}</h2>
        {aside && <div className="flex max-w-full min-w-0 items-center gap-1">{aside}</div>}
      </div>
      {children}
    </section>
  );
}

/** What a table shows when the range has nothing for it. */
function Quiet({ children }: { children: React.ReactNode }) {
  return <p className="px-6 pt-2 pb-6 text-[13px] leading-relaxed text-muted-foreground sm:px-7">{children}</p>;
}

/** A thin bar under a row's name: its share of the table's biggest number. */
function Share({ value, max, tone = "bg-blue" }: { value: number; max: number; tone?: string }) {
  return (
    <span className="mt-1.5 block h-[3px] w-full max-w-[220px] overflow-hidden rounded-full bg-muted">
      <span className={cn("block h-full rounded-full", tone)} style={{ width: `${max ? Math.max(2, (value / max) * 100) : 0}%` }} />
    </span>
  );
}

function Pct({ part, whole, empty = "—" }: { part: number; whole: number; empty?: string }) {
  const value = percent(part, whole);
  return value === null ? <span className="text-subtle">{empty}</span> : <>{value}%</>;
}

type Trend = "newUsers" | "active" | "deliveries" | "joins" | "sponsorJoins" | "revenue";

const trends: Record<Trend, { label: string; unit: [string, string]; empty: string }> = {
  newUsers: { label: "New people", unit: ["new person", "new people"], empty: "First visits to your bots show here, day by day." },
  active: { label: "Active", unit: ["active person", "active people"], empty: "Everyone who uses a bot on a day counts once that day." },
  deliveries: { label: "Delivered", unit: ["delivery", "deliveries"], empty: "Each time a link hands out its files, it counts here." },
  joins: { label: "Gate joins", unit: ["gate join", "gate joins"], empty: "Channels joined because the gate asked show here." },
  sponsorJoins: { label: "Sponsor joins", unit: ["sponsor join", "sponsor joins"], empty: "Joins your sponsors' campaigns brought show here." },
  revenue: { label: "USDT", unit: ["USDT", "USDT"], empty: "USDT the ad shop received shows here, by the day it was paid." },
};

type HeatMetric = "active" | "deliveries" | "newUsers";

const heatUnits: Record<HeatMetric, [string, string]> = {
  active: ["active person", "active people"],
  deliveries: ["delivery", "deliveries"],
  newUsers: ["new person", "new people"],
};

function StatisticsPage() {
  const { data: me } = useMe();
  const { botId } = useBotScope();
  const { data: list } = useBots();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const now = useNow();
  const [trend, setTrend] = React.useState<Trend>("newUsers");
  const [heat, setHeat] = React.useState<HeatMetric>("active");

  const timeZone = me?.workspace.timeZone ?? "UTC";
  const wall = wallClock(timeZone, now);
  const today = dayKey(wall.year, wall.month, wall.day);

  // The range lives in the address, so a view can be bookmarked or sent to a colleague.
  const asked = { from: params.get("from"), to: params.get("to") };
  const range: StatsRange =
    isDay(asked.from) && isDay(asked.to) && asked.from <= asked.to && daysBetween(asked.from, asked.to) <= maxDays
      ? { from: asked.from, to: asked.to > today ? today : asked.to }
      : presetRange("30d", today);
  const setRange = (next: StatsRange) => router.replace(`${pathname}?from=${next.from}&to=${next.to}`, { scroll: false });

  const { data, isLoading, isError, error, refetch, isFetching, isPlaceholderData } = useStatistics(botId, range);
  const bots = list?.bots ?? [];
  const scoped = bots.find((b) => b.id === botId);
  const csv = (table: StatsTable) => <ExportButton href={statsExportUrl(table, botId, range)} title={`Download this table for ${rangeLabel(range)} as CSV`} />;
  const earlier = stepRange(range, -1, today);
  const later = stepRange(range, 1, today);

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <Badge tone={scoped ? "blue" : "outline"} dot={!!scoped}>
              {scoped ? `@${scoped.username}` : "All bots"}
            </Badge>
            <span className="font-mono text-[12px]">
              {timeZone.replaceAll("_", " ")} · {offsetLabel(timeZone, now)}
            </span>
          </>
        }
        title="Statistics"
        description="How your bots, the gate, your sponsors and the ad shop did over any range of days. Days and hours are your workspace’s; every table downloads as CSV with all its rows."
        actions={
          <>
            <div className="flex items-center">
              <Button size="icon-sm" variant="ghost" aria-label="The range before" disabled={!earlier} onClick={() => earlier && setRange(earlier)}>
                <ChevronLeft />
              </Button>
              <RangePicker value={range} onChange={setRange} today={today} />
              <Button size="icon-sm" variant="ghost" aria-label="The range after" disabled={!later} onClick={() => later && setRange(later)}>
                <ChevronRight />
              </Button>
            </div>
            <ExportButton href={statsExportUrl("days", botId, range)} label="Days as CSV" variant="secondary" />
          </>
        }
      />

      {bots.length === 0 && list ? (
        <PageSection>
          <div className="relative border border-border">
            <Corners />
            <EmptyState
              icon={<Bot />}
              title="No bots yet"
              description="Connect a bot and this page fills on its own: who came, what the gate did, what sponsors got and what the ad shop took in."
              action={
                <Button asChild>
                  <Link href="/bots?connect=1">Connect a bot</Link>
                </Button>
              }
            />
          </div>
        </PageSection>
      ) : isError && !data ? (
        <PageSection>
          <div className="relative border border-border">
            <Corners />
            <EmptyState
              icon={<AlertTriangle />}
              title="The numbers didn’t load"
              description={errorMessage(error)}
              action={
                <Button variant="secondary" onClick={() => refetch()}>
                  <RotateCw /> Try again
                </Button>
              }
            />
          </div>
        </PageSection>
      ) : (
        <div className={cn("transition-opacity duration-300", isPlaceholderData && isFetching && "opacity-60")}>
          <Headline data={data} loading={isLoading} />
          <TrendSection data={data} trend={trend} setTrend={setTrend} csv={csv("days")} />

          <PageSection className="pb-0">
            <div className="relative">
              <Corners />
              <div className="grid grid-cols-1 gap-px border border-border bg-border lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
                <Cell title="The gate funnel">{data ? <Funnel totals={data.totals} /> : <Skeleton className="h-[300px]" />}</Cell>
                <Cell title="Sources" aside={csv("sources")} flush>
                  {data ? <SourcesTable data={data} /> : <Skeleton className="mx-6 h-[300px]" />}
                </Cell>
              </div>
            </div>
          </PageSection>

          <PageSection className="pb-0">
            <div className="relative">
              <Corners />
              <div className="grid grid-cols-1 gap-px border border-border bg-border">
                <Cell
                  title="Busy hours"
                  aside={
                    <>
                      <div className="max-w-full min-w-0 overflow-x-auto">
                        <Segmented
                          label="Count"
                          size="sm"
                          value={heat}
                          onChange={setHeat}
                          options={[
                            { value: "active", label: "Active people" },
                            { value: "deliveries", label: "Delivered" },
                            { value: "newUsers", label: "New people" },
                          ]}
                        />
                      </div>
                      {csv("hours")}
                    </>
                  }
                >
                  {data ? <Heatmap values={data.heatmap[heat]} unit={heatUnits[heat]} /> : <Skeleton className="h-[260px]" />}
                </Cell>
              </div>
            </div>
          </PageSection>

          <PageSection className="pb-0">
            <div className="relative">
              <Corners />
              <div className="grid grid-cols-1 gap-px border border-border bg-border lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
                <Cell title="Top content" aside={csv("content")} flush>
                  {data ? <ContentTable data={data} showBot={!scoped} /> : <Skeleton className="mx-6 h-[280px]" />}
                </Cell>
                <Cell title="Gate joins by channel" aside={csv("channels")} flush>
                  {data ? <ChannelsTable data={data} showBot={!scoped} /> : <Skeleton className="mx-6 h-[280px]" />}
                </Cell>
              </div>
            </div>
          </PageSection>

          <PageSection className="pb-0">
            <div className="relative">
              <Corners />
              <div className="grid grid-cols-1 gap-px border border-border bg-border">
                <Cell title="Sponsor campaigns" aside={csv("campaigns")} flush>
                  {data ? <CampaignsTable data={data} /> : <Skeleton className="mx-6 h-[220px]" />}
                </Cell>
              </div>
            </div>
          </PageSection>

          <PageSection>
            <div className="relative">
              <Corners />
              <div className="grid grid-cols-1 gap-px border border-border bg-border lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
                <Cell title="Ad shop occupancy">{data ? <Occupancy data={data} /> : <Skeleton className="h-[240px]" />}</Cell>
                <Cell title="Ad shop revenue by rate card" aside={csv("ad-shop")} flush>
                  {data ? <CardsTable data={data} /> : <Skeleton className="mx-6 h-[240px]" />}
                </Cell>
              </div>
            </div>
            {data && <RollupNote data={data} timeZone={timeZone} />}
          </PageSection>
        </div>
      )}
    </>
  );
}

/* ── The headline: eight numbers, with the change against the range before ─────────────────────── */

function Headline({ data, loading }: { data?: Statistics; loading: boolean }) {
  const t = data?.totals;
  const p = data?.previous;
  const value = (n: number | undefined) => (loading || n === undefined ? "–" : count(n));
  const versus = data ? `vs ${rangeLabel({ from: data.previousFrom, to: data.previousTo })}` : undefined;
  const stats = [
    {
      label: "New people",
      value: value(t?.newUsers),
      delta: t && p ? change(t.newUsers, p.newUsers) : undefined,
      hint: data ? `${count(t!.starts)} starts in all` : "First visits",
      tone: "neutral" as const,
    },
    {
      label: "Active people",
      value: value(t?.active),
      delta: t && p ? change(t.active, p.active) : undefined,
      hint: "Used a bot at least once, each counted once",
      tone: "blue" as const,
    },
    {
      label: "Delivered",
      value: value(t?.deliveries),
      delta: t && p ? change(t.deliveries, p.deliveries) : undefined,
      hint: data ? `From ${plural(t!.opens, "link")} opened` : "Content handed out",
      tone: "blue" as const,
    },
    {
      label: "USDT received",
      value: data ? usdt(t!.revenue).replace(" USDT", "") : "–",
      delta: t && p ? change(t.revenue, p.revenue) : undefined,
      hint: data ? `${plural(data.adShop.payments, "payment")}${data.adShop.refunded ? `, ${usdt(data.adShop.refunded)} refunded` : ""}` : "Ad shop payments",
      tone: "violet" as const,
    },
    {
      label: "Everyone, now",
      value: value(data?.audience.total),
      hint: data ? `${count(data.audience.blocked)} of them blocked a bot` : "People who ever started your bots",
      tone: "neutral" as const,
    },
    {
      label: "Blocked",
      value: value(t?.blocked),
      hint: data ? (t!.unblocked ? `${count(t!.unblocked)} came back and unblocked` : "Nobody came back yet") : "People who blocked a bot",
      tone: "rose" as const,
    },
    {
      label: "Gate joins",
      value: value(t?.joins),
      delta: t && p ? change(t.joins, p.joins) : undefined,
      hint: data ? `${plural(t!.passes, "visitor")} joined everything` : "Channels joined because the gate asked",
      tone: "green" as const,
    },
    {
      label: "Sponsor joins",
      value: value(t?.sponsorJoins),
      delta: t && p ? change(t.sponsorJoins, p.sponsorJoins) : undefined,
      hint: data ? plural(data.campaigns.length, "campaign") + " in these days" : "People sponsors' campaigns brought",
      tone: "amber" as const,
    },
  ];

  return (
    <PageSection className="pb-0">
      <div className="relative grid grid-cols-2 border border-border xl:grid-cols-4">
        <Corners />
        {stats.map((stat, i) => (
          <Reveal key={stat.label} delay={(i % 4) * 0.05} className={cn("min-w-0 border-border px-5 py-6 sm:px-8", statCell[i])}>
            <Stat label={stat.label} value={stat.value} delta={stat.delta} hint={stat.hint} tone={stat.tone} />
          </Reveal>
        ))}
      </div>
      {versus && <p className="mt-2.5 text-end font-mono text-[11px] text-subtle">Changes are {versus}</p>}
    </PageSection>
  );
}

/* ── Day by day ─────────────────────────────────────────────────────────────────────────────────── */

function TrendSection({ data, trend, setTrend, csv }: { data?: Statistics; trend: Trend; setTrend: (t: Trend) => void; csv: React.ReactNode }) {
  const meta = trends[trend];
  const series = data?.days.map((d) => ({ day: d.day, count: d[trend] })) ?? [];
  const total = trend === "active" ? data?.totals.active : series.reduce((sum, d) => sum + d.count, 0);
  return (
    <PageSection className="pb-0">
      <div className="relative">
        <Corners />
        <div className="grid grid-cols-1 gap-px border border-border bg-border">
          <Cell
            title="Day by day"
            aside={
              <>
                <div className="max-w-full min-w-0 overflow-x-auto">
                  <Segmented
                    label="Chart"
                    size="sm"
                    value={trend}
                    onChange={setTrend}
                    options={(Object.keys(trends) as Trend[]).map((t) => ({ value: t, label: trends[t].label }))}
                  />
                </div>
                {csv}
              </>
            }
          >
            <div className="mb-2 flex items-baseline gap-2">
              <span className="font-display tabular text-[30px] leading-none font-medium">
                {total === undefined ? "–" : trend === "revenue" ? usdt(total).replace(" USDT", "") : count(total)}
              </span>
              <span className="text-[13px] text-muted-foreground">
                {trend === "revenue" ? "USDT" : total === 1 ? meta.unit[0] : meta.unit[1]}
                {data ? ` · ${rangeLabel({ from: data.from, to: data.to })}` : ""}
                {trend === "active" ? ", each person once" : ""}
              </span>
            </div>
            {data ? (
              <ActivityChart key={`${trend}-${data.from}-${data.to}`} series={series} unit={meta.unit} emptyTitle="Nothing in these days" emptyText={meta.empty} />
            ) : (
              <Skeleton className="h-[220px]" />
            )}
          </Cell>
        </div>
      </div>
    </PageSection>
  );
}

/* ── Tables ─────────────────────────────────────────────────────────────────────────────────────── */

function SourcesTable({ data }: { data: Statistics }) {
  if (data.sources.length === 0)
    return (
      <Quiet>
        Add a tag to a content link (t.me/yourbot?start=code<span className="font-mono">-channel1</span>) and each post’s people,
        gate and deliveries show here side by side.
      </Quiet>
    );
  const max = Math.max(...data.sources.map((s) => s.newUsers + s.opens));
  return (
    <Table>
      <THead>
        <TH>Source tag</TH>
        <TH align="right">New</TH>
        <TH align="right" className="hidden sm:table-cell">Opened</TH>
        <TH align="right" className="hidden md:table-cell">Through</TH>
        <TH align="right">Delivered</TH>
      </THead>
      <tbody>
        {data.sources.map((s) => (
          <TRow key={s.source || "none"}>
            <TD>
              <span className={cn("font-mono text-[12.5px]", !s.source && "font-sans text-[13px] text-muted-foreground")}>{s.source || "No tag"}</span>
              <Share value={s.newUsers + s.opens} max={max} />
            </TD>
            <TD align="right" className="tabular">{count(s.newUsers)}</TD>
            <TD align="right" className="hidden tabular sm:table-cell">{count(s.opens)}</TD>
            <TD align="right" className="hidden tabular text-muted-foreground md:table-cell">
              <Pct part={s.passes} whole={s.gates} empty={s.opens ? "no gate" : "—"} />
            </TD>
            <TD align="right" className="tabular">{count(s.deliveries)}</TD>
          </TRow>
        ))}
      </tbody>
    </Table>
  );
}

function ContentTable({ data, showBot }: { data: Statistics; showBot: boolean }) {
  if (data.content.length === 0) return <Quiet>No content links were opened in these days.</Quiet>;
  const max = Math.max(...data.content.map((c) => c.deliveries));
  return (
    <Table>
      <THead>
        <TH>Content</TH>
        <TH align="right" className="hidden sm:table-cell">Opened</TH>
        <TH align="right" className="hidden sm:table-cell">Gate</TH>
        <TH align="right">Delivered</TH>
      </THead>
      <tbody>
        {data.content.map((c) => (
          <TRow key={c.id} href={c.removed ? undefined : `/content/${c.id}`}>
            <TD className="max-w-[230px] sm:max-w-[320px]">
              <span className={cn("block truncate font-medium", c.removed && "font-normal text-muted-foreground")}>{c.title}</span>
              <span className="mt-0.5 block truncate font-mono text-[11.5px] text-muted-foreground">
                {c.code}
                {showBot && c.botUsername ? ` · @${c.botUsername}` : ""}
              </span>
              <Share value={c.deliveries} max={max} />
            </TD>
            <TD align="right" className="hidden tabular sm:table-cell">{count(c.opens)}</TD>
            <TD align="right" className="hidden tabular text-muted-foreground sm:table-cell">{count(c.gates)}</TD>
            <TD align="right" className="font-display tabular text-[17px]">{count(c.deliveries)}</TD>
          </TRow>
        ))}
      </tbody>
    </Table>
  );
}

function ChannelsTable({ data, showBot }: { data: Statistics; showBot: boolean }) {
  if (data.channels.length === 0) return <Quiet>Nobody joined a channel through the gate in these days.</Quiet>;
  const max = Math.max(...data.channels.map((c) => c.joins));
  return (
    <Table>
      <THead>
        <TH>Channel</TH>
        <TH align="right">Joins</TH>
      </THead>
      <tbody>
        {data.channels.map((c) => (
          <TRow key={c.id} href={c.removed ? undefined : "/channels"}>
            <TD className="max-w-[300px]">
              <span className={cn("block truncate font-medium", c.removed && "font-normal text-muted-foreground")}>{c.title}</span>
              <span className="mt-0.5 block truncate text-[12px] text-muted-foreground">
                {c.username ? `@${c.username}` : c.removed ? "No longer in the gate" : "Private channel"}
                {showBot && c.botUsername ? ` · @${c.botUsername}` : ""}
              </span>
              <Share value={c.joins} max={max} tone="bg-green" />
            </TD>
            <TD align="right" className="font-display tabular text-[17px]">{count(c.joins)}</TD>
          </TRow>
        ))}
      </tbody>
    </Table>
  );
}

function CampaignsTable({ data }: { data: Statistics }) {
  if (data.campaigns.length === 0)
    return (
      <Quiet>
        No sponsor campaign ran in these days. <Link href="/campaigns" className="text-blue-text hover:underline">Campaigns</Link> put a
        sponsor’s channel in the gate and count every join it brings.
      </Quiet>
    );
  return (
    <Table>
      <THead>
        <TH>Campaign</TH>
        <TH className="hidden md:table-cell">Status</TH>
        <TH align="right">Joins</TH>
        <TH align="right" className="hidden sm:table-cell">Still in</TH>
        <TH align="right" className="hidden lg:table-cell">Stayed a day</TH>
        <TH align="right" className="hidden lg:table-cell">Stayed a week</TH>
        <TH align="right" className="hidden xl:table-cell">Whole run</TH>
        <TH align="right">Per join</TH>
      </THead>
      <tbody>
        {data.campaigns.map((c) => (
          <TRow key={c.id} href={`/campaigns/${c.id}`}>
            <TD className="max-w-[170px] sm:max-w-[280px]">
              <span className="block truncate font-medium">{c.name}</span>
              <span className="mt-0.5 block truncate text-[12px] text-muted-foreground">{c.chatUsername ? `@${c.chatUsername}` : c.chatTitle}</span>
            </TD>
            <TD className="hidden md:table-cell">
              <Badge tone={statusTones[c.status]} dot={c.status === "running"}>
                {campaignStatusLabel(c.status)}
              </Badge>
            </TD>
            <TD align="right" className="font-display tabular text-[17px]">{count(c.joins)}</TD>
            <TD align="right" className="hidden tabular sm:table-cell">
              <Pct part={c.stillIn} whole={c.joins} />
            </TD>
            <TD align="right" className="hidden tabular text-muted-foreground lg:table-cell">
              <Pct part={c.stayed1} whole={c.joined1} empty={c.joins ? "too soon" : "—"} />
            </TD>
            <TD align="right" className="hidden tabular text-muted-foreground lg:table-cell">
              <Pct part={c.stayed7} whole={c.joined7} empty={c.joins ? "too soon" : "—"} />
            </TD>
            <TD align="right" className="hidden tabular text-muted-foreground xl:table-cell">{count(c.totalJoins)}</TD>
            <TD align="right" className="tabular whitespace-nowrap">
              {c.costPerJoin === null ? <span className="text-subtle">{c.price === null ? "no price" : "—"}</span> : money(c.costPerJoin, c.currency)}
            </TD>
          </TRow>
        ))}
      </tbody>
    </Table>
  );
}

function CardsTable({ data }: { data: Statistics }) {
  if (data.adShop.cards.length === 0)
    return (
      <Quiet>
        Nothing was paid or sold in these days. Paid orders from the{" "}
        <Link href="/ad-shop/rate-cards" className="text-blue-text hover:underline">ad shop</Link> show here by rate card.
      </Quiet>
    );
  const max = Math.max(...data.adShop.cards.map((c) => c.revenue));
  return (
    <Table>
      <THead>
        <TH>Rate card</TH>
        <TH align="right" className="hidden sm:table-cell">Times sold</TH>
        <TH align="right" className="hidden sm:table-cell">Orders</TH>
        <TH align="right">Received</TH>
      </THead>
      <tbody>
        {data.adShop.cards.map((c) => (
          <TRow key={c.id ?? c.name}>
            <TD className="max-w-[280px]">
              <span className={cn("block truncate font-medium", !c.kind && "font-normal text-muted-foreground")}>{c.name}</span>
              <span className="mt-0.5 block text-[12px] text-muted-foreground">{c.kind ? kindLabels[c.kind] : "Its order was removed"}</span>
              <Share value={c.revenue} max={max} tone="bg-violet" />
            </TD>
            <TD align="right" className="hidden tabular sm:table-cell">{count(c.sold)}</TD>
            <TD align="right" className="hidden tabular text-muted-foreground sm:table-cell">{count(c.orders)}</TD>
            <TD align="right" className="font-display tabular text-[17px] whitespace-nowrap">{usdt(c.revenue)}</TD>
          </TRow>
        ))}
      </tbody>
    </Table>
  );
}

/* ── Ad shop occupancy: the places offered, and what holds them ─────────────────────────────────── */

function Occupancy({ data }: { data: Statistics }) {
  const { offered, sold, reserved, waiting } = data.adShop;
  if (offered === 0)
    return (
      <div className="grid gap-3">
        <div className="font-display text-[22px] leading-tight font-medium">No ad slots in these days</div>
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          The <Link href="/ad-shop/calendar" className="text-blue-text hover:underline">calendar</Link>’s weekly patterns fill it with times
          advertisers can book; how many sell shows here.
        </p>
      </div>
    );
  const taken = Math.min(offered, sold + reserved + waiting);
  const parts = [
    { label: "Sold", value: sold, tone: "bg-green" },
    { label: "Reserved by you", value: reserved, tone: "bg-violet" },
    { label: "In review or awaiting payment", value: waiting, tone: "bg-amber" },
    { label: "Free", value: Math.max(0, offered - taken), tone: "bg-border-strong" },
  ];
  return (
    <div className="grid gap-5">
      <div className="flex items-baseline gap-2">
        <span className="font-display tabular text-[44px] leading-none font-medium">{percent(taken, offered) ?? 0}%</span>
        <span className="text-[13px] text-muted-foreground">of {plural(offered, "place")} taken</span>
      </div>
      <div className="flex h-2.5 gap-[3px] overflow-hidden rounded-full" role="img" aria-label={parts.map((p) => `${p.label}: ${p.value}`).join(", ")}>
        {parts
          .filter((p) => p.value > 0)
          .map((p) => (
            <span key={p.label} className={cn("h-full first:rounded-s-full last:rounded-e-full", p.tone)} style={{ flexGrow: p.value }} />
          ))}
      </div>
      <ul className="grid gap-2 text-[13px]">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center gap-2.5">
            <span className={cn("size-2 rounded-full", p.tone)} />
            <span className="flex-1 text-muted-foreground">{p.label}</span>
            <span className="tabular">{count(p.value)}</span>
          </li>
        ))}
      </ul>
      <p className="border-t border-border pt-4 text-[12.5px] leading-relaxed text-muted-foreground">
        Places in slots that fall in these days, blocked times left out.
      </p>
    </div>
  );
}

function RollupNote({ data, timeZone }: { data: Statistics; timeZone: string }) {
  return (
    <p className="mt-4 flex items-center gap-2 text-[12px] text-muted-foreground">
      <BarChart3 className="size-3.5 text-subtle" />
      {data.rolledUpThrough
        ? `Counted hour by hour up to ${clock(timeZone, new Date(data.rolledUpThrough))}; everything since is read live.`
        : "Read live from the events; the hourly roll-up takes over as the hours pass."}
    </p>
  );
}

/** The page reads its range from the address, which needs a Suspense boundary while the page renders. */
export function StatisticsView() {
  return (
    <React.Suspense>
      <StatisticsPage />
    </React.Suspense>
  );
}
