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
  priorityLabels,
  statusLine,
  statusTones,
  useCampaign,
  useCampaignMutation,
  viaLabels,
  type CampaignRow,
} from "@/lib/campaigns";
import { healthLabels, healthTones, useChannels } from "@/lib/channels";
import { useContentPage } from "@/lib/content";
import { count } from "@/lib/format";
import { useBrowserValue } from "@/lib/hooks";
import { useMe } from "@/lib/session";
import { dateTime, fromNow } from "@/lib/time";
import { cn } from "@/lib/utils";
import { CampaignDialog } from "./campaign-dialog";

/** Hairlines between four stat cells laid out 2×2 on narrow screens and 4 across on wide ones. */
const statCell = ["border-r border-b xl:border-b-0", "border-b xl:border-r xl:border-b-0", "border-r", ""];

function copy(text: string, what: string) {
  navigator.clipboard.writeText(text).then(
    () => toast.success(`${what} copied`),
    () => toast.error("Couldn't copy; select it and copy by hand."),
  );
}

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
      <span className="min-w-0 text-right">{children}</span>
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

  return (
    <Cell title="Sponsor’s report">
      <div className="flex gap-4">
        <div className="grid size-[92px] shrink-0 place-items-center rounded-xl border border-border bg-white p-1.5">
          {qr && (
            // eslint-disable-next-line @next/next/no-img-element -- a data URL made in the browser
            <img src={qr} alt="QR code of the report link" className="size-full" />
          )}
        </div>
        <div className="grid min-w-0 content-start gap-2">
          <p className="text-[12.5px] leading-relaxed text-muted-foreground">
            A private page, no sign-in: joins over time, who stayed, and progress. Bots and prices aren’t on it.
          </p>
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant="secondary" className="h-7 px-2.5 text-xs" onClick={() => copy(url, "Report link")}>
              <Copy /> Copy link
            </Button>
            <Button asChild size="sm" variant="secondary" className="h-7 px-2.5 text-xs">
              <a href={campaign.reportPath} target="_blank" rel="noreferrer">
                <ExternalLink /> Open
              </a>
            </Button>
            {canManage && (
              <Tooltip content="Make a new link; the old one stops working">
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2.5 text-xs"
                  loading={reset.isPending}
                  onClick={() => reset.mutate(undefined, { onSuccess: () => toast.success("New report link", { description: "The old one doesn’t open any more." }) })}
                >
                  <RefreshCw /> New link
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
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={`Delete “${campaign.name}”?`} description="Its joins, leaves and report page go with it. Ending it keeps all of that.">
        <ul className="grid gap-2 text-[13.5px] text-muted-foreground">
          <li>· {count(campaign.joins)} credited joins are deleted.</li>
          <li>· The sponsor’s channel stays with its bots, switched off.</li>
        </ul>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">Keep it</Button>
          </DialogClose>
          <Button
            variant="danger"
            loading={remove.isPending}
            onClick={() =>
              remove.mutate(undefined, {
                onSuccess: () => {
                  toast.success(`${campaign.name} was deleted`);
                  router.replace("/campaigns");
                },
                onError: (e) => toast.error(errorMessage(e)),
              })
            }
          >
            <Trash2 /> Delete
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
  const canManage = me?.user.role === "owner" || me?.user.role === "admin";
  const timeZone = me?.workspace.timeZone ?? "UTC";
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
          title="This campaign doesn’t exist"
          description="It may have been deleted. Every campaign is on the Campaigns page."
          action={
            <Button asChild variant="secondary">
              <Link href="/campaigns">
                <ArrowLeft /> Campaigns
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
  const p = pace(c);
  const broken = c.bots.filter((b) => b.health !== "ready");
  const share = c.target ? Math.min(1, c.progress / c.target) : null;
  const costPerJoin = c.price && c.joins > 0 ? c.price / c.joins : null;
  const r = data.retention;
  const percent = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "—");

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <Link href="/campaigns" className="focus-ring inline-flex items-center gap-1.5 rounded hover:text-foreground">
              <ArrowLeft className="size-3.5" /> Campaigns
            </Link>
            <span className="text-border-strong">/</span>
            <Badge tone={c.status === "paused" && c.pausedFor === "lostRights" ? "rose" : statusTones[c.status]} pulse={c.status === "running"} dot={c.status !== "running"}>
              {statusLine(c)}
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
            {c.chatUsername && <span className="ml-1.5 font-mono text-[14px] text-foreground">@{c.chatUsername}</span>}
            <span className="mx-2 text-border-strong">·</span>
            {c.status === "scheduled" ? `starts ${dateTime(c.startsAt, timeZone)}` : `started ${dateTime(c.startedAt ?? c.startsAt, timeZone)}`}
            {c.price !== null && (
              <>
                <span className="mx-2 text-border-strong">·</span>
                {money(c.price, c.currency)}
              </>
            )}
          </>
        }
        actions={
          canManage && (
            <>
              {c.status === "running" && (
                <Button variant="secondary" onClick={() => run("pause", "Paused: the sponsor is out of the gate")} loading={action.isPending && action.variables === "pause"}>
                  <Pause /> Pause
                </Button>
              )}
              {c.status === "paused" && (
                <Button onClick={() => run("resume", "Running again")} loading={action.isPending && action.variables === "resume"}>
                  <Play /> Resume
                </Button>
              )}
              <Button variant="secondary" onClick={() => setEditing(true)}>
                <Pencil /> Change
              </Button>
              <Menu>
                <MenuTrigger asChild>
                  <Button variant="secondary" size="icon" aria-label="More actions">
                    <MoreHorizontal />
                  </Button>
                </MenuTrigger>
                <MenuContent align="end" className="w-[230px]">
                  <MenuItem onSelect={() => setAgain(true)}>
                    <CopyPlus /> Run it again
                  </MenuItem>
                  <MenuItem onSelect={() => copy(`${window.location.origin}${c.reportPath}`, "Report link")}>
                    <Link2 /> Copy the report link
                  </MenuItem>
                  {c.status !== "finished" && (
                    <>
                      <MenuSeparator />
                      <MenuItem onSelect={() => run("stop", "Ended: the sponsor is out of the gate")}>
                        <Square /> End it now
                      </MenuItem>
                    </>
                  )}
                  <MenuSeparator />
                  <MenuItem tone="danger" onSelect={() => setDeleting(true)}>
                    <Trash2 /> Delete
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
              <div className="font-medium">Paused: the bot can’t check who joined {c.chatTitle}</div>
              <div className="mt-0.5 opacity-90">
                Make {broken.map((b) => `@${b.botUsername}`).join(" and ") || "the bot"} an admin of the channel with “Invite users via link”. It resumes on its own within a minute.
              </div>
            </div>
            <Button asChild size="sm" variant="secondary">
              <Link href="/channels">Channels</Link>
            </Button>
          </div>
        </PageSection>
      )}

      <PageSection className="pb-0">
        <div className="relative grid grid-cols-1 border border-border lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Corners />
          <Reveal className="border-b border-border px-6 py-7 sm:px-8 lg:border-r lg:border-b-0">
            <div className="font-mono text-xs tracking-wide text-subtle uppercase">{c.countNet ? "Members who stayed" : "Joins"}</div>
            <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="font-display tabular text-[clamp(56px,7vw,84px)] leading-none font-medium">{count(c.progress)}</span>
              {c.target && <span className="font-display text-[28px] text-muted-foreground">/ {count(c.target)}</span>}
              {share !== null && <span className="ml-auto font-mono text-[13px] text-muted-foreground">{Math.round(share * 100)}%</span>}
            </div>
            {c.target && <ProgressDashes total={30} done={Math.min(30, Math.round((share ?? 0) * 30))} className="mt-5" label="Progress to the target" />}
            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[13px] text-muted-foreground">
              {p && (
                <span className={cn("inline-flex items-center gap-1.5", p.tone === "green" ? "text-green-text" : p.tone === "amber" ? "text-amber-text" : "")}>
                  <StatusDot tone={p.tone === "neutral" ? "blue" : p.tone} /> {p.text} ({count(c.expected ?? 0)} due by now)
                </span>
              )}
              {c.status === "scheduled" && <span>Starts {fromNow(c.startsAt, now)}</span>}
              {c.endsAt && c.status !== "finished" && <span>Ends {dateTime(c.endsAt, timeZone)} · {fromNow(c.endsAt, now)}</span>}
              {c.status === "finished" && c.finishedAt && <span>Ended {dateTime(c.finishedAt, timeZone)}</span>}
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
            { label: "Joined today", value: count(c.joinsToday), hint: c.dailyCap ? `Of ${count(c.dailyCap)} a day at most` : "In your workspace’s day", tone: "blue" as const },
            { label: "Left again", value: count(c.left), hint: c.joins > 0 ? `${percent(c.left, c.joins)} of everyone who joined` : "Noted while the bot is an admin", tone: "rose" as const },
            { label: "Stayed a day", value: percent(r.stayed1, r.joined1), hint: r.joined1 ? `${count(r.stayed1)} of ${count(r.joined1)} who joined a day ago` : "Shows after the first day", tone: "green" as const },
            {
              label: costPerJoin !== null ? "Cost per join" : "Stayed a week",
              value: costPerJoin !== null ? money(Number(costPerJoin.toFixed(c.currency === "IRT" ? 0 : 3)), c.currency) : percent(r.stayed7, r.joined7),
              hint: costPerJoin !== null ? `Stayed a week: ${percent(r.stayed7, r.joined7)}` : r.joined7 ? `${count(r.stayed7)} of ${count(r.joined7)}` : "Shows after the first week",
              tone: "violet" as const,
            },
          ].map((stat, i) => (
            <Reveal key={stat.label} delay={i * 0.05} className={cn("border-border px-5 py-6 sm:px-8", statCell[i])}>
              <Stat label={stat.label} value={stat.value} hint={stat.hint} tone={stat.tone} />
            </Reveal>
          ))}
        </div>
      </PageSection>

      <PageSection className="pb-0">
        <SectionTitle title="Joins per day" description={`Since it started, in your workspace’s time zone. ${count(c.left)} left again so far.`} />
        <div className="relative border border-border px-4 pt-6 pb-2 sm:px-6">
          <Corners />
          <ActivityChart
            series={data.joinsByDay}
            unit={["join", "joins"]}
            emptyTitle={c.status === "scheduled" ? "Not started yet" : "No joins yet"}
            emptyText={c.status === "scheduled" ? "Joins show up here from the first day." : "Every join through its link, or while the gate asks, counts here."}
          />
        </div>
      </PageSection>

      <PageSection>
        <div className="relative">
          <Corners />
          <div className="grid grid-cols-1 gap-px border border-border bg-border lg:grid-cols-3">
            <Cell title="Bots and links">
              <ul className="divide-y divide-border">
                {c.bots.map((b) => {
                  const bot = list?.bots.find((x) => x.id === b.botId);
                  return (
                    <li key={b.botId} className="grid gap-1.5 py-2.5">
                      <div className="flex items-center gap-2.5">
                        {bot && <BotAvatar bot={bot} size={24} />}
                        <span className="min-w-0 flex-1 truncate font-mono text-[12.5px]">@{b.botUsername}</span>
                        {b.health && <Badge tone={healthTones[b.health]} dot>{b.health === "ready" ? "Ready" : healthLabels[b.health]}</Badge>}
                      </div>
                      {b.link ? (
                        <button type="button" onClick={() => copy(b.link!, "Campaign link")} className="focus-ring flex items-center gap-1.5 rounded pl-[34px] text-left font-mono text-[11.5px] text-muted-foreground hover:text-foreground">
                          <span className="truncate">{b.link}</span>
                          <Copy className="size-3 shrink-0" />
                        </button>
                      ) : (
                        <span className="pl-[34px] text-[11.5px] text-subtle">
                          {c.status === "finished" ? "Its link was revoked when it ended." : c.status === "scheduled" ? "Its link is made when it starts." : "No link of its own yet: joins through the gate still count."}
                        </span>
                      )}
                      {b.countRequests && <span className="pl-[34px] text-[11.5px] text-muted-foreground">Join requests count as joined</span>}
                    </li>
                  );
                })}
              </ul>
            </Cell>
            <Cell title="How people joined">
              {data.via.length === 0 ? (
                <p className="text-[13px] text-muted-foreground">Nobody yet.</p>
              ) : (
                <div className="grid gap-3">
                  {data.via.map((v) => (
                    <div key={v.via}>
                      <div className="flex items-baseline justify-between text-[13px]">
                        <span>{viaLabels[v.via] ?? v.via}</span>
                        <span className="font-mono text-[12px] text-muted-foreground">{count(v.count)}</span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-blue" style={{ width: `${(v.count / Math.max(1, c.joins)) * 100}%` }} />
                      </div>
                    </div>
                  ))}
                  <p className="text-[12px] text-muted-foreground">{count(r.stillIn)} are still in the channel, as far as the bot can see.</p>
                </div>
              )}
            </Cell>
            <Cell title="Terms" aside={canManage && <Button size="sm" variant="secondary" className="h-7 px-2.5 text-xs" onClick={() => setEditing(true)}><Pencil /> Change</Button>}>
              <div className="divide-y divide-border">
                <Row label="Target">{c.target ? `${count(c.target)} ${c.countNet ? "members (net)" : "joins"}` : "None"}</Row>
                <Row label="Ends">{c.endsAt ? dateTime(c.endsAt, timeZone) : "At the target"}</Row>
                <Row label="A day, at most">{c.dailyCap ? count(c.dailyCap) : "No limit"}</Row>
                <Row label="Priority">{priorityLabels[c.priority]}</Row>
                <Row label="Shown for">{c.categories.length ? c.categories.join(", ") : "All content"}</Row>
                <Row label="Price">{c.price !== null ? money(c.price, c.currency) : "Not recorded"}</Row>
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
