"use client";

import { ArrowRight, CalendarDays, Clock3, ImageIcon, Inbox, Tags, Undo2, Wallet } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { PageHeader, PageSection } from "@/components/shell/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar, EmptyState, Stat } from "@/components/ui/data";
import { Corners } from "@/components/ui/marks";
import { Reveal } from "@/components/ui/reveal";
import { ExportButton } from "@/components/ui/export-button";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TD, TH, THead, TRow } from "@/components/ui/table";
import { kindLabel, usdt } from "@/lib/ad-shop";
import { useBotScope } from "@/lib/bot-scope";
import { count } from "@/lib/format";
import { orderStatusTones, owesRefund, statusLabel, useOrders, type OrderRow, type OrderTab } from "@/lib/orders";
import { usdtExact, usePaymentSettings } from "@/lib/payments";
import { useMe } from "@/lib/session";
import { listExportUrl } from "@/lib/statistics";
import { dateTime, fromNow } from "@/lib/time";
import { cn } from "@/lib/utils";
import { KindTile } from "./parts";

/** Hairlines between four stat cells laid out 2×2 on narrow screens and 4 across on wide ones. */
const statCell = ["border-e border-b xl:border-b-0", "border-b xl:border-e xl:border-b-0", "border-e", ""];

function useNow() {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** The ad's picture as a small square, or its kind when it has none. */
export function OrderThumb({ order, size = 40 }: { order: Pick<OrderRow, "id" | "hasPreview" | "kind" | "mediaKind">; size?: number }) {
  const [failed, setFailed] = React.useState(false);
  if (order.hasPreview && !failed)
    return (
      <span className="relative shrink-0 overflow-hidden rounded-lg ring-1 ring-border" style={{ width: size, height: size }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- served by our API with the session cookie */}
        <img src={`/api/ad-shop/orders/${order.id}/media`} alt="" width={size} height={size} onError={() => setFailed(true)} className="size-full object-cover" />
        {order.mediaKind === "video" && (
          <span className="absolute inset-e-0.5 bottom-0.5 grid size-3.5 place-items-center rounded-full bg-black/60 text-[7px] text-white">▶</span>
        )}
      </span>
    );
  return order.mediaKind ? (
    <span className="grid shrink-0 place-items-center rounded-lg bg-muted text-subtle ring-1 ring-border" style={{ width: size, height: size }}>
      <ImageIcon className="size-4" />
    </span>
  ) : (
    <KindTile kind={order.kind} className="rounded-lg" />
  );
}

/** How long is left (to review, or to pay), shouting a little once it's under three hours. */
export function TimeLeft({ reviewBy, now }: { reviewBy: string | null; now: number }) {
  if (!reviewBy) return null;
  const ms = new Date(reviewBy).getTime() - now;
  const urgent = ms < 3 * 3_600_000;
  const left = ms <= 0 ? "time’s up" : fromNow(reviewBy, now).replace("in ", "") + " left";
  return (
    <span className={cn("inline-flex items-center gap-1 text-[11.5px]", urgent ? "font-medium text-rose-text" : "text-muted-foreground")}>
      <Clock3 className="size-3" /> {left}
    </span>
  );
}

const emptyText: Record<OrderTab, { title: string; text: string }> = {
  review: { title: "Nothing to review", text: "When someone orders through /ads in your bot, it lands here, with its times held until you decide." },
  payment: { title: "Nothing awaiting payment", text: "Approved orders wait here while the advertiser pays in USDT; each transaction hash they send is checked on TRON." },
  booked: { title: "Nothing booked", text: "Orders paid in full wait here for their times, then run on their own: posts go up, sponsorships join the gate, broadcasts go out." },
  refunds: { title: "No refunds to send", text: "Money owed back shows here: part payments of orders that closed, overpayments, and times that couldn’t run." },
  closed: { title: "Nothing closed yet", text: "Orders that ran, and rejected, withdrawn and expired ones, end up here." },
  all: { title: "No orders yet", text: "Put a rate card on sale and give it times in the calendar; advertisers order with /ads in your bot." },
};

export function OrdersView() {
  const { data: me } = useMe();
  const { botId } = useBotScope();
  const [tab, setTab] = React.useState<OrderTab>("review");
  const { data, isLoading, isPlaceholderData } = useOrders(tab, botId);
  const { data: payments } = usePaymentSettings();
  const now = useNow();
  const timeZone = me?.workspace.timeZone ?? "UTC";
  const summary = data?.summary;

  const stats = [
    {
      label: "To review",
      value: count(summary?.review ?? 0),
      hint: summary?.expiringSoon ? `${summary.expiringSoon} run out within 3 hours` : "Waiting for your decision",
      tone: (summary?.expiringSoon ? "rose" : "amber") as "rose" | "amber",
    },
    { label: "Worth in review", value: summary ? usdt(summary.inReview).replace(" USDT", "") : "0", unit: "USDT", hint: "If you approve them all", tone: "violet" as const },
    {
      label: "Awaiting payment",
      value: count(summary?.payment ?? 0),
      hint: summary?.payment ? `${usdtExact(summary.awaiting)} still to come in` : "Approved, not paid yet",
      tone: "blue" as const,
    },
    {
      label: "Booked",
      value: count(summary?.booked ?? 0),
      hint: "Paid in full, waiting for their times",
      tone: "green" as const,
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow={summary ? <Badge tone={summary.review ? "amber" : "outline"} dot={!!summary.review}>{summary.review ? `${summary.review} waiting for you` : "All reviewed"}</Badge> : undefined}
        title="Orders"
        description="Ad orders from your bots’ shops. Each holds its times until you decide: approve it, move it to other times, or reject it with a reason the bot passes on."
        actions={
          <>
            <ExportButton href={listExportUrl("orders", botId)} label="Export CSV" variant="secondary" title="Every order as CSV" />
            <Button asChild variant="secondary">
              <Link href="/ad-shop/calendar">
                <CalendarDays /> Calendar
              </Link>
            </Button>
            <Button asChild variant="secondary">
              <Link href="/ad-shop/rate-cards">
                <Tags /> Rate cards
              </Link>
            </Button>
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
                    {stat.value}
                    {stat.unit && <span className="ms-1.5 inline-block font-sans text-sm font-normal tracking-normal text-muted-foreground">{stat.unit}</span>}
                  </>
                }
              />
            </Reveal>
          ))}
        </div>
      </PageSection>

      <PageSection>
        {payments && !payments.ready && (
          <Link
            href="/ad-shop/payments"
            className="focus-ring group mb-5 flex items-center gap-3 rounded-xl border border-amber/25 bg-amber-soft px-4 py-3 text-[13px] text-amber-text"
          >
            <Wallet className="size-4 shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="font-medium">Set up payments before approving.</span> Approving an order sends its payment details, so the shop needs your TRON address first.
            </span>
            <ArrowRight className="size-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
          </Link>
        )}
        {!!summary?.refunds && tab !== "refunds" && (
          <button
            type="button"
            onClick={() => setTab("refunds")}
            className="focus-ring group mb-5 flex w-full items-center gap-3 rounded-xl border border-rose/20 bg-rose-soft px-4 py-3 text-start text-[13px] text-rose-text"
          >
            <Undo2 className="size-4 shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="font-medium">{usdtExact(summary.refundsDue)} to send back</span> on {summary.refunds} {summary.refunds === 1 ? "order" : "orders"}. Mark each one refunded once it’s sent; the bot tells the advertiser.
            </span>
            <ArrowRight className="size-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
          </button>
        )}
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <div className="max-w-full overflow-x-auto">
            <Segmented<OrderTab>
              label="Show"
              value={tab}
              onChange={setTab}
              options={[
                { value: "review", label: `To review${summary?.review ? ` · ${summary.review}` : ""}` },
                { value: "payment", label: `Awaiting payment${summary?.payment ? ` · ${summary.payment}` : ""}` },
                { value: "booked", label: "Booked" },
                ...(summary?.refunds || tab === "refunds" ? [{ value: "refunds" as const, label: `Refunds due${summary?.refunds ? ` · ${summary.refunds}` : ""}` }] : []),
                { value: "closed", label: "Closed" },
                { value: "all", label: "All" },
              ]}
            />
          </div>
        </div>
        <div className={cn("relative border border-border transition-opacity", isPlaceholderData && "opacity-60")}>
          <Corners />
          {isLoading || !data ? (
            <div className="grid gap-px">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-16 rounded-none" />
              ))}
            </div>
          ) : data.orders.length === 0 ? (
            <EmptyState className="py-14" icon={<Inbox />} title={emptyText[tab].title} description={emptyText[tab].text} />
          ) : (
            <Table>
              <THead>
                <TH>Order</TH>
                <TH className="hidden md:table-cell">Advertiser</TH>
                <TH className="hidden lg:table-cell">Times</TH>
                <TH align="right">Total</TH>
                <TH className="hidden sm:table-cell">Status</TH>
              </THead>
              <tbody>
                {data.orders.map((o) => (
                  <TRow key={o.id} href={`/ad-shop/orders/${o.id}`}>
                    <TD>
                      <span className="flex items-center gap-3">
                        <OrderThumb order={o} />
                        <span className="min-w-0">
                          <span className="flex items-center gap-2">
                            <span className="hidden font-mono text-[12px] text-subtle sm:inline">#{o.number}</span>
                            <span className="max-w-[12ch] truncate font-medium sm:max-w-[30ch]">{o.cardName}</span>
                          </span>
                          <span className="block max-w-[15ch] truncate text-[12px] text-muted-foreground sm:max-w-none">
                            <span className="font-mono sm:hidden">#{o.number} · </span>
                            {kindLabel(o.kind)}
                            {o.channelTitle && <> · {o.channelTitle}</>}
                            <span className="text-subtle"> · @{o.botUsername}</span>
                          </span>
                        </span>
                      </span>
                    </TD>
                    <TD className="hidden md:table-cell">
                      <span className="flex items-center gap-2.5">
                        <Avatar name={o.name} size={28} />
                        <span className="min-w-0">
                          <span className="block max-w-[20ch] truncate text-[13.5px]">{o.name}</span>
                          {o.username && <span className="block font-mono text-[11.5px] text-muted-foreground">@{o.username}</span>}
                        </span>
                      </span>
                    </TD>
                    <TD className="hidden whitespace-nowrap text-[13px] lg:table-cell">
                      {o.firstSlotAt ? dateTime(o.firstSlotAt, timeZone) : "—"}
                      {o.slotCount > 1 && <span className="ms-1.5 text-muted-foreground">+{o.slotCount - 1}</span>}
                    </TD>
                    <TD align="right" className="whitespace-nowrap">
                      <span className="font-display tabular text-[18px]">{usdt(o.total)}</span>
                      {o.status === "payment" && o.paid > 0 && (
                        <span className="block text-[11.5px] text-muted-foreground">{usdtExact(o.paid)} paid</span>
                      )}
                    </TD>
                    <TD className="hidden sm:table-cell">
                      <span className="grid justify-items-start gap-1">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <Badge tone={orderStatusTones[o.status]} dot>
                            {statusLabel(o)}
                          </Badge>
                          {owesRefund(o) && <Badge tone="rose">Refund {usdtExact(o.refundDue ?? 0)}</Badge>}
                        </span>
                        {o.status === "review" ? (
                          <TimeLeft reviewBy={o.reviewBy} now={now} />
                        ) : o.status === "payment" ? (
                          <TimeLeft reviewBy={o.payBy} now={now} />
                        ) : (
                          <span className="text-[11.5px] text-muted-foreground">{o.decidedAt ? fromNow(o.decidedAt, now) : o.submittedAt ? fromNow(o.submittedAt, now) : ""}</span>
                        )}
                      </span>
                    </TD>
                  </TRow>
                ))}
              </tbody>
            </Table>
          )}
        </div>
      </PageSection>
    </>
  );
}
