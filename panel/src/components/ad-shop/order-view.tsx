"use client";

import { ArrowLeft, ArrowUpRight, Check, Clock3, Pencil, X } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";
import { BotAvatar } from "@/components/bots/bot-avatar";
import { ChannelAvatar } from "@/components/channels/channel-avatar";
import { PageHeader, PageSection } from "@/components/shell/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar, CalendarChip, EmptyState, ProgressDashes } from "@/components/ui/data";
import { Dialog, DialogClose, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { Corners } from "@/components/ui/marks";
import { Skeleton } from "@/components/ui/skeleton";
import { api, ApiError, errorMessage } from "@/lib/api";
import { kindLabels, stateLabels, stateTones, usdt } from "@/lib/ad-shop";
import { clockLabel, dayKey, dayLabel, dayOf, formatDay, minutesOf } from "@/lib/calendar";
import {
  orderStatusLabels,
  orderStatusTones,
  quickReasons,
  useOrder,
  useOrderMutation,
  useSlotOptions,
  type OrderDetail,
} from "@/lib/orders";
import { useMe } from "@/lib/session";
import { TelegramText } from "@/lib/telegram-html";
import { dateTime, fromNow } from "@/lib/time";
import { cn } from "@/lib/utils";
import { TimeLeft } from "./orders-view";

const tgVars = { "--tg-link": "var(--blue)", "--tg-accent": "var(--blue)", "--tg-accent-soft": "var(--blue-soft)" } as React.CSSProperties;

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

/**
 * The ad as it will run: for a post or a broadcast its picture, its text with the advertiser's formatting and its link
 * button; for a sponsorship, the gate with their channel's Join button.
 */
function AdPreview({ detail }: { detail: OrderDetail }) {
  const { order } = detail;
  const [failed, setFailed] = React.useState(false);
  if (order.kind === "gateSponsorship")
    return (
      <div style={tgVars} className="grid max-w-[460px] gap-1.5">
        <div className="rounded-2xl rounded-bl-md border border-border bg-card px-4 py-3 text-[14px] leading-relaxed whitespace-pre-wrap shadow-soft">
          <TelegramText template={detail.gateHtml} values={{}} />
        </div>
        <a
          href={detail.channelUsername ? `https://t.me/${detail.channelUsername}` : undefined}
          target="_blank"
          rel="noreferrer"
          className="relative flex h-10 items-center justify-center rounded-lg bg-foreground/[0.07] px-8 text-[13.5px] font-medium dark:bg-white/[0.09]"
        >
          {detail.joinButton}
          {detail.channelUsername && <ArrowUpRight className="absolute top-1.5 right-1.5 size-3.5 opacity-60" />}
        </a>
        <p className="mt-2 text-[12.5px] text-muted-foreground">
          Their channel in your gate{detail.channelUsername ? <> · <span className="font-mono">@{detail.channelUsername}</span></> : null}. It runs as a campaign once paid.
        </p>
      </div>
    );

  return (
    <div style={tgVars} className="grid max-w-[460px] gap-1.5">
      <div className="overflow-hidden rounded-2xl rounded-bl-md border border-border bg-card shadow-soft">
        {order.hasPreview && !failed ? (
          <div className="relative bg-muted">
            {/* eslint-disable-next-line @next/next/no-img-element -- served by our API with the session cookie */}
            <img src={`/api/ad-shop/orders/${order.id}/media`} alt="The ad’s picture" onError={() => setFailed(true)} className="max-h-[420px] w-full object-cover" />
            {order.mediaKind === "video" && (
              <span className="absolute inset-0 grid place-items-center">
                <span className="grid size-14 place-items-center rounded-full bg-black/55 text-[20px] text-white backdrop-blur-sm">▶</span>
              </span>
            )}
          </div>
        ) : order.mediaKind ? (
          <div className="grid h-40 place-items-center bg-muted text-[13px] text-muted-foreground">The {order.mediaKind} couldn’t be loaded from Telegram.</div>
        ) : null}
        {detail.text && (
          <div dir="auto" className="px-4 py-3 text-[14px] leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">
            <TelegramText template={detail.html} values={{}} />
          </div>
        )}
      </div>
      {detail.link && (
        <a
          href={detail.link}
          target="_blank"
          rel="noreferrer"
          className="relative flex h-10 items-center justify-center rounded-lg bg-foreground/[0.07] px-8 text-[13.5px] font-medium dark:bg-white/[0.09]"
        >
          {detail.linkButton}
          <ArrowUpRight className="absolute top-1.5 right-1.5 size-3.5 opacity-60" />
        </a>
      )}
      {detail.link && (
        <p className="mt-1 truncate font-mono text-[11.5px] text-muted-foreground" title={detail.link}>
          {detail.link}
        </p>
      )}
    </div>
  );
}

/** Rejects with a reason the bot passes on; a few ready reasons to start from. */
function RejectDialog({ open, onOpenChange, detail }: { open: boolean; onOpenChange: (open: boolean) => void; detail: OrderDetail }) {
  const [reason, setReason] = React.useState("");
  const reject = useOrderMutation<string>((text) => api<OrderDetail>(`/ad-shop/orders/${detail.order.id}/reject`, { method: "POST", body: { reason: text } }));
  const fields = reject.error instanceof ApiError ? reject.error.fields : {};
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={`Reject #${detail.order.number}`} description={`The bot tells ${detail.order.name} why, and the times they picked are free again.`}>
        <form
          id="reject-form"
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            reject.mutate(reason, {
              onSuccess: () => {
                toast.success(`#${detail.order.number} rejected`, { description: "The bot passed your reason on." });
                onOpenChange(false);
              },
            });
          }}
        >
          <Field label="Why" error={fields.reason} aside={<span className="font-mono">{reason.trim().length}/500</span>}>
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} autoFocus className="min-h-28" placeholder="A sentence they’ll read in the bot." />
          </Field>
          <div className="grid gap-1.5">
            {quickReasons.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => setReason(q)}
                aria-pressed={reason === q}
                className={cn(
                  "focus-ring rounded-lg border px-3 py-2 text-left text-[12.5px] transition-colors",
                  reason === q ? "border-foreground text-foreground" : "border-border text-muted-foreground hover:border-border-strong hover:text-foreground",
                )}
              >
                {q}
              </button>
            ))}
          </div>
          {reject.error && Object.keys(fields).length === 0 && <p className="text-[13px] text-rose-text">{errorMessage(reject.error)}</p>}
        </form>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">Cancel</Button>
          </DialogClose>
          <Button type="submit" form="reject-form" variant="danger" loading={reject.isPending} disabled={!reason.trim()}>
            Reject and tell them
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Moves the order to other times of its card: every future time with room, day by day; the ones it holds are ticked. */
function TimesDialog({ open, onOpenChange, detail, timeZone }: { open: boolean; onOpenChange: (open: boolean) => void; detail: OrderDetail; timeZone: string }) {
  const { data: options, isLoading } = useSlotOptions(detail.order.id, open);
  const [picked, setPicked] = React.useState<string[] | null>(null);
  const [loadedFor, setLoadedFor] = React.useState<string | null>(null);
  const key = open && options ? detail.order.id + options.length : null;
  if (key !== loadedFor) {
    setLoadedFor(key);
    if (key && options) setPicked(options.filter((o) => o.held).map((o) => o.id));
  }
  const save = useOrderMutation<string[]>((slotIds) => api<OrderDetail>(`/ad-shop/orders/${detail.order.id}/slots`, { method: "PUT", body: { slotIds } }));
  const chosen = picked ?? [];
  const days = new Map<string, NonNullable<typeof options>>();
  for (const o of options ?? []) {
    const k = dayKey(dayOf(o.startsAt, timeZone));
    days.set(k, [...(days.get(k) ?? []), o]);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent wide title="Change the times" description="Any future time of this card with room, inside the lead time or past the horizon too. The advertiser sees the new times when you approve.">
        <div className="-mx-6 grid max-h-[56vh] grid-cols-[minmax(0,1fr)] gap-4 overflow-y-auto px-6 pb-1">
          {isLoading || !options ? (
            <Skeleton className="h-40" />
          ) : options.length === 0 ? (
            <p className="text-[13px] text-muted-foreground">This card has no free times. Add some in the calendar.</p>
          ) : (
            [...days.entries()].map(([k, slots]) => {
              const day = dayOf(slots[0].startsAt, timeZone);
              return (
                <div key={k} className="grid gap-2">
                  <div className="text-[12.5px] font-medium">{dayLabel(day)}</div>
                  <div className="flex flex-wrap gap-1.5">
                    {slots.map((o) => {
                      const on = chosen.includes(o.id);
                      return (
                        <button
                          key={o.id}
                          type="button"
                          aria-pressed={on}
                          onClick={() => setPicked(on ? chosen.filter((id) => id !== o.id) : [...chosen, o.id])}
                          className={cn(
                            "focus-ring inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 font-mono text-[12.5px] transition-colors",
                            on ? "border-foreground bg-foreground text-background" : "border-border bg-card hover:border-border-strong",
                          )}
                        >
                          {on && <Check className="size-3" strokeWidth={3} />}
                          {clockLabel(minutesOf(o.startsAt, timeZone))}
                          {!o.held && o.capacity > 1 && <span className={cn("text-[10.5px]", on ? "opacity-70" : "text-subtle")}>{o.capacity - o.taken} left</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
          {save.error && <p className="text-[13px] text-rose-text">{errorMessage(save.error)}</p>}
        </div>
        <DialogFooter className="items-center">
          <span className="mr-auto text-[13px] text-muted-foreground">
            {chosen.length} × {usdt(detail.order.price)} = <span className="font-medium text-foreground">{usdt(chosen.length * detail.order.price)}</span>
          </span>
          <DialogClose asChild>
            <Button variant="ghost">Cancel</Button>
          </DialogClose>
          <Button
            loading={save.isPending}
            disabled={chosen.length === 0}
            onClick={() =>
              save.mutate(chosen, {
                onSuccess: () => {
                  toast.success("Times changed", { description: "The old ones are free again." });
                  onOpenChange(false);
                },
              })
            }
          >
            Save the times
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function OrderView({ id }: { id: string }) {
  const { data: me } = useMe();
  const { data: detail, isLoading, error } = useOrder(id);
  const [rejecting, setRejecting] = React.useState(false);
  const [moving, setMoving] = React.useState(false);
  const approve = useOrderMutation<void>(() => api<OrderDetail>(`/ad-shop/orders/${id}/approve`, { method: "POST" }));
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  React.useEffect(() => {
    if (detail) document.title = `#${detail.order.number} · Orders · Sponsor Bot`;
  }, [detail]);

  const timeZone = me?.workspace.timeZone ?? "UTC";
  const canManage = me?.user.role === "owner" || me?.user.role === "admin";

  if (error)
    return (
      <PageSection>
        <EmptyState icon={<X />} title="That order isn’t here" description={errorMessage(error)} action={<Button asChild variant="secondary"><Link href="/ad-shop/orders">Back to orders</Link></Button>} />
      </PageSection>
    );
  if (isLoading || !detail)
    return (
      <PageSection>
        <Skeleton className="h-10 w-72" />
        <Skeleton className="mt-6 h-[420px] w-full" />
      </PageSection>
    );

  const { order } = detail;
  const inReview = order.status === "review";
  const total = new Date(order.reviewBy ?? 0).getTime() - new Date(order.submittedAt ?? 0).getTime();
  const left = new Date(order.reviewBy ?? 0).getTime() - now;
  const share = total > 0 ? Math.max(0, Math.min(1, left / total)) : 0;

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <Link href="/ad-shop/orders" className="inline-flex items-center gap-1 hover:text-foreground">
              <ArrowLeft className="size-3.5" /> Orders
            </Link>
            <span className="text-border-strong">/</span>
            <span className="font-mono">#{order.number}</span>
            <Badge tone={orderStatusTones[order.status]} dot>
              {orderStatusLabels[order.status]}
            </Badge>
          </>
        }
        title={order.cardName}
        description={`${order.name} ordered ${order.slotCount === 1 ? "one time" : `${order.slotCount} times`} for ${usdt(order.total)} through @${order.botUsername}${order.submittedAt ? `, ${fromNow(order.submittedAt, now)}` : ""}.`}
        actions={
          canManage && (inReview || order.status === "payment") ? (
            <>
              <Button variant="danger-ghost" onClick={() => setRejecting(true)}>
                <X /> Reject
              </Button>
              {inReview && (
                <>
                  <Button variant="secondary" onClick={() => setMoving(true)}>
                    <Pencil /> Change times
                  </Button>
                  <Button
                    variant="blue"
                    loading={approve.isPending}
                    onClick={() =>
                      approve.mutate(undefined, {
                        onSuccess: () => toast.success(`#${order.number} approved`, { description: `The bot told ${order.name}. Their times stay held while they pay.` }),
                        onError: (e) => toast.error(errorMessage(e)),
                      })
                    }
                  >
                    <Check /> Approve
                  </Button>
                </>
              )}
            </>
          ) : undefined
        }
      />

      <PageSection>
        <div className="relative">
          <Corners />
          <div className="grid grid-cols-1 gap-px border border-border bg-border lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
            <Cell title="The ad" aside={<Badge tone="outline">{kindLabels[order.kind]}</Badge>} className="lg:row-span-3">
              <div className="rounded-2xl bg-[radial-gradient(var(--border)_1px,transparent_1px)] [background-size:14px_14px] p-4 sm:p-6">
                <div className="mb-3 flex items-center gap-2.5">
                  {detail.postChannelTitle ? (
                    <ChannelAvatar channel={{ id: detail.postChannelId ?? undefined, title: detail.postChannelTitle, hasPhoto: detail.postChannelHasPhoto }} size={28} />
                  ) : (
                    <BotAvatar bot={{ id: order.botId, name: detail.botName, username: order.botUsername, hasPhoto: detail.botHasPhoto }} size={28} />
                  )}
                  <span className="text-[13px] font-medium">{detail.postChannelTitle ?? detail.botName}</span>
                  <span className="font-mono text-[11px] text-subtle">as it will run</span>
                </div>
                <AdPreview detail={detail} />
              </div>
              {detail.answers.length > 0 && (
                <dl className="mt-6 grid gap-4 border-t border-border pt-5">
                  {detail.answers.map((a) => (
                    <div key={a.id}>
                      <dt className="text-[12.5px] text-muted-foreground">{a.label}</dt>
                      <dd dir="auto" className={cn("mt-1 text-[14px] whitespace-pre-wrap", !a.answer && "text-subtle")}>
                        {a.answer ?? "Skipped"}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </Cell>

            {inReview && order.reviewBy && (
              <Cell title="Review by">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <div className="font-display text-[30px] leading-none font-medium">{dateTime(order.reviewBy, timeZone)}</div>
                    <div className="mt-2">
                      <TimeLeft reviewBy={order.reviewBy} now={now} />
                    </div>
                  </div>
                  <Clock3 className="size-5 text-subtle" />
                </div>
                <ProgressDashes total={16} done={Math.round(share * 16)} className="mt-4" label="Time left to review" />
                <p className="mt-3 text-[12.5px] text-muted-foreground">If nobody decides by then, the order expires and its times are freed. The bot tells the advertiser.</p>
              </Cell>
            )}

            <Cell
              title="Times"
              aside={
                canManage && inReview ? (
                  <Button size="sm" variant="ghost" onClick={() => setMoving(true)}>
                    <Pencil /> Change
                  </Button>
                ) : undefined
              }
            >
              <ul className="grid gap-2">
                {detail.slots.map((s) => {
                  const day = dayOf(s.startsAt, timeZone);
                  return (
                    <li key={s.slotId} className="flex items-center gap-3">
                      <CalendarChip weekday={formatDay(day, { weekday: "short" })} day={day.day} tone={s.state ? stateTones[s.state] : "neutral"} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[14px] font-medium">{dayLabel(day)}</span>
                        <span className="font-mono text-[12.5px] text-muted-foreground">{clockLabel(minutesOf(s.startsAt, timeZone))}</span>
                      </span>
                      {s.state ? <Badge tone={stateTones[s.state]}>{stateLabels[s.state]}</Badge> : <Badge tone="neutral">Freed</Badge>}
                    </li>
                  );
                })}
              </ul>
              <div className="mt-5 flex items-baseline justify-between border-t border-border pt-4 text-[13px] text-muted-foreground">
                <span>
                  {order.slotCount} × {usdt(order.price)}
                </span>
                <span className="font-display tabular text-[26px] text-foreground">{usdt(order.total)}</span>
              </div>
            </Cell>

            <Cell title="Advertiser">
              <div className="flex items-center gap-3">
                <Avatar name={order.name} size={40} />
                <div className="min-w-0">
                  <div className="truncate text-[15px] font-medium">{order.name}</div>
                  <div className="flex flex-wrap items-center gap-x-2 text-[12.5px] text-muted-foreground">
                    {order.username ? (
                      <a href={`https://t.me/${order.username}`} target="_blank" rel="noreferrer" className="font-mono text-blue-text hover:underline">
                        @{order.username}
                      </a>
                    ) : (
                      <span>No username</span>
                    )}
                    <span className="font-mono text-subtle">id {order.userId}</span>
                  </div>
                </div>
              </div>
              <dl className="mt-5 grid gap-2 text-[13px]">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Ordered through</dt>
                  <dd className="font-mono">@{order.botUsername}</dd>
                </div>
                {order.submittedAt && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Sent</dt>
                    <dd>{dateTime(order.submittedAt, timeZone)}</dd>
                  </div>
                )}
                {order.decidedAt && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">{order.status === "rejected" ? "Rejected" : "Approved"}</dt>
                    <dd>
                      {dateTime(order.decidedAt, timeZone)}
                      {detail.decidedByName && <span className="text-muted-foreground"> by {detail.decidedByName}</span>}
                    </dd>
                  </div>
                )}
                {detail.closedAt && order.status !== "rejected" && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">{orderStatusLabels[order.status]}</dt>
                    <dd>{dateTime(detail.closedAt, timeZone)}</dd>
                  </div>
                )}
              </dl>
              {detail.rejectReason && (
                <p className="mt-4 rounded-xl border border-rose/20 bg-rose-soft px-3.5 py-3 text-[13px] text-rose-text">{detail.rejectReason}</p>
              )}
              {order.status === "payment" && (
                <p className="mt-4 rounded-xl border border-blue/20 bg-blue-soft px-3.5 py-3 text-[13px] text-blue-text">
                  Approved. Its times stay held while the advertiser pays in USDT; checking TRON payments arrives in phase 8.
                </p>
              )}
            </Cell>
          </div>
        </div>
      </PageSection>

      <RejectDialog open={rejecting} onOpenChange={setRejecting} detail={detail} />
      <TimesDialog open={moving} onOpenChange={setMoving} detail={detail} timeZone={timeZone} />
    </>
  );
}
