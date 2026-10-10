"use client";

import { AlertTriangle, Plus, Target } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { ChannelAvatar } from "@/components/channels/channel-avatar";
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
import { useMe } from "@/lib/session";
import { dateTime, fromNow } from "@/lib/time";
import { cn } from "@/lib/utils";
import { CampaignDialog } from "./campaign-dialog";

/** Hairlines between four stat cells laid out 2×2 on narrow screens and 4 across on wide ones. */
const statCell = ["border-r border-b xl:border-b-0", "border-b xl:border-r xl:border-b-0", "border-r", ""];

/** Progress towards the target as dashes, or (without a target) the time gone towards the end. */
export function CampaignProgress({ campaign, now, className }: { campaign: CampaignRow; now: number; className?: string }) {
  const { target, progress, startedAt, startsAt, endsAt, status } = campaign;
  if (target)
    return (
      <div className={cn("grid gap-1.5", className)}>
        <ProgressDashes total={14} done={Math.min(14, Math.round((progress / target) * 14))} label="Progress to the target" />
        <div className="flex items-baseline gap-1.5 text-[12px] text-muted-foreground">
          <span className="font-medium text-foreground tabular">{count(progress)}</span> of {count(target)}
          {campaign.countNet && <span className="text-subtle">· net</span>}
        </div>
      </div>
    );
  const start = new Date(startedAt ?? startsAt).getTime();
  const end = endsAt ? new Date(endsAt).getTime() : start;
  const share = status === "scheduled" ? 0 : end > start ? Math.min(1, Math.max(0, (now - start) / (end - start))) : 1;
  return (
    <div className={cn("grid gap-1.5", className)}>
      <ProgressDashes total={14} done={Math.round(share * 14)} label="Time gone" />
      <div className="text-[12px] text-muted-foreground">
        <span className="font-medium text-foreground tabular">{count(progress)}</span> joins · {Math.round(share * 100)}% of the time
      </div>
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
  if (campaign.status === "scheduled") return <>Starts {fromNow(campaign.startsAt, now)}</>;
  if (campaign.status === "finished" && campaign.finishedAt) return <>Ended {dateTime(campaign.finishedAt, timeZone)}</>;
  if (campaign.endsAt) return <>Ends {fromNow(campaign.endsAt, now)}</>;
  return <>Until the target</>;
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
  const canManage = me?.user.role === "owner" || me?.user.role === "admin";
  const bots = list?.bots ?? [];
  const scoped = bots.find((b) => b.id === botId);
  const timeZone = me?.workspace.timeZone ?? "UTC";
  const summary = data?.summary;
  const attention = data?.campaigns.filter((c) => c.status === "paused" && c.pausedFor === "lostRights") ?? [];

  const stats = [
    { label: "Running", value: count(summary?.running ?? 0), hint: summary?.scheduled ? `${summary.scheduled} scheduled` : "In the gate right now", tone: "green" as const },
    { label: "Joins today", value: count(summary?.joinsToday ?? 0), hint: "Credited to campaigns", tone: "blue" as const },
    {
      label: "Booked, 30 days",
      value: summary?.booked[0] ? count(summary.booked[0].amount) : "0",
      unit: summary?.booked[0]?.currency ?? "USDT",
      hint: summary && summary.booked.length > 1 ? `+ ${summary.booked.slice(1).map((m) => money(m.amount, m.currency)).join(", ")}` : "Campaigns started in 30 days",
      tone: "violet" as const,
    },
    { label: "Need attention", value: count(summary?.attention ?? 0), hint: "Paused: a bot lost its rights", tone: (summary?.attention ? "rose" : "neutral") as "rose" | "neutral" },
  ];

  return (
    <>
      <PageHeader
        eyebrow={summary ? <Badge tone="outline">{summary.running} running{scoped ? ` in @${scoped.username}` : ""}</Badge> : undefined}
        title="Campaigns"
        description="Sponsor slots you sold. Each runs in the gate with its own invite link, credits every join and leave, ends on its own, and has a private report page for the sponsor."
        actions={
          <>
            <ExportButton href={listExportUrl("campaigns", botId)} label="Export CSV" variant="secondary" />
            {canManage && bots.length > 0 && (
              <Button onClick={() => setCreating(true)}>
                <Plus /> New campaign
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
                {attention.length === 1 ? `“${attention[0].name}” is paused` : `${attention.length} campaigns are paused`}: a bot lost its admin rights in the sponsor’s channel.
              </div>
              <div className="mt-0.5 opacity-90">They resume on their own once the bot is an admin again with “Invite users via link”.</div>
            </div>
            <Button asChild size="sm" variant="secondary">
              <Link href={`/campaigns/${attention[0].id}`}>See what’s missing</Link>
            </Button>
          </div>
        </PageSection>
      )}

      <PageSection className="pb-0">
        <div className="relative grid grid-cols-2 border border-border xl:grid-cols-4">
          <Corners />
          {stats.map((stat, i) => (
            <Reveal key={stat.label} delay={i * 0.05} className={cn("border-border px-5 py-6 sm:px-8", statCell[i])}>
              <Stat
                label={stat.label}
                tone={stat.tone}
                hint={stat.hint}
                value={
                  <>
                    {stat.value}
                    {stat.unit && <span className="ml-1.5 font-sans text-sm font-normal tracking-normal text-muted-foreground">{stat.unit}</span>}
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
            label="Show"
            value={state}
            onChange={setState}
            options={[
              { value: "open", label: "Open" },
              { value: "finished", label: "Finished" },
              { value: "all", label: "All" },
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
              title={state === "finished" ? "Nothing finished yet" : "No campaigns yet"}
              description={
                state === "finished"
                  ? "Campaigns land here when they reach their target or end date."
                  : "Sold a sponsor slot? Add it here: the sponsor’s channel joins the gate, every join is counted, and it ends by itself."
              }
              action={
                canManage && state !== "finished" && bots.length > 0 ? (
                  <Button onClick={() => setCreating(true)}>
                    <Plus /> New campaign
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <Table>
              <THead>
                <TH>Campaign</TH>
                <TH>Status</TH>
                <TH className="hidden md:table-cell">Progress</TH>
                <TH className="hidden lg:table-cell">When</TH>
                <TH align="right" className="hidden sm:table-cell">Today</TH>
                <TH align="right" className="hidden xl:table-cell">Price</TH>
              </THead>
              <tbody>
                {data.campaigns.map((c) => {
                  const p = pace(c);
                  return (
                    <TRow key={c.id} href={`/campaigns/${c.id}`}>
                      <TD>
                        <span className="flex items-center gap-3">
                          <ChannelAvatar channel={{ id: c.photoChannelId ?? undefined, title: c.chatTitle, hasPhoto: !!c.photoChannelId }} size={36} />
                          <span className="min-w-0">
                            <span className="block max-w-[34ch] truncate font-medium">{c.name}</span>
                            <span className="block truncate text-[12px] text-muted-foreground">
                              {c.chatUsername ? <span className="font-mono">@{c.chatUsername}</span> : c.chatTitle}
                              <span className="text-subtle"> · {c.bots.map((b) => `@${b.botUsername}`).join(", ")}</span>
                            </span>
                          </span>
                        </span>
                      </TD>
                      <TD>
                        <span className="grid justify-items-start gap-1">
                          <Badge tone={c.status === "paused" && c.pausedFor === "lostRights" ? "rose" : statusTones[c.status]} pulse={c.status === "running"} dot={c.status !== "running"}>
                            {statusLine(c)}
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
                      <TD align="right" className="hidden font-display tabular text-[18px] sm:table-cell">{count(c.joinsToday)}</TD>
                      <TD align="right" className="hidden whitespace-nowrap text-[13px] xl:table-cell">
                        {c.price !== null ? money(c.price, c.currency) : <span className="text-subtle">—</span>}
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
