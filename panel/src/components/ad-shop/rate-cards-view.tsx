"use client";

import { AlertTriangle, ArrowDownUp, CalendarDays, Check, GripVertical, Plus, Settings2, Tags } from "lucide-react";
import { Reorder, useDragControls } from "motion/react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";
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
import { cardAsks, cardTerms, kindLabels, kindLines, useAdShopMutation, useRateCards, useSchedule, usdt, type AdKind, type RateCard, type ShopSettings } from "@/lib/ad-shop";
import { useBotScope } from "@/lib/bot-scope";
import { useBots } from "@/lib/bots";
import { count, plural } from "@/lib/format";
import { useMe } from "@/lib/session";
import { cn } from "@/lib/utils";
import { KindTile } from "./parts";
import { RateCardDialog } from "./rate-card-dialog";
import { ShopRulesDialog } from "./shop-rules-dialog";

/** Hairlines between four stat cells laid out 2×2 on narrow screens and 4 across on wide ones. */
const statCell = ["border-r border-b xl:border-b-0", "border-b xl:border-r xl:border-b-0", "border-r", ""];

/** The shop's rules in one sentence, with the way to change them. */
export function RulesLine({ settings, onEdit, canManage }: { settings: ShopSettings; onEdit: () => void; canManage: boolean }) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-muted/40 px-5 py-3.5 sm:flex-row sm:items-center">
      <Settings2 className="hidden size-4 shrink-0 text-muted-foreground sm:block" />
      <p className="flex-1 text-[13.5px] leading-relaxed text-muted-foreground">
        People can book up to <span className="font-medium text-foreground">{plural(settings.horizonDays, "day")}</span> ahead, at least{" "}
        <span className="font-medium text-foreground">{plural(settings.leadHours, "hour")}</span> before a slot, and{" "}
        <span className="font-medium text-foreground">
          {settings.maxSlotsPerOrder === null ? "any number of free slots" : plural(settings.maxSlotsPerOrder, "slot")}
        </span>{" "}
        in one order. You have <span className="font-medium text-foreground">{plural(settings.reviewHours, "hour")}</span> to review each.
      </p>
      {canManage && (
        <Button size="sm" variant="secondary" onClick={onEdit}>
          Change the rules
        </Button>
      )}
    </div>
  );
}

/** One rate card as a pricing card: what it sells, its price, what it asks for, and how much of it is left to sell. */
function PriceCard({ card, canManage, onOpen }: { card: RateCard; canManage: boolean; onOpen: () => void }) {
  const toggle = useAdShopMutation<boolean, RateCard>((active) => api<RateCard>(`/ad-shop/cards/${card.id}/active`, { method: "PUT", body: { active } }));
  const terms = cardTerms(card);
  const asks = cardAsks(card);
  const [whole, cents] = card.price.toFixed(2).split(".");
  return (
    <article
      className={cn(
        "group relative flex h-full flex-col bg-background transition-colors",
        !card.active && "bg-muted/30",
      )}
    >
      <button type="button" onClick={onOpen} className="focus-ring absolute inset-0 z-0 rounded-none" aria-label={`Open ${card.name}`} />
      <div className="pointer-events-none relative flex flex-1 flex-col px-6 pt-6 pb-5 sm:px-7">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <KindTile kind={card.kind} />
            <span className="font-mono text-[11px] tracking-wide text-subtle uppercase">{kindLabels[card.kind]}</span>
          </div>
          <span className="pointer-events-auto relative z-10" onClick={(e) => e.stopPropagation()}>
            <Tooltip content={card.active ? "In the shop" : "Switched off"}>
              <span>
                <Switch
                  checked={card.active}
                  disabled={!canManage || toggle.isPending}
                  aria-label={`${card.name} is in the shop`}
                  onCheckedChange={(active) =>
                    toggle.mutate(active, {
                      onSuccess: () => toast.success(active ? `${card.name} is back in the shop` : `${card.name} is out of the shop`),
                      onError: (e) => toast.error(errorMessage(e)),
                    })
                  }
                />
              </span>
            </Tooltip>
          </span>
        </div>

        <h3 className={cn("mt-6 font-display text-[25px] leading-[1.08] font-medium text-balance", !card.active && "text-muted-foreground")}>{card.name}</h3>
        <div className="mt-4 flex items-baseline gap-2">
          <span className="font-display tabular text-[46px] leading-none font-medium">
            {Number(whole).toLocaleString("en-US")}
            {cents !== "00" && <span className="text-[24px] text-muted-foreground">.{cents}</span>}
          </span>
          <span className="font-mono text-[12px] text-muted-foreground">USDT</span>
        </div>
        {card.description && <p className="mt-3 line-clamp-3 text-[13.5px] leading-relaxed text-muted-foreground">{card.description}</p>}

        <ul className="mt-5 grid gap-2 border-t border-dashed border-border pt-5 text-[13.5px]">
          {terms.map((term) => (
            <li key={term} className="flex items-start gap-2.5">
              <span className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full bg-green-soft text-green-text">
                <Check className="size-2.5" strokeWidth={3} />
              </span>
              {term}
            </li>
          ))}
        </ul>

        {asks.length > 0 && (
          <div className="mt-5 flex flex-wrap gap-1.5">
            {asks.slice(0, 5).map((a) => (
              <span
                key={a.label}
                className={cn(
                  "inline-flex h-6 max-w-full items-center truncate rounded-full border px-2 text-[11.5px]",
                  a.need === "required" ? "border-border-strong text-foreground" : "border-dashed border-border-strong text-muted-foreground",
                )}
              >
                {a.label.length > 34 ? `${a.label.slice(0, 33)}…` : a.label}
              </span>
            ))}
            {asks.length > 5 && <span className="h-6 px-1 text-[11.5px] leading-6 text-subtle">+{asks.length - 5}</span>}
          </div>
        )}

        <div className="mt-auto pt-6">
          {card.problem ? (
            <p className="flex items-start gap-2 rounded-lg bg-rose-soft px-3 py-2 text-[12.5px] leading-snug text-rose-text">
              <AlertTriangle className="mt-px size-3.5 shrink-0" /> {card.problem}
            </p>
          ) : card.active && card.freeAhead === 0 ? (
            <p className="flex items-start gap-2 rounded-lg bg-amber-soft px-3 py-2 text-[12.5px] leading-snug text-amber-text">
              <CalendarDays className="mt-px size-3.5 shrink-0" />
              {card.slotsAhead === 0 ? "No times yet: give it slots in the calendar." : "Every slot ahead is taken."}
            </p>
          ) : null}
          <div className="mt-3 flex items-center justify-between gap-3 border-t border-border pt-4 text-[12.5px] text-muted-foreground">
            <span>
              <span className="font-medium text-foreground tabular">{count(card.freeAhead)}</span> free places ahead
            </span>
            <span>
              <span className="font-medium text-foreground tabular">{count(card.booked)}</span> booked
            </span>
          </div>
        </div>
      </div>
    </article>
  );
}

/** A compact row for arranging the order cards are listed in. */
function ArrangeRow({ card, onDrop }: { card: RateCard; onDrop: () => void }) {
  const controls = useDragControls();
  return (
    <Reorder.Item
      value={card}
      dragListener={false}
      dragControls={controls}
      onDragEnd={onDrop}
      className="relative flex items-center gap-3 border-b border-border bg-background px-4 py-3 last:border-b-0 sm:px-5"
      whileDrag={{ scale: 1.01, boxShadow: "var(--shadow-lift)", zIndex: 10 }}
    >
      <button
        type="button"
        aria-label={`Drag ${card.name} to reorder`}
        onPointerDown={(e) => controls.start(e)}
        className="focus-ring grid h-9 w-6 shrink-0 cursor-grab touch-none place-items-center rounded text-subtle hover:text-foreground active:cursor-grabbing"
      >
        <GripVertical className="size-4" />
      </button>
      <KindTile kind={card.kind} />
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-[14.5px] font-medium", !card.active && "text-muted-foreground")}>{card.name}</span>
        <span className="block text-[12.5px] text-muted-foreground">{kindLabels[card.kind]}</span>
      </span>
      {!card.active && <Badge tone="neutral">Off</Badge>}
      <span className="font-display tabular text-[19px]">{usdt(card.price)}</span>
    </Reorder.Item>
  );
}

function Arrange({ cards, onDone }: { cards: RateCard[]; onDone: () => void }) {
  const [order, setOrder] = React.useState(cards);
  const save = useAdShopMutation<string[], void>((ids) => api<void>("/ad-shop/card-order", { method: "PUT", body: { ids } }));
  const persist = () => {
    const ids = order.map((c) => c.id);
    if (ids.join() === cards.map((c) => c.id).join()) return;
    save.mutate(ids, { onError: (e) => toast.error(errorMessage(e)) });
  };
  return (
    <div className="relative border border-border">
      <Corners />
      <div className="flex items-center justify-between gap-3 border-b border-border bg-muted/30 px-5 py-3">
        <span className="text-[13px] text-muted-foreground">Drag to set the order the bot lists them in.</span>
        <Button size="sm" onClick={onDone}>
          <Check /> Done
        </Button>
      </div>
      <Reorder.Group axis="y" values={order} onReorder={setOrder}>
        {order.map((card) => (
          <ArrangeRow key={card.id} card={card} onDrop={persist} />
        ))}
      </Reorder.Group>
    </div>
  );
}

/**
 * Hatched cells that finish the grid's last row (two columns from md, three from 2xl), so an uneven number of cards
 * never leaves a grey hole between the hairlines.
 */
function Fillers({ count: n }: { count: number }) {
  const md = (2 - (n % 2)) % 2;
  const xl = (3 - (n % 3)) % 3;
  return (
    <>
      {[0, 1].map((i) =>
        i < md || i < xl ? (
          // Not through cn(): tailwind-merge would take bg-hatch for a colour and drop bg-background.
          <div key={i} aria-hidden className={`order-last hidden bg-background ${i < md ? "md:block" : ""} ${i < xl ? "2xl:block" : "2xl:hidden"}`}>
            <div className="h-full bg-hatch" />
          </div>
        ) : null,
      )}
    </>
  );
}

const starts: { kind: AdKind; title: string }[] = [
  { kind: "channelPost", title: "Sell posts in your channel" },
  { kind: "gateSponsorship", title: "Sell a place in your gate" },
  { kind: "broadcast", title: "Sell a message to your users" },
];

export function RateCardsView() {
  const { data: me } = useMe();
  const { botId } = useBotScope();
  const { data: botList } = useBots();
  const { data, isLoading, isError, refetch } = useRateCards();
  const { data: schedule } = useSchedule();
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<RateCard | null>(null);
  const [startKind, setStartKind] = React.useState<AdKind | undefined>();
  const [rules, setRules] = React.useState(false);
  const [arranging, setArranging] = React.useState(false);
  const canManage = me?.user.role === "owner" || me?.user.role === "admin";
  const bots = botList?.bots ?? [];
  const scoped = bots.find((b) => b.id === botId);
  const all = data?.cards ?? [];
  const cards = botId ? all.filter((c) => c.bots.includes(botId)) : all;
  const live = cards.filter((c) => c.active);
  const prices = live.map((c) => c.price);

  const startNew = (kind?: AdKind) => {
    setEditing(null);
    setStartKind(kind);
    setOpen(true);
  };

  const stats = [
    { label: "In the shop", value: count(live.length), hint: cards.length > live.length ? `${cards.length - live.length} switched off` : "Rate cards on sale", tone: "green" as const },
    {
      label: "Prices",
      value: prices.length ? count(Math.min(...prices)) : "–",
      unit: prices.length ? "USDT" : undefined,
      hint: prices.length > 1 ? `up to ${usdt(Math.max(...prices))}` : "The cheapest card",
      tone: "violet" as const,
    },
    { label: "Open, 30 days", value: count(schedule?.next30.open ?? 0), hint: "Places advertisers can book", tone: "blue" as const },
    {
      label: "Booked, 30 days",
      value: count(schedule?.next30.booked ?? 0),
      hint: schedule?.next30.capacity ? `${Math.round((schedule.next30.booked / schedule.next30.capacity) * 100)}% of ${plural(schedule.next30.capacity, "place")}` : "Places held or paid",
      tone: "neutral" as const,
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow={data ? <Badge tone="outline">{plural(live.length, "card")} in the shop{scoped ? ` of @${scoped.username}` : ""}</Badge> : undefined}
        title="Rate cards"
        description="What advertisers can buy in your bot’s ad shop, at what price, and what they hand over. The calendar says when each one can run."
        actions={
          <>
            <Button asChild variant="secondary">
              <Link href="/ad-shop/calendar">
                <CalendarDays /> Calendar
              </Link>
            </Button>
            {canManage && bots.length > 0 && (
              <Button onClick={() => startNew()}>
                <Plus /> New rate card
              </Button>
            )}
          </>
        }
      />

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
                    {isLoading ? "–" : stat.value}
                    {stat.unit && <span className="ml-1.5 font-sans text-sm font-normal tracking-normal text-muted-foreground">{stat.unit}</span>}
                  </>
                }
              />
            </Reveal>
          ))}
        </div>
      </PageSection>

      {data && (
        <PageSection className="pb-0">
          <RulesLine settings={data.settings} canManage={canManage} onEdit={() => setRules(true)} />
        </PageSection>
      )}

      <PageSection>
        {isError ? (
          <div className="relative border border-border">
            <Corners />
            <EmptyState icon={<AlertTriangle />} title="The rate cards didn’t load" description="The server didn’t answer. It may be restarting." action={<Button variant="secondary" onClick={() => refetch()}>Try again</Button>} />
          </div>
        ) : isLoading || !data ? (
          <div className="relative grid grid-cols-1 gap-px border border-border bg-border md:grid-cols-2 2xl:grid-cols-3">
            <Corners />
            {Array.from({ length: 3 }, (_, i) => (
              <div key={i} className="bg-background p-7">
                <Skeleton className="size-9" />
                <Skeleton className="mt-6 h-7 w-2/3" />
                <Skeleton className="mt-4 h-11 w-1/3" />
                <Skeleton className="mt-6 h-24 w-full" />
              </div>
            ))}
          </div>
        ) : cards.length === 0 ? (
          <div className="relative border border-border">
            <Corners />
            <EmptyState
              icon={<Tags />}
              title={all.length > 0 ? `Nothing on sale in @${scoped?.username}` : "Your ad shop is empty"}
              description={
                bots.length === 0
                  ? "Connect a bot first: the ad shop lives inside it."
                  : "Start with what you already sell by hand. A card says what it is, what it costs and what the advertiser sends; the calendar says when."
              }
            />
            {canManage && bots.length > 0 && (
              <div className="grid grid-cols-1 gap-px border-t border-border bg-border md:grid-cols-3">
                {starts.map((s) => (
                  <button key={s.kind} type="button" onClick={() => startNew(s.kind)} className="focus-ring group flex items-start gap-4 bg-background px-6 py-6 text-left transition-colors hover:bg-muted/40">
                    <KindTile kind={s.kind} />
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 text-[14.5px] font-medium">
                        {s.title} <Plus className="size-3.5 text-muted-foreground transition-transform group-hover:rotate-90" />
                      </span>
                      <span className="mt-1 block text-[13px] text-muted-foreground">{kindLines[s.kind]}</span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : arranging ? (
          <Arrange cards={all} onDone={() => setArranging(false)} />
        ) : (
          <>
            {canManage && all.length > 1 && (
              <div className="mb-4 flex justify-end">
                <Button size="sm" variant="ghost" onClick={() => setArranging(true)}>
                  <ArrowDownUp /> Change the order
                </Button>
              </div>
            )}
            <div className="relative grid grid-cols-1 gap-px border border-border bg-border md:grid-cols-2 2xl:grid-cols-3">
              <Corners />
              {cards.map((card, i) => (
                <Reveal key={card.id} delay={Math.min(i, 5) * 0.05} className="h-full bg-background">
                  <PriceCard
                    card={card}
                    canManage={canManage}
                    onOpen={() => {
                      setEditing(card);
                      setStartKind(undefined);
                      setOpen(true);
                    }}
                  />
                </Reveal>
              ))}
              <Fillers count={cards.length + (canManage ? 1 : 0)} />
              {canManage && (
                <button
                  type="button"
                  onClick={() => startNew()}
                  className="focus-ring group flex min-h-[220px] flex-col items-center justify-center gap-3 bg-background text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground"
                >
                  <span className="grid size-11 place-items-center rounded-full border border-dashed border-border-strong transition-transform group-hover:scale-105">
                    <Plus className="size-5" />
                  </span>
                  <span className="text-[14px] font-medium">Another rate card</span>
                </button>
              )}
            </div>
          </>
        )}
      </PageSection>

      <RateCardDialog open={open} onOpenChange={setOpen} editing={editing} startKind={startKind} bots={bots} channels={data?.channels ?? []} />
      {data && <ShopRulesDialog open={rules} onOpenChange={setRules} settings={data.settings} />}
    </>
  );
}
