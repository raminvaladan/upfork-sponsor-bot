"use client";

import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Copy,
  ExternalLink,
  KeyRound,
  MessageSquareText,
  MoreHorizontal,
  Pause,
  Play,
  Radio,
  RadioTower,
  RefreshCw,
  RotateCcw,
  Trash2,
  Users as UsersIcon,
  Webhook,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { PageHeader, PageSection } from "@/components/shell/page";
import { Badge, StatusDot } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar, EmptyState, Stat } from "@/components/ui/data";
import { ExportButton } from "@/components/ui/export-button";
import { Dialog, DialogClose, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { PasswordInput } from "@/components/ui/input";
import { Corners } from "@/components/ui/marks";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Reveal } from "@/components/ui/reveal";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TD, TH, THead, TRow } from "@/components/ui/table";
import { Tooltip } from "@/components/ui/tooltip";
import { api, ApiError, errorMessage } from "@/lib/api";
import {
  modeLabels,
  statusLabels,
  statusTones,
  useBot,
  useBotAction,
  useBotHealth,
  useBots,
  type BotDetail,
  type BotMode,
  type BotSummary,
} from "@/lib/bots";
import { count, relativeTime, shortDate } from "@/lib/format";
import { useMe } from "@/lib/session";
import { listExportUrl } from "@/lib/statistics";
import { cn } from "@/lib/utils";
import { ChannelAvatar } from "@/components/channels/channel-avatar";
import { UploadersCell } from "@/components/content/uploaders";
import { useBotScope } from "@/lib/bot-scope";
import { channelState, useChannels } from "@/lib/channels";
import { BotAvatar } from "./bot-avatar";

/** Hairlines between four stat cells laid out 2×2 on narrow screens and 4 across on wide ones. */
const statCell = ["border-r border-b xl:border-b-0", "border-b xl:border-r xl:border-b-0", "border-r", ""];

function copy(text: string, what: string) {
  navigator.clipboard.writeText(text).then(
    () => toast.success(`${what} copied`),
    () => toast.error("Couldn't copy; select it and copy by hand."),
  );
}

/** A titled cell in the page's bento grid. */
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
    <div className="flex items-center justify-between gap-4 py-2 text-[13.5px]">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 text-right">{children}</span>
    </div>
  );
}

function Callout({ tone, icon, title, children, action }: { tone: "amber" | "rose"; icon: React.ReactNode; title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div
      className={cn(
        "flex flex-col gap-4 rounded-xl border px-5 py-4 sm:flex-row sm:items-center",
        tone === "amber" ? "border-amber/25 bg-amber-soft text-amber-text" : "border-rose/25 bg-rose-soft text-rose-text",
      )}
    >
      <span className="[&_svg]:size-5">{icon}</span>
      <div className="flex-1">
        <div className="text-[14px] font-medium">{title}</div>
        <div className="mt-0.5 text-[13px] opacity-90">{children}</div>
      </div>
      {action}
    </div>
  );
}

function ConnectionCell({ detail }: { detail: BotDetail }) {
  const bot = detail.bot;
  const health = useBotHealth(bot.id, bot.status !== "paused");
  const report = health.data;

  return (
    <Cell
      title="Connection"
      aside={
        <Tooltip content="Ask Telegram again">
          <Button variant="ghost" size="icon-sm" aria-label="Check the connection again" onClick={() => health.refetch()} disabled={health.isFetching}>
            <RefreshCw className={cn(health.isFetching && "animate-spin")} />
          </Button>
        </Tooltip>
      }
    >
      <div className="divide-y divide-border">
        <Row label="Mode">
          <span className="inline-flex items-center gap-1.5">
            {bot.mode === "webhook" ? <Webhook className="size-3.5" /> : <Radio className="size-3.5" />}
            {modeLabels[bot.mode]}
          </span>
        </Row>
        {detail.webhookUrl && (
          <Row label="Webhook">
            <button
              type="button"
              onClick={() => copy(detail.webhookUrl!, "Webhook address")}
              className="focus-ring inline-flex max-w-[220px] items-center gap-1.5 rounded font-mono text-[12px] text-muted-foreground hover:text-foreground"
            >
              <span className="truncate">{detail.webhookUrl.replace(/^https:\/\//, "")}</span>
              <Copy className="size-3 shrink-0" />
            </button>
          </Row>
        )}
        <Row label="Telegram">
          {bot.status === "paused" ? (
            <span className="text-muted-foreground">Not asked while paused</span>
          ) : !report ? (
            <Skeleton className="ml-auto h-3.5 w-24" />
          ) : report.reachable ? (
            <span className="inline-flex items-center gap-2">
              {report.webhook && report.webhook.pendingUpdateCount > 0
                ? `${count(report.webhook.pendingUpdateCount)} waiting at Telegram`
                : "Reachable"}
              <StatusDot tone={report.webhook?.matches === false ? "amber" : "green"} />
            </span>
          ) : (
            <span className="inline-flex items-center gap-2 text-rose-text">
              Unreachable <StatusDot tone="rose" />
            </span>
          )}
        </Row>
        {report?.webhook?.lastErrorMessage && (
          <div className="py-2 text-[12.5px] text-rose-text">
            Telegram’s last delivery error ({relativeTime(report.webhook.lastErrorAt)}): {report.webhook.lastErrorMessage}
          </div>
        )}
        {report?.webhook && !report.webhook.matches && bot.status === "active" && (
          <div className="py-2 text-[12.5px] text-amber-text">
            {bot.mode === "webhook"
              ? "Telegram is set to deliver somewhere else. Switching modes twice puts it back."
              : "A webhook is still set at Telegram; the poller removes it."}
          </div>
        )}
        {!report?.reachable && report?.error && <div className="py-2 text-[12.5px] text-rose-text">{report.error}</div>}
        <Row label="Sending">
          {report?.sender ? (
            <span className="inline-flex items-center gap-2 font-mono text-[12px]">
              {report.sender.worker} <StatusDot tone={report.sender.alive ? "green" : "amber"} pulse={report.sender.alive} />
            </span>
          ) : (
            <span className="text-muted-foreground">{bot.status === "active" ? "Starting…" : "Stopped"}</span>
          )}
        </Row>
        {bot.mode === "polling" && (
          <Row label="Polling">
            {report?.poller ? (
              <span className="inline-flex items-center gap-2 font-mono text-[12px]">
                {report.poller.worker} <StatusDot tone={report.poller.alive ? "green" : "amber"} pulse={report.poller.alive} />
              </span>
            ) : (
              <span className="text-muted-foreground">{bot.status === "active" ? "Starting…" : "Stopped"}</span>
            )}
          </Row>
        )}
      </div>
      {report && <div className="mt-3 text-[11.5px] text-subtle">Checked {relativeTime(report.checkedAt)}</div>}
    </Cell>
  );
}

function QueueCell({ detail, canManage }: { detail: BotDetail; canManage: boolean }) {
  const q = detail.queue;
  const retry = useBotAction<{ retried: number }>(() => api(`/bots/${detail.bot.id}/retry-failed`, { method: "POST" }));
  return (
    <Cell title="Queues">
      <div className="divide-y divide-border">
        <Row label="Updates waiting">{count(q.inboxPending)}</Row>
        <Row label="Updates that failed">
          <span className="inline-flex items-center gap-2">
            <span className={cn(q.inboxDead > 0 && "text-rose-text")}>{count(q.inboxDead)}</span>
            {q.inboxDead > 0 && canManage && (
              <Button
                size="sm"
                variant="secondary"
                className="h-7 px-2.5 text-xs"
                loading={retry.isPending}
                onClick={() => retry.mutate(undefined, { onSuccess: (r) => toast.success(`${r.retried} updates queued again`) })}
              >
                <RotateCcw /> Retry
              </Button>
            )}
          </span>
        </Row>
        <Row label="Messages waiting">{count(q.outboxPending)}</Row>
        <Row label="Messages that failed">
          <span className={cn(q.outboxFailed > 0 && "text-rose-text")}>{count(q.outboxFailed)}</span>
        </Row>
      </div>
    </Cell>
  );
}

function GateCell({ bot }: { bot: BotSummary }) {
  const { data } = useChannels(bot.id);
  const { setBotId } = useBotScope();
  const router = useRouter();
  const channels = data?.channels ?? [];
  const arrange = () => {
    setBotId(bot.id);
    router.push("/channels");
  };
  return (
    <Cell
      title="Gate"
      aside={
        <Button size="sm" variant="secondary" className="h-7 px-2.5 text-xs" onClick={arrange}>
          <RadioTower /> Arrange
        </Button>
      }
    >
      {!data ? (
        <Skeleton className="h-12" />
      ) : channels.length === 0 ? (
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          No channels yet, so links hand out content straight away. Add your channel and your sponsors’ to make visitors join
          first.
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {channels.map((channel) => (
            <li key={channel.id} className={cn("flex items-center gap-3 py-2.5", !channel.inGate && "opacity-60")}>
              <ChannelAvatar channel={channel} size={28} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13.5px] font-medium">{channel.title}</div>
                <div className="truncate text-[11.5px] text-muted-foreground">
                  {channelState(channel).label} · {count(channel.joinsWeek)} joined in 7 days
                </div>
              </div>
              <StatusDot tone={channelState(channel).tone} />
            </li>
          ))}
        </ul>
      )}
      <Link
        href={`/bots/${bot.id}/messages`}
        className="focus-ring mt-4 flex items-center gap-3 rounded-xl border border-border px-3.5 py-3 transition-colors hover:bg-muted/60"
      >
        <MessageSquareText className="size-4 text-muted-foreground" />
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-medium">Messages</span>
          <span className="block text-[12px] text-muted-foreground">What @{bot.username} says, in any language</span>
        </span>
        <ArrowRight className="size-4 text-subtle" />
      </Link>
    </Cell>
  );
}

function PeopleCell({ detail, canManage }: { detail: BotDetail; canManage: boolean }) {
  const { bot, recentUsers } = detail;
  const link = `https://t.me/${bot.username}`;
  return (
    <section className="bg-background">
      <div className="flex items-center justify-between gap-3 px-6 pt-6 pb-4 sm:px-7">
        <h2 className="font-mono text-xs tracking-wide text-subtle uppercase">Newest people</h2>
        {canManage && recentUsers.length > 0 ? (
          <ExportButton href={listExportUrl("users", bot.id)} label="Everyone as CSV" title={`Everyone who started @${bot.username}, as CSV`} />
        ) : (
          <span className="text-[12px] text-muted-foreground">Updates live</span>
        )}
      </div>
      {recentUsers.length === 0 ? (
        <EmptyState
          className="py-10"
          icon={<UsersIcon />}
          title="Nobody yet"
          description={`Nobody has started @${bot.username} yet. Open it in Telegram and send /start to see yourself appear here.`}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => copy(link, "Link")}>
                <Copy /> Copy t.me link
              </Button>
              <Button asChild size="sm">
                <a href={link} target="_blank" rel="noreferrer">
                  <ExternalLink /> Open in Telegram
                </a>
              </Button>
            </div>
          }
        />
      ) : (
        <Table>
          <THead>
            <TH>Person</TH>
            <TH>Came from</TH>
            <TH className="hidden md:table-cell">First seen</TH>
            <TH align="right" className="hidden lg:table-cell">Visits</TH>
          </THead>
          <tbody>
            {recentUsers.map((user) => (
              <TRow key={user.userId} href={`/users/${bot.id}/${user.userId}`}>
                <TD>
                  <span className="flex items-center gap-3">
                    <Avatar name={user.name} size={30} />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{user.name}</span>
                      <span className="block truncate font-mono text-[11.5px] text-muted-foreground">
                        {user.username ? `@${user.username}` : `id ${user.userId}`}
                      </span>
                    </span>
                    {user.blocked && (
                      <Badge tone="rose" dot className="ml-1">
                        Blocked
                      </Badge>
                    )}
                  </span>
                </TD>
                <TD>
                  {user.firstSource ? (
                    <span className="rounded-md border border-border bg-muted/60 px-1.5 py-0.5 font-mono text-[11.5px] whitespace-nowrap">{user.firstSource}</span>
                  ) : (
                    <span className="text-subtle">Direct</span>
                  )}
                </TD>
                <TD className="hidden whitespace-nowrap text-muted-foreground md:table-cell">{relativeTime(user.firstSeenAt)}</TD>
                <TD align="right" className="hidden whitespace-nowrap text-muted-foreground lg:table-cell">
                  {relativeTime(user.lastSeenAt) === relativeTime(user.firstSeenAt) ? "Once" : `Back ${relativeTime(user.lastSeenAt)}`}
                </TD>
              </TRow>
            ))}
          </tbody>
        </Table>
      )}
    </section>
  );
}

function TokenDialog({ bot, open, onOpenChange }: { bot: BotSummary; open: boolean; onOpenChange: (o: boolean) => void }) {
  const [token, setToken] = React.useState("");
  const replace = useBotAction(() => api<BotSummary>(`/bots/${bot.id}/token`, { method: "PUT", body: { token } }));
  const error = replace.error instanceof ApiError ? (replace.error.fields.token ?? replace.error.message) : replace.error ? errorMessage(replace.error) : undefined;
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) {
          setToken("");
          replace.reset();
        }
      }}
    >
      <DialogContent
        title="Replace the token"
        description={`After /revoke in @BotFather, paste @${bot.username}'s new token. A token of another bot is refused.`}
      >
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            replace.mutate(undefined, {
              onSuccess: () => {
                toast.success("Token replaced", { description: `@${bot.username} is running with the new token.` });
                onOpenChange(false);
                setToken("");
              },
            });
          }}
        >
          <Field label="New token" error={error}>
            <PasswordInput value={token} onChange={(e) => setToken(e.target.value)} placeholder="Paste the new token" leading={<KeyRound />} autoFocus autoComplete="off" />
          </Field>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="ghost">Cancel</Button>
            </DialogClose>
            <Button type="submit" disabled={!token.trim()} loading={replace.isPending}>
              Replace token
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RemoveDialog({ bot, open, onOpenChange }: { bot: BotSummary; open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const remove = useBotAction(() => api<void>(`/bots/${bot.id}`, { method: "DELETE" }));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={`Remove @${bot.username}?`}
        description="The panel stops running it and forgets its people and queues. The bot itself stays yours in Telegram, and you can connect it again later."
      >
        <ul className="grid gap-2 text-[13.5px] text-muted-foreground">
          <li>· {count(bot.users)} people and their history are deleted.</li>
          <li>· The webhook is removed, so Telegram stops delivering here.</li>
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
                  toast.success(`@${bot.username} was removed`);
                  router.replace("/bots");
                },
                onError: (e) => toast.error(errorMessage(e)),
              })
            }
          >
            <Trash2 /> Remove bot
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function BotDetailView({ id }: { id: string }) {
  const { data: detail, isLoading, error } = useBot(id);
  const { data: list } = useBots();
  const { data: me } = useMe();
  const canManage = !!me?.user.can.manage;
  const canRemove = !!me?.user.can.everything;
  const canUpload = !!me?.user.can.operate;
  const [tokenOpen, setTokenOpen] = React.useState(false);
  const [removeOpen, setRemoveOpen] = React.useState(false);

  const action = useBotAction<BotSummary, { path: string; body?: unknown; method?: "POST" | "PUT"; done: string }>(({ path, body, method }) =>
    api<BotSummary>(`/bots/${id}/${path}`, { method: method ?? "POST", body }),
  );
  const run = (path: string, done: string, body?: unknown, method?: "POST" | "PUT") =>
    action.mutate({ path, body, method, done }, { onSuccess: () => toast.success(done), onError: (e) => toast.error(errorMessage(e)) });

  React.useEffect(() => {
    if (detail) document.title = `@${detail.bot.username} · Sponsor Bot`;
  }, [detail]);

  if (error instanceof ApiError && error.status === 404) {
    return (
      <PageSection className="py-24">
        <EmptyState
          icon={<AlertTriangle />}
          title="This bot isn't connected"
          description="It may have been removed. Bots that are connected are all on the Bots page."
          action={
            <Button asChild variant="secondary">
              <Link href="/bots">
                <ArrowLeft /> All bots
              </Link>
            </Button>
          }
        />
      </PageSection>
    );
  }

  if (isLoading || !detail) {
    return (
      <div className="grid gap-4 px-6 pt-12 sm:px-8 lg:px-10">
        <Skeleton className="h-4 w-40" />
        <div className="flex items-center gap-4">
          <Skeleton className="size-14 rounded-2xl" />
          <Skeleton className="h-11 w-72" />
        </div>
        <Skeleton className="h-4 w-80" />
      </div>
    );
  }

  const bot = detail.bot;
  const otherMode: BotMode = bot.mode === "webhook" ? "polling" : "webhook";
  const canSwitch = otherMode === "polling" || (list?.webhookAvailable ?? detail.webhookAvailable);

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <Link href="/bots" className="focus-ring inline-flex items-center gap-1.5 rounded hover:text-foreground">
              <ArrowLeft className="size-3.5" /> Bots
            </Link>
            <span className="text-border-strong">/</span>
            <Badge tone={statusTones[bot.status]} pulse={bot.status === "active"} dot={bot.status !== "active"}>
              {statusLabels[bot.status]}
            </Badge>
          </>
        }
        title={
          <span className="flex items-center gap-4">
            <BotAvatar bot={bot} size={52} />
            <span className="min-w-0 truncate">{bot.name}</span>
          </span>
        }
        description={
          <>
            <span className="font-mono text-[14px] text-foreground">@{bot.username}</span>
            <span className="mx-2 text-border-strong">·</span>connected {me ? shortDate(bot.createdAt, me.workspace.timeZone) : ""}
            <span className="mx-2 text-border-strong">·</span>token <span className="font-mono text-[13px]">••••{bot.tokenHint}</span>
          </>
        }
        actions={
          <>
            <Button asChild variant="secondary">
              <a href={`https://t.me/${bot.username}`} target="_blank" rel="noreferrer">
                <ExternalLink /> Open in Telegram
              </a>
            </Button>
            {canManage && bot.status !== "tokenInvalid" && (
              bot.status === "paused" ? (
                <Button onClick={() => run("resume", `@${bot.username} is running again`)} loading={action.isPending && action.variables?.path === "resume"}>
                  <Play /> Resume
                </Button>
              ) : (
                <Button variant="secondary" onClick={() => run("pause", `@${bot.username} is paused`)} loading={action.isPending && action.variables?.path === "pause"}>
                  <Pause /> Pause
                </Button>
              )
            )}
            {canManage && (
              <Menu>
                <MenuTrigger asChild>
                  <Button variant="secondary" size="icon" aria-label="More actions">
                    <MoreHorizontal />
                  </Button>
                </MenuTrigger>
                <MenuContent align="end" className="w-[248px]">
                  <MenuItem asChild>
                    <Link href={`/bots/${bot.id}/messages`}>
                      <MessageSquareText /> Edit messages
                    </Link>
                  </MenuItem>
                  <MenuItem onSelect={() => run("refresh", "Name and photo read again from Telegram")}>
                    <RefreshCw /> Read name and photo again
                  </MenuItem>
                  <MenuItem
                    disabled={!canSwitch}
                    onSelect={() => run("mode", `Switched to ${modeLabels[otherMode].toLowerCase()}`, { mode: otherMode }, "PUT")}
                  >
                    {otherMode === "webhook" ? <Webhook /> : <Radio />} Switch to {modeLabels[otherMode].toLowerCase()}
                  </MenuItem>
                  <MenuItem onSelect={() => setTokenOpen(true)}>
                    <KeyRound /> Replace the token
                  </MenuItem>
                  {canRemove && (
                    <>
                      <MenuSeparator />
                      <MenuItem tone="danger" onSelect={() => setRemoveOpen(true)}>
                        <Trash2 /> Remove bot
                      </MenuItem>
                    </>
                  )}
                </MenuContent>
              </Menu>
            )}
          </>
        }
      />

      {(bot.status === "tokenInvalid" || bot.status === "paused") && (
        <PageSection className="pb-0">
          {bot.status === "tokenInvalid" ? (
            <Callout
              tone="rose"
              icon={<KeyRound />}
              title="Telegram refused this bot's token"
              action={
                canManage && (
                  <Button variant="danger" size="sm" onClick={() => setTokenOpen(true)}>
                    Replace the token
                  </Button>
                )
              }
            >
              It was probably revoked in @BotFather. Nothing is received or sent until the new token is in. {bot.statusDetail && <span className="font-mono text-[12px]">({bot.statusDetail})</span>}
            </Callout>
          ) : (
            <Callout tone="amber" icon={<Pause />} title="Paused">
              The bot doesn’t answer anyone right now. Telegram keeps what people send for up to 24 hours, and it’s handled
              when you resume.
            </Callout>
          )}
        </PageSection>
      )}

      <PageSection className="pb-0">
        <div className="relative grid grid-cols-2 border border-border xl:grid-cols-4">
          <Corners />
          {[
            { label: "People", value: bot.users, hint: "Everyone who started it", tone: "neutral" as const },
            { label: "New today", value: bot.newToday, hint: "In your workspace's time zone", tone: "blue" as const },
            { label: "Blocked", value: bot.blocked, hint: "People who blocked the bot", tone: "rose" as const },
            { label: "Messages sent today", value: detail.queue.sentToday, hint: "Everything the bot said", tone: "green" as const },
          ].map((stat, i) => (
            <Reveal
              key={stat.label}
              delay={i * 0.05}
              className={cn("border-border px-5 py-6 sm:px-8", statCell[i])}
            >
              <Stat label={stat.label} value={count(stat.value)} hint={stat.hint} tone={stat.tone} />
            </Reveal>
          ))}
        </div>
      </PageSection>

      <PageSection>
        <div className="relative">
          <Corners />
          <div className="grid grid-cols-1 gap-px border border-border bg-border lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
            <PeopleCell detail={detail} canManage={canManage} />
            <div className="grid content-start divide-y divide-border bg-background">
              <ConnectionCell detail={detail} />
              <UploadersCell botId={bot.id} botUsername={bot.username} canManage={canUpload} />
              <QueueCell detail={detail} canManage={canManage} />
              <GateCell bot={bot} />
            </div>
          </div>
        </div>
      </PageSection>

      <TokenDialog bot={bot} open={tokenOpen} onOpenChange={setTokenOpen} />
      <RemoveDialog bot={bot} open={removeOpen} onOpenChange={setRemoveOpen} />
    </>
  );
}
