"use client";

import { ArrowRight, CalendarDays, Clock3, ImageIcon, Inbox, Tags, Undo2, Wallet } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { useLang } from "@/components/i18n/lang-provider";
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
import { inCoin, kindLabel, useShopCoin } from "@/lib/ad-shop";
import { useBotScope } from "@/lib/bot-scope";
import { count } from "@/lib/format";
import { digits, ltr, type Copy } from "@/lib/i18n";
import { joinsBought, orderStatusTones, owesRefund, statusLabel, useOrders, type OrderRow, type OrderTab } from "@/lib/orders";
import { exactIn, moneyStat, moneyText, usePaymentSettings } from "@/lib/payments";
import { useMe } from "@/lib/session";
import { listExportUrl } from "@/lib/statistics";
import { dateTime, fromNow } from "@/lib/time";
import { cn } from "@/lib/utils";
import { KindTile } from "./parts";

/** Hairlines between four stat cells laid out 2×2 on narrow screens and 4 across on wide ones. */
const statCell = ["border-e border-b xl:border-b-0", "border-b xl:border-e xl:border-b-0", "border-e", ""];

const COPY: Copy<{
  timesUp: string;
  left: (span: string) => string;
  empty: Record<OrderTab, { title: string; text: string }>;
  stats: {
    review: string;
    expiring: (n: number) => string;
    waiting: string;
    worth: string;
    ifAll: string;
    payment: string;
    toCome: (amount: string) => string;
    approvedUnpaid: string;
    booked: string;
    bookedHint: string;
  };
  waitingForYou: (n: number) => string;
  allReviewed: string;
  title: string;
  description: string;
  export: string;
  exportTitle: string;
  calendar: string;
  rateCards: string;
  setUpFirst: string;
  setUpWhy: string;
  toSendBack: (amount: string) => string;
  onOrders: (n: number) => string;
  show: string;
  tabs: Record<OrderTab, string>;
  head: { order: string; advertiser: string; times: string; total: string; status: string };
  paid: (amount: string) => string;
  refund: (amount: string) => string;
}> = {
  en: {
    timesUp: "time’s up",
    left: (span) => `${span.replace("in ", "")} left`,
    empty: {
      review: { title: "Nothing to review", text: "When someone orders through /ads in your bot, it lands here, with its times held until you decide." },
      payment: { title: "Nothing awaiting payment", text: "Approved orders wait here while the advertiser pays in USDT or TRX; each transaction hash they send is checked on TRON." },
      booked: { title: "Nothing booked", text: "Orders paid in full wait here for their times, then run on their own: posts go up, sponsorships join the gate, broadcasts go out." },
      refunds: { title: "No refunds to send", text: "Money owed back shows here: part payments of orders that closed, overpayments, and times that couldn’t run." },
      closed: { title: "Nothing closed yet", text: "Orders that ran, and rejected, withdrawn and expired ones, end up here." },
      all: { title: "No orders yet", text: "Put a rate card on sale and give it times in the calendar; advertisers order with /ads in your bot." },
    },
    stats: {
      review: "To review",
      expiring: (n) => `${n} run out within 3 hours`,
      waiting: "Waiting for your decision",
      worth: "Worth in review",
      ifAll: "If you approve them all",
      payment: "Awaiting payment",
      toCome: (amount) => `${amount} still to come in`,
      approvedUnpaid: "Approved, not paid yet",
      booked: "Booked",
      bookedHint: "Paid in full, waiting for their times",
    },
    waitingForYou: (n) => `${n} waiting for you`,
    allReviewed: "All reviewed",
    title: "Orders",
    description: "Ad orders from your bots’ shops. Each holds its times until you decide: approve it, move it to other times, or reject it with a reason the bot passes on.",
    export: "Export CSV",
    exportTitle: "Every order as CSV",
    calendar: "Calendar",
    rateCards: "Rate cards",
    setUpFirst: "Set up payments before approving.",
    setUpWhy: "Approving an order sends its payment details, so the shop needs your TRON address first.",
    toSendBack: (amount) => `${amount} to send back`,
    onOrders: (n) => ` on ${n} ${n === 1 ? "order" : "orders"}. Mark each one refunded once it’s sent; the bot tells the advertiser.`,
    show: "Show",
    tabs: { review: "To review", payment: "Awaiting payment", booked: "Booked", refunds: "Refunds due", closed: "Closed", all: "All" },
    head: { order: "Order", advertiser: "Advertiser", times: "Times", total: "Total", status: "Status" },
    paid: (amount) => `${amount} paid`,
    refund: (amount) => `Refund ${amount}`,
  },
  fa: {
    timesUp: "وقت تمام شد",
    left: (span) => `${span.replace(" دیگر", "")} مانده`,
    empty: {
      review: {
        title: "چیزی برای بررسی نیست",
        text: `وقتی کسی با ${ltr("/ads")} در ربات شما سفارش بدهد، اینجا می‌آید و زمان‌هایش تا تصمیم شما نگه داشته می‌شوند.`,
      },
      payment: {
        title: "چیزی در انتظار پرداخت نیست",
        text: "سفارش‌های تأییدشده تا وقتی تبلیغ‌دهنده به USDT یا TRX پرداخت کند اینجا می‌مانند؛ هر هش تراکنشی که بفرستد روی TRON بررسی می‌شود.",
      },
      booked: {
        title: "چیزی رزرو نشده",
        text: "سفارش‌هایی که کامل پرداخت شده‌اند اینجا منتظر زمانشان می‌مانند و بعد خودشان اجرا می‌شوند: پست‌ها منتشر می‌شوند، اسپانسری‌ها به قفل عضویت می‌پیوندند و ارسال‌های همگانی فرستاده می‌شوند.",
      },
      refunds: {
        title: "بازپرداختی برای فرستادن نیست",
        text: "پولی که باید برگردد اینجا دیده می‌شود: پرداخت‌های ناقص سفارش‌هایی که بسته شدند، اضافه‌پرداخت‌ها، و زمان‌هایی که اجرا نشدند.",
      },
      closed: { title: "هنوز چیزی بسته نشده", text: "سفارش‌هایی که اجرا شدند، و ردشده‌ها، پس‌گرفته‌شده‌ها و منقضی‌شده‌ها اینجا می‌آیند." },
      all: {
        title: "هنوز سفارشی نیست",
        text: `یک تعرفه را به فروش بگذارید و در تقویم برایش زمان بگذارید؛ تبلیغ‌دهنده‌ها با ${ltr("/ads")} در ربات شما سفارش می‌دهند.`,
      },
    },
    stats: {
      review: "برای بررسی",
      expiring: (n) => `${count(n, "fa")} تا 3 ساعت دیگر منقضی می‌شوند`,
      waiting: "منتظر تصمیم شما",
      worth: "ارزش سفارش‌های در بررسی",
      ifAll: "اگر همه را تأیید کنید",
      payment: "در انتظار پرداخت",
      toCome: (amount) => `${amount} هنوز باید برسد`,
      approvedUnpaid: "تأییدشده، هنوز پرداخت‌نشده",
      booked: "رزروشده",
      bookedHint: "کامل پرداخت‌شده، منتظر زمانشان",
    },
    waitingForYou: (n) => `${count(n, "fa")} سفارش منتظر شماست`,
    allReviewed: "همه بررسی شده‌اند",
    title: "سفارش‌ها",
    description:
      "سفارش‌های تبلیغ از فروشگاه ربات‌هایتان. هر سفارش زمان‌هایش را تا تصمیم شما نگه می‌دارد: تأییدش کنید، به زمان‌های دیگری ببریدش، یا با دلیلی که ربات به تبلیغ‌دهنده می‌رساند ردش کنید.",
    export: "خروجی CSV",
    exportTitle: "همهٔ سفارش‌ها به صورت CSV",
    calendar: "تقویم",
    rateCards: "تعرفه‌ها",
    setUpFirst: "پیش از تأیید، پرداخت را راه‌اندازی کنید.",
    setUpWhy: "تأیید یک سفارش جزئیات پرداختش را می‌فرستد، پس فروشگاه اول به آدرس TRON شما نیاز دارد.",
    toSendBack: (amount) => `${amount} باید برگردانده شود`,
    onOrders: (n) => ` در ${count(n, "fa")} سفارش. هر کدام را پس از فرستادن «بازپرداخت‌شده» علامت بزنید؛ ربات به تبلیغ‌دهنده خبر می‌دهد.`,
    show: "نمایش",
    tabs: { review: "برای بررسی", payment: "در انتظار پرداخت", booked: "رزروشده", refunds: "بازپرداخت‌های مانده", closed: "بسته‌شده", all: "همه" },
    head: { order: "سفارش", advertiser: "تبلیغ‌دهنده", times: "زمان‌ها", total: "مبلغ کل", status: "وضعیت" },
    paid: (amount) => `${amount} پرداخت‌شده`,
    refund: (amount) => `بازپرداخت ${amount}`,
  },
};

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
  const lang = useLang();
  const t = COPY[lang];
  if (!reviewBy) return null;
  const ms = new Date(reviewBy).getTime() - now;
  const urgent = ms < 3 * 3_600_000;
  const left = ms <= 0 ? t.timesUp : t.left(fromNow(reviewBy, now, lang));
  return (
    <span className={cn("inline-flex items-center gap-1 text-[11.5px]", urgent ? "font-medium text-rose-text" : "text-muted-foreground")}>
      <Clock3 className="size-3" /> {left}
    </span>
  );
}

export function OrdersView() {
  const lang = useLang();
  const t = COPY[lang];
  const { data: me } = useMe();
  const { botId } = useBotScope();
  const [tab, setTab] = React.useState<OrderTab>("review");
  const { data, isLoading, isPlaceholderData } = useOrders(tab, botId);
  const { data: payments } = usePaymentSettings();
  const now = useNow();
  const timeZone = me?.workspace.timeZone ?? "UTC";
  const summary = data?.summary;
  const shopCoin = useShopCoin();
  const worth = moneyStat(summary?.inReview, shopCoin, lang);
  const n = (value: number) => digits(lang, value);

  const stats = [
    {
      label: t.stats.review,
      value: count(summary?.review ?? 0, lang),
      hint: summary?.expiringSoon ? t.stats.expiring(summary.expiringSoon) : t.stats.waiting,
      tone: (summary?.expiringSoon ? "rose" : "amber") as "rose" | "amber",
    },
    {
      label: t.stats.worth,
      value: worth.value,
      unit: worth.unit,
      also: worth.also,
      hint: t.stats.ifAll,
      tone: "violet" as const,
    },
    {
      label: t.stats.payment,
      value: count(summary?.payment ?? 0, lang),
      hint: summary?.payment ? t.stats.toCome(moneyText(summary.awaiting, shopCoin, lang, true)) : t.stats.approvedUnpaid,
      tone: "blue" as const,
    },
    {
      label: t.stats.booked,
      value: count(summary?.booked ?? 0, lang),
      hint: t.stats.bookedHint,
      tone: "green" as const,
    },
  ];
  const withCount = (label: string, value: number | undefined) => (value ? `${label} · ${n(value)}` : label);

  return (
    <>
      <PageHeader
        eyebrow={summary ? <Badge tone={summary.review ? "amber" : "outline"} dot={!!summary.review}>{summary.review ? t.waitingForYou(summary.review) : t.allReviewed}</Badge> : undefined}
        title={t.title}
        description={t.description}
        actions={
          <>
            <ExportButton href={listExportUrl("orders", botId)} label={t.export} variant="secondary" title={t.exportTitle} />
            <Button asChild variant="secondary">
              <Link href="/ad-shop/calendar">
                <CalendarDays /> {t.calendar}
              </Link>
            </Button>
            <Button asChild variant="secondary">
              <Link href="/ad-shop/rate-cards">
                <Tags /> {t.rateCards}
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
                also={"also" in stat ? stat.also : undefined}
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
              <span className="font-medium">{t.setUpFirst}</span> {t.setUpWhy}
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
              <span className="font-medium">{t.toSendBack(moneyText(summary.refundsDue, shopCoin, lang, true))}</span>
              {t.onOrders(summary.refunds)}
            </span>
            <ArrowRight className="size-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
          </button>
        )}
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <div className="max-w-full overflow-x-auto">
            <Segmented<OrderTab>
              label={t.show}
              value={tab}
              onChange={setTab}
              options={[
                { value: "review", label: withCount(t.tabs.review, summary?.review) },
                { value: "payment", label: withCount(t.tabs.payment, summary?.payment) },
                { value: "booked", label: t.tabs.booked },
                ...(summary?.refunds || tab === "refunds" ? [{ value: "refunds" as const, label: withCount(t.tabs.refunds, summary?.refunds) }] : []),
                { value: "closed", label: t.tabs.closed },
                { value: "all", label: t.tabs.all },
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
            <EmptyState className="py-14" icon={<Inbox />} title={t.empty[tab].title} description={t.empty[tab].text} />
          ) : (
            <Table>
              <THead>
                <TH>{t.head.order}</TH>
                <TH className="hidden md:table-cell">{t.head.advertiser}</TH>
                <TH className="hidden lg:table-cell">{t.head.times}</TH>
                <TH align="right">{t.head.total}</TH>
                <TH className="hidden sm:table-cell">{t.head.status}</TH>
              </THead>
              <tbody>
                {data.orders.map((o) => (
                  <TRow key={o.id} href={`/ad-shop/orders/${o.id}`}>
                    <TD>
                      <span className="flex items-center gap-3">
                        <OrderThumb order={o} />
                        <span className="min-w-0">
                          <span className="flex items-center gap-2">
                            <span className="hidden font-mono text-[12px] text-subtle sm:inline">#{n(o.number)}</span>
                            <span className="max-w-[12ch] truncate font-medium sm:max-w-[30ch]">
                              <bdi>{o.cardName}</bdi>
                            </span>
                          </span>
                          <span className="block max-w-[15ch] truncate text-[12px] text-muted-foreground sm:max-w-none">
                            <span className="font-mono sm:hidden">#{n(o.number)} · </span>
                            {kindLabel(o.kind, lang)}
                            {joinsBought(o, lang) && <> · {joinsBought(o, lang)}</>}
                            {o.channelTitle && (
                              <>
                                {" · "}
                                <bdi>{o.channelTitle}</bdi>
                              </>
                            )}
                            <span className="text-subtle"> · {lang === "fa" ? ltr(`@${o.botUsername}`) : `@${o.botUsername}`}</span>
                          </span>
                        </span>
                      </span>
                    </TD>
                    <TD className="hidden md:table-cell">
                      <span className="flex items-center gap-2.5">
                        <Avatar name={o.name} size={28} />
                        <span className="min-w-0">
                          <span className="block max-w-[20ch] truncate text-[13.5px]">
                            <bdi>{o.name}</bdi>
                          </span>
                          {o.username && (
                            <span className="block font-mono text-[11.5px] text-muted-foreground">
                              <span dir="ltr">@{o.username}</span>
                            </span>
                          )}
                        </span>
                      </span>
                    </TD>
                    <TD className="hidden whitespace-nowrap text-[13px] lg:table-cell">
                      {o.firstSlotAt ? dateTime(o.firstSlotAt, timeZone, lang) : "—"}
                      {o.slotCount > 1 && <span className="ms-1.5 inline-block text-muted-foreground">+{n(o.slotCount - 1)}</span>}
                    </TD>
                    <TD align="right" className="whitespace-nowrap">
                      <span className="font-display tabular text-[18px]">{inCoin(o.total, o.coin, lang)}</span>
                      {o.status === "payment" && o.paid > 0 && <span className="block text-[11.5px] text-muted-foreground">{t.paid(exactIn(o.paid, o.coin, lang))}</span>}
                    </TD>
                    <TD className="hidden sm:table-cell">
                      <span className="grid justify-items-start gap-1">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <Badge tone={orderStatusTones[o.status]} dot>
                            {statusLabel(o, lang)}
                          </Badge>
                          {owesRefund(o) && <Badge tone="rose">{t.refund(exactIn(o.refundDue ?? 0, o.coin, lang))}</Badge>}
                        </span>
                        {o.status === "review" ? (
                          <TimeLeft reviewBy={o.reviewBy} now={now} />
                        ) : o.status === "payment" ? (
                          <TimeLeft reviewBy={o.payBy} now={now} />
                        ) : (
                          <span className="text-[11.5px] text-muted-foreground">
                            {o.decidedAt ? fromNow(o.decidedAt, now, lang) : o.submittedAt ? fromNow(o.submittedAt, now, lang) : ""}
                          </span>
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
