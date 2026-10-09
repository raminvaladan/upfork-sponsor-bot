"use client";

import { ArrowRight, GripVertical, Lock, Pin, Plus, RadioTower, Target, Users } from "lucide-react";
import { Reorder, useDragControls } from "motion/react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";
import { BotAvatar } from "@/components/bots/bot-avatar";
import { PageHeader, PageSection } from "@/components/shell/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, Stat } from "@/components/ui/data";
import { Corners } from "@/components/ui/marks";
import { Reveal } from "@/components/ui/reveal";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/toggle";
import { Tooltip } from "@/components/ui/tooltip";
import { api, errorMessage } from "@/lib/api";
import { useBotScope } from "@/lib/bot-scope";
import { useBots, type BotSummary } from "@/lib/bots";
import { channelState, healthAdvice, inGateNow, useChannels, useGateMutation, useTexts, type AvailableChat, type ChannelRow } from "@/lib/channels";
import { count, plural } from "@/lib/format";
import { useMe } from "@/lib/session";
import { cn } from "@/lib/utils";
import { AddChannelDialog } from "./add-channel-dialog";
import { ChannelAvatar } from "./channel-avatar";
import { ChannelDialog } from "./channel-dialog";
import { GatePreview, GateSettingsCard } from "./gate-panel";

/** Hairlines between four stat cells laid out 2×2 on narrow screens and 4 across on wide ones. */
const statCell = ["border-r border-b xl:border-b-0", "border-b xl:border-r xl:border-b-0", "border-r", ""];

function Cell({ title, aside, children, className }: { title: string; aside?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("bg-background", className)}>
      <div className="flex items-center justify-between gap-3 px-6 pt-6 pb-4 sm:px-7">
        <h2 className="font-mono text-xs tracking-wide text-subtle uppercase">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** One channel in a list: who it is, whether it works, how it does, and its switch. */
function ChannelLine({
  channel,
  canManage,
  onOpen,
  grip,
}: {
  channel: ChannelRow;
  canManage: boolean;
  onOpen: () => void;
  grip?: React.ReactNode;
}) {
  const toggle = useGateMutation<boolean, ChannelRow>((inGate) => api<ChannelRow>(`/channels/${channel.id}`, { method: "PUT", body: { inGate } }));
  const advice = healthAdvice(channel);
  return (
    <div className={cn("group flex items-center gap-3 px-4 py-3 sm:px-5", !channel.inGate && "opacity-60")}>
      {grip}
      <button type="button" onClick={onOpen} className="focus-ring flex min-w-0 flex-1 items-center gap-3.5 rounded-lg text-left">
        <ChannelAvatar channel={channel} size={38} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-[14.5px] font-medium">{channel.title}</span>
            {channel.pinned && (
              <Tooltip content="Always shown, outside “channels per visit”">
                <Pin className="size-3.5 shrink-0 text-blue-text" />
              </Tooltip>
            )}
          </span>
          <span className="mt-0.5 flex items-center gap-1.5 truncate text-[12.5px] text-muted-foreground">
            {channel.username ? (
              <span className="font-mono">@{channel.username}</span>
            ) : (
              <span className="inline-flex items-center gap-1">
                <Lock className="size-3" /> Private
              </span>
            )}
            {channel.memberCount !== null && (
              <>
                <span className="text-border-strong">·</span>
                <span className="inline-flex items-center gap-1">
                  <Users className="size-3" /> {count(channel.memberCount)}
                </span>
              </>
            )}
          </span>
          {advice && <span className={cn("mt-1 block text-[12px] leading-snug", channel.health === "noJoinLink" ? "text-amber-text" : "text-rose-text")}>{advice}</span>}
        </span>
      </button>
      {channel.campaign && (
        <Link
          href={`/campaigns/${channel.campaign.id}`}
          className="focus-ring hidden max-w-[180px] items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-[11.5px] text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground sm:inline-flex"
        >
          <Target className="size-3 shrink-0" />
          <span className="truncate">{channel.campaign.name}</span>
          {channel.campaign.target && (
            <span className="shrink-0 font-mono text-[10.5px] text-subtle">
              {count(channel.campaign.progress)}/{count(channel.campaign.target)}
            </span>
          )}
        </Link>
      )}
      <div className="hidden w-[84px] text-right md:block">
        <div className="font-display tabular text-[19px] leading-none">{count(channel.joinsWeek)}</div>
        <div className="mt-1 text-[11px] text-muted-foreground">joined · 7d</div>
      </div>
      <div className="hidden w-[132px] justify-end lg:flex">
        <Badge tone={channelState(channel).tone} dot>
          {channelState(channel).label}
        </Badge>
      </div>
      <Tooltip content={channel.inGate ? "Visitors must join it" : "Not required right now"}>
        <span>
          <Switch
            checked={channel.inGate}
            disabled={!canManage || toggle.isPending}
            aria-label={`${channel.title} is required`}
            onCheckedChange={(inGate) => toggle.mutate(inGate, { onError: (e) => toast.error(errorMessage(e)) })}
          />
        </span>
      </Tooltip>
    </div>
  );
}

function DraggableChannel({ channel, canManage, onOpen, onDrop }: { channel: ChannelRow; canManage: boolean; onOpen: () => void; onDrop: () => void }) {
  const controls = useDragControls();
  return (
    <Reorder.Item
      value={channel}
      dragListener={false}
      dragControls={controls}
      onDragEnd={onDrop}
      className="relative border-b border-border bg-background last:border-b-0"
      whileDrag={{ scale: 1.01, boxShadow: "var(--shadow-lift)", zIndex: 10 }}
    >
      <ChannelLine
        channel={channel}
        canManage={canManage}
        onOpen={onOpen}
        grip={
          canManage ? (
            <button
              type="button"
              aria-label={`Drag ${channel.title} to reorder`}
              onPointerDown={(e) => controls.start(e)}
              className="focus-ring -ml-1 grid h-9 w-5 shrink-0 cursor-grab touch-none place-items-center rounded text-subtle hover:text-foreground active:cursor-grabbing"
            >
              <GripVertical className="size-4" />
            </button>
          ) : undefined
        }
      />
    </Reorder.Item>
  );
}

/** Channels the bot is already an admin in (Telegram said so) that aren't in the gate yet. */
function Suggestions({ chats, onPick }: { chats: AvailableChat[]; onPick: (chat: AvailableChat) => void }) {
  if (chats.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-border bg-muted/30 px-5 py-3.5">
      <span className="text-[12.5px] text-muted-foreground">Also an admin in</span>
      {chats.slice(0, 6).map((chat) => (
        <button
          key={`${chat.botId}:${chat.chatId}`}
          type="button"
          onClick={() => onPick(chat)}
          className="focus-ring inline-flex h-7 items-center gap-1.5 rounded-full border border-border bg-card pr-2.5 pl-1 text-[12.5px] transition-colors hover:border-border-strong"
        >
          <ChannelAvatar channel={{ title: chat.title ?? "Chat" }} size={20} />
          <span className="max-w-[160px] truncate">{chat.title ?? chat.chatId}</span>
          <Plus className="size-3 text-muted-foreground" />
        </button>
      ))}
    </div>
  );
}

/** One bot's gate: its channels in order (drag to change it), its settings, and what visitors see. */
function BotGate({ bot, channels, available, canManage, onAdd, onOpen }: {
  bot: BotSummary;
  channels: ChannelRow[];
  available: AvailableChat[];
  canManage: boolean;
  onAdd: (chat?: AvailableChat) => void;
  onOpen: (id: string) => void;
}) {
  const [order, setOrder] = React.useState(channels);
  const [syncedFrom, setSyncedFrom] = React.useState(channels);
  const [dragging, setDragging] = React.useState(false);
  if (syncedFrom !== channels && !dragging) {
    setSyncedFrom(channels);
    setOrder(channels);
  }
  const reorder = useGateMutation<string[], void>((ids) => api<void>(`/bots/${bot.id}/channel-order`, { method: "PUT", body: { ids } }));
  const persist = () => {
    setDragging(false);
    const ids = order.map((c) => c.id);
    if (ids.join() === channels.map((c) => c.id).join()) return;
    reorder.mutate(ids, { onError: (e) => toast.error(errorMessage(e)) });
  };

  const ready = channels.filter(inGateNow);
  const joinsToday = channels.reduce((n, c) => n + c.joinsToday, 0);
  const joinsWeek = channels.reduce((n, c) => n + c.joinsWeek, 0);
  const shownWeek = channels.reduce((n, c) => n + c.shownWeek, 0);
  const stats = [
    { label: "In the gate", value: count(ready.length), hint: channels.length === ready.length ? "Every channel is asked for" : `of ${plural(channels.length, "channel")}`, tone: "green" as const },
    { label: "Joined today", value: count(joinsToday), hint: "Through the gate", tone: "blue" as const },
    { label: "Joined in 7 days", value: count(joinsWeek), hint: "Visitors who weren’t members", tone: "neutral" as const },
    {
      label: "Asked in 7 days",
      value: count(shownWeek),
      hint: shownWeek > 0 ? `${Math.round((joinsWeek / shownWeek) * 100)}% of asks became joins` : "Join buttons shown",
      tone: "violet" as const,
    },
  ];

  return (
    <>
      <PageSection className="pb-0">
        <div className="relative grid grid-cols-2 border border-border xl:grid-cols-4">
          <Corners />
          {stats.map((stat, i) => (
            <Reveal key={stat.label} delay={i * 0.05} className={cn("border-border px-5 py-6 sm:px-8", statCell[i])}>
              <Stat label={stat.label} value={stat.value} hint={stat.hint} tone={stat.tone} />
            </Reveal>
          ))}
        </div>
      </PageSection>

      <PageSection>
        <div className="relative">
          <Corners />
          <div className="grid grid-cols-1 gap-px border border-border bg-border lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <div className="grid content-start divide-y divide-border bg-background">
              <Cell
                title="Channels"
                aside={channels.length > 1 && canManage ? <span className="text-[12px] text-muted-foreground">Drag to reorder</span> : undefined}
              >
                {channels.length === 0 ? (
                  <div className="px-6 pb-8 sm:px-7">
                    <EmptyState
                      className="py-8"
                      icon={<RadioTower />}
                      title="No channels yet"
                      description={`Add your own channel first, then your sponsors’. Make @${bot.username} an admin in each, with “Invite users via link”.`}
                      action={
                        canManage && (
                          <Button onClick={() => onAdd()}>
                            <Plus /> Add a channel
                          </Button>
                        )
                      }
                    />
                  </div>
                ) : (
                  <Reorder.Group
                    axis="y"
                    values={order}
                    onReorder={(next) => {
                      setDragging(true);
                      setOrder(next);
                    }}
                    className="border-t border-border"
                  >
                    {order.map((channel) => (
                      <DraggableChannel key={channel.id} channel={channel} canManage={canManage} onOpen={() => onOpen(channel.id)} onDrop={persist} />
                    ))}
                  </Reorder.Group>
                )}
                {canManage && <Suggestions chats={available} onPick={onAdd} />}
              </Cell>
              <Cell title="Settings">
                <div className="border-t border-border">
                  <GateSettingsCard bot={bot} canManage={canManage} />
                </div>
              </Cell>
            </div>
            <div className="bg-background px-6 py-6 sm:px-7">
              <div className="lg:sticky lg:top-6">
                <h2 className="mb-4 font-mono text-xs tracking-wide text-subtle uppercase">What visitors see</h2>
                <GatePreview bot={bot} channels={order} />
              </div>
            </div>
          </div>
        </div>
      </PageSection>
    </>
  );
}

/** Every bot's channels at once, a block per bot. */
function AllGates({ bots, channels, canManage, onOpen, onArrange }: {
  bots: BotSummary[];
  channels: ChannelRow[];
  canManage: boolean;
  onOpen: (id: string) => void;
  onArrange: (botId: string) => void;
}) {
  return (
    <PageSection>
      <div className="relative">
        <Corners />
        <div className="divide-y divide-border border border-border">
          {bots.map((bot) => {
            const own = channels.filter((c) => c.botId === bot.id);
            const ready = own.filter(inGateNow).length;
            return (
              <section key={bot.id}>
                <div className="flex flex-wrap items-center gap-3 bg-muted/30 px-5 py-3.5">
                  <BotAvatar bot={bot} size={30} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14px] font-medium">{bot.name}</div>
                    <div className="font-mono text-[12px] text-muted-foreground">
                      @{bot.username} · {own.length === 0 ? "no channels yet" : `${ready} of ${plural(own.length, "channel")} in the gate`}
                    </div>
                  </div>
                  <Button variant="secondary" size="sm" onClick={() => onArrange(bot.id)}>
                    {own.length === 0 ? "Set up" : "Arrange"} <ArrowRight />
                  </Button>
                </div>
                {own.length > 0 && (
                  <div className="divide-y divide-border border-t border-border">
                    {own.map((channel) => (
                      <ChannelLine key={channel.id} channel={channel} canManage={canManage} onOpen={() => onOpen(channel.id)} />
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>
    </PageSection>
  );
}

export function ChannelsView() {
  const { botId, setBotId } = useBotScope();
  const { data: list } = useBots();
  const { data, isLoading } = useChannels(botId);
  const { data: me } = useMe();
  const canManage = me?.user.role === "owner" || me?.user.role === "admin";
  const bots = list?.bots ?? [];
  const scoped = botId ? bots.find((b) => b.id === botId) : bots.length === 1 ? bots[0] : undefined;
  const { data: texts } = useTexts(scoped?.id ?? null);
  const [adding, setAdding] = React.useState(false);
  const [addChat, setAddChat] = React.useState<AvailableChat | null>(null);
  const [openId, setOpenId] = React.useState<string | null>(null);

  const channels = data?.channels ?? [];
  const available = data?.available ?? [];
  const ready = channels.filter(inGateNow).length;
  const startAdd = (chat?: AvailableChat) => {
    setAddChat(chat ?? null);
    setAdding(true);
  };

  return (
    <>
      <PageHeader
        eyebrow={
          channels.length > 0 ? (
            <Badge tone="outline">
              {ready} of {plural(channels.length, "channel")} in the gate{scoped ? ` of @${scoped.username}` : ""}
            </Badge>
          ) : undefined
        }
        title="Channels"
        description="The channels visitors join before they get content: yours and your sponsors’. Each visitor is checked live, and gets the file the moment they’re in."
        actions={
          canManage && bots.length > 0 ? (
            <Button onClick={() => startAdd()}>
              <Plus /> Add a channel
            </Button>
          ) : undefined
        }
      />

      {list && bots.length === 0 ? (
        <PageSection className="py-16">
          <EmptyState
            icon={<RadioTower />}
            title="Connect a bot first"
            description="Channels belong to a bot: it checks who joined them. Connect one, then come back."
            action={
              <Button asChild>
                <Link href="/bots?connect=1">Connect a bot</Link>
              </Button>
            }
          />
        </PageSection>
      ) : isLoading || !list ? (
        <PageSection>
          <div className="grid gap-3">
            <Skeleton className="h-28" />
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-16" />
            ))}
          </div>
        </PageSection>
      ) : scoped ? (
        <BotGate
          key={scoped.id}
          bot={scoped}
          channels={channels.filter((c) => c.botId === scoped.id)}
          available={available.filter((c) => c.botId === scoped.id)}
          canManage={canManage}
          onAdd={startAdd}
          onOpen={setOpenId}
        />
      ) : (
        <AllGates bots={bots} channels={channels} canManage={canManage} onOpen={setOpenId} onArrange={setBotId} />
      )}

      <AddChannelDialog
        open={adding}
        onOpenChange={setAdding}
        bots={bots}
        defaultBotId={scoped?.id ?? null}
        available={available}
        initialChat={addChat}
      />
      <ChannelDialog
        channelId={openId}
        onOpenChange={(open) => !open && setOpenId(null)}
        canManage={canManage}
        defaultButton={texts?.find((t) => t.key === "join_button")?.value ?? "Join {channel}"}
      />
    </>
  );
}
