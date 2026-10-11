"use client";

import { ArrowUpRight, Copy, Inbox, ReceiptText, Settings2, ShieldCheck, Wallet } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { useLang } from "@/components/i18n/lang-provider";
import { ActivityChart } from "@/components/overview/activity-chart";
import { PageHeader, PageSection } from "@/components/shell/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, Stat } from "@/components/ui/data";
import { Corners } from "@/components/ui/marks";
import { Qr } from "@/components/ui/qr";
import { Reveal } from "@/components/ui/reveal";
import { ExportButton } from "@/components/ui/export-button";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TD, TH, THead, TRow } from "@/components/ui/table";
import { usdt } from "@/lib/ad-shop";
import { dayOf, formatDay } from "@/lib/calendar";
import { copyText } from "@/lib/clipboard";
import { count, plural } from "@/lib/format";
import { CALENDAR, digits, type Copy as Words } from "@/lib/i18n";
import {
  networkLabel,
  paymentStateLabel,
  paymentStateTones,
  problemLabel,
  shortHash,
  paidIn,
  usdtExact,
  usePayments,
  usePaymentSettings,
  useRevenue,
  type PaymentTab,
} from "@/lib/payments";
import { useMe } from "@/lib/session";
import { listExportUrl } from "@/lib/statistics";
import { dateTime, fromNow } from "@/lib/time";
import { cn } from "@/lib/utils";
import { PaymentSettingsDialog } from "./payment-settings-dialog";

/** Hairlines between four stat cells laid out 2×2 on narrow screens and 4 across on wide ones. */
const statCell = ["border-e border-b xl:border-b-0", "border-b xl:border-e xl:border-b-0", "border-e", ""];

const COPY: Words<{
  empty: Record<PaymentTab, string>;
  stats: {
    received: string;
    counted: (n: number) => string;
    allTime: string;
    /** The server's month is the Gregorian one: in the Persian calendar, Persian names the day it began on ("از 9 مهر"). */
    thisMonth: (since: string) => string;
    last30: (amount: string) => string;
    sinceFirst: string;
    awaiting: string;
    owedOn: (n: number) => string;
    nothingUnpaid: string;
    refunds: string;
    toSendBack: (n: number) => string;
    sentBack: (amount: string) => string;
    nothingOwed: string;
  };
  taking: (network: string) => string;
  notSetUp: string;
  title: string;
  description: string;
  export: string;
  exportTitle: string;
  orders: string;
  settings: string;
  setUp: string;
  dayByDay: string;
  last30Days: string;
  noPayments: string;
  noPaymentsText: string;
  whereTheyPay: string;
  change: string;
  qrLabel: string;
  copyAddress: string;
  address: string;
  onTronscan: string;
  network: string;
  token: string;
  timeToPay: string;
  windows: (minutes: number, hours: number) => string;
  key: string;
  noKey: string;
  nileNote: string;
  setUpToApprove: string;
  setUpText: string;
  steps: string[];
  show: string;
  tabs: Record<PaymentTab, string>;
  checks: string;
  noneHere: string;
  head: { transaction: string; order: string; from: string; amount: string; status: string };
  countedByHand: string;
}> = {
  en: {
    empty: {
      all: "When an advertiser sends the bot their transaction hash, it’s checked on TRON and listed here.",
      credited: "Payments counted towards orders show here, each with its transaction on Tronscan.",
      rejected: "Payments that couldn’t count (the wrong address, not USDT, sent before approval) show here with the reason.",
      checking: "Nothing is being looked up on TRON right now.",
    },
    stats: {
      received: "Received",
      counted: (n) => `${plural(n, "payment", undefined, "en")} counted`,
      allTime: "All time",
      thisMonth: () => "This month",
      last30: (amount) => `${amount} USDT in the last 30 days`,
      sinceFirst: "Since the 1st",
      awaiting: "Awaiting payment",
      owedOn: (n) => `Still owed on ${plural(n, "approved order", undefined, "en")}`,
      nothingUnpaid: "Nothing approved is unpaid",
      refunds: "Refunds due",
      toSendBack: (n) => `To send back on ${plural(n, "order", undefined, "en")}`,
      sentBack: (amount) => `${amount} USDT sent back so far`,
      nothingOwed: "Nothing owed back",
    },
    taking: (network) => `Taking USDT on the ${network}`,
    notSetUp: "Not set up yet",
    title: "Payments",
    description:
      "Approved orders are paid in USDT on TRON, straight to your own address. The bot checks every transaction hash on the chain, adds up part payments, and books the order once it’s paid in full.",
    export: "Export CSV",
    exportTitle: "Every payment as CSV",
    orders: "Orders",
    settings: "Settings",
    setUp: "Set up payments",
    dayByDay: "Received, day by day",
    last30Days: "last 30 days",
    noPayments: "No payments yet",
    noPaymentsText: "Each day’s USDT shows here once advertisers pay.",
    whereTheyPay: "Where they pay",
    change: "Change",
    qrLabel: "QR code of your TRON address",
    copyAddress: "Copy the address",
    address: "Address",
    onTronscan: "On Tronscan",
    network: "Network",
    token: "Token",
    timeToPay: "Time to pay",
    windows: (minutes, hours) => `${minutes} min, then ${hours} h for the rest`,
    key: "TronGrid key",
    noKey: "None: checks are slow",
    nileNote: "On the Nile testnet, test USDT pays. Switch to mainnet before real advertisers order.",
    setUpToApprove: "Set up payments to approve orders",
    setUpText: "Add the TRON address that receives USDT and a TronGrid key. Until then orders wait in review: approving one sends its payment details.",
    steps: ["Your TRON wallet’s address", "A free TronGrid API key", "How long they have to pay"],
    show: "Show",
    tabs: { all: "All", credited: "Counted", rejected: "Turned down", checking: "Checking" },
    checks: "Confirmed on TRON, the right token, your address, after approval, used once",
    noneHere: "No payments here",
    head: { transaction: "Transaction", order: "Order", from: "From", amount: "Amount", status: "Status" },
    countedByHand: "Counted by hand",
  },
  fa: {
    empty: {
      all: "وقتی تبلیغ‌دهنده هش تراکنشش را برای ربات بفرستد، روی TRON بررسی و اینجا فهرست می‌شود.",
      credited: "پرداخت‌هایی که برای سفارش‌ها حساب شده‌اند اینجا هستند، هر کدام با تراکنشش در Tronscan.",
      rejected: "پرداخت‌هایی که حساب نشدند (آدرس اشتباه، غیر از USDT، پیش از تأیید) اینجا با دلیلشان هستند.",
      checking: "الان چیزی روی TRON در حال استعلام نیست.",
    },
    stats: {
      received: "دریافت‌شده",
      counted: (n) => `${count(n, "fa")} پرداخت حساب شد`,
      allTime: "از ابتدا",
      thisMonth: (since) => (CALENDAR.fa === "persian" ? `از ${since}` : "این ماه"),
      last30: (amount) => `${amount} USDT در 30 روز گذشته`,
      sinceFirst: "از ابتدای ماه میلادی",
      awaiting: "در انتظار پرداخت",
      owedOn: (n) => `هنوز روی ${count(n, "fa")} سفارش تأییدشده مانده`,
      nothingUnpaid: "سفارش تأییدشدهٔ پرداخت‌نشده‌ای نیست",
      refunds: "بازپرداخت‌های مانده",
      toSendBack: (n) => `برای برگرداندن در ${count(n, "fa")} سفارش`,
      sentBack: (amount) => `تا اینجا ${amount} USDT برگردانده شده`,
      nothingOwed: "چیزی برای برگرداندن نیست",
    },
    taking: (network) => `دریافت USDT روی ${network}`,
    notSetUp: "هنوز راه‌اندازی نشده",
    title: "پرداخت‌ها",
    description:
      "سفارش‌های تأییدشده به USDT روی TRON، مستقیم به آدرس خود شما پرداخت می‌شوند. ربات هش هر تراکنش را روی زنجیره بررسی می‌کند، پرداخت‌های ناقص را جمع می‌زند و وقتی کامل پرداخت شد، سفارش را رزرو می‌کند.",
    export: "خروجی CSV",
    exportTitle: "همهٔ پرداخت‌ها به صورت CSV",
    orders: "سفارش‌ها",
    settings: "تنظیمات",
    setUp: "راه‌اندازی پرداخت",
    dayByDay: "دریافتی، روز به روز",
    last30Days: "30 روز گذشته",
    noPayments: "هنوز پرداختی نیست",
    noPaymentsText: "USDT هر روز، وقتی تبلیغ‌دهنده‌ها پرداخت کنند، اینجا دیده می‌شود.",
    whereTheyPay: "محل پرداخت",
    change: "تغییر",
    qrLabel: "کد QR آدرس TRON شما",
    copyAddress: "کپی آدرس",
    address: "آدرس",
    onTronscan: "در Tronscan",
    network: "شبکه",
    token: "توکن",
    timeToPay: "مهلت پرداخت",
    windows: (minutes, hours) => `${digits("fa", minutes)} دقیقه، سپس ${digits("fa", hours)} ساعت برای بقیه`,
    key: "کلید TronGrid",
    noKey: "ندارد: بررسی‌ها کند است",
    nileNote: "روی شبکهٔ آزمایشی Nile، USDT آزمایشی پرداخت می‌شود. پیش از سفارش تبلیغ‌دهنده‌های واقعی به شبکهٔ اصلی بروید.",
    setUpToApprove: "برای تأیید سفارش‌ها، پرداخت را راه‌اندازی کنید",
    setUpText: "آدرس TRON که USDT را دریافت می‌کند و یک کلید TronGrid اضافه کنید. تا آن موقع سفارش‌ها در بررسی می‌مانند: تأیید هر سفارش جزئیات پرداختش را می‌فرستد.",
    steps: ["آدرس کیف پول TRON شما", "یک کلید رایگان API از TronGrid", "مدتی که برای پرداخت دارند"],
    show: "نمایش",
    tabs: { all: "همه", credited: "حساب‌شده", rejected: "پذیرفته‌نشده", checking: "در حال استعلام" },
    checks: "تأییدشده روی TRON، توکن درست، آدرس شما، پس از تأیید، فقط یک بار",
    noneHere: "پرداختی اینجا نیست",
    head: { transaction: "تراکنش", order: "سفارش", from: "از", amount: "مبلغ", status: "وضعیت" },
    countedByHand: "دستی حساب شد",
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

export function PaymentsView() {
  const lang = useLang();
  const t = COPY[lang];
  const { data: me } = useMe();
  const { data: settings, isLoading: loadingSettings } = usePaymentSettings();
  const { data: revenue } = useRevenue();
  const [tab, setTab] = React.useState<PaymentTab>("all");
  const { data: payments, isLoading, isPlaceholderData } = usePayments(tab);
  const [editing, setEditing] = React.useState(false);
  const now = useNow();
  const timeZone = me?.workspace.timeZone ?? "UTC";
  const canManage = !!me?.user.can.everything;
  const amount = (n: number | undefined) => (n === undefined ? "–" : usdt(n, lang).replace(" USDT", ""));
  // The first of this (Gregorian) month in the workspace's time, as the server counts "this month".
  const today = dayOf(new Date(now), timeZone);
  const monthStart = formatDay({ year: today.year, month: today.month, day: 1 }, { day: "numeric", month: "long" }, lang);

  const stats = [
    { label: t.stats.received, value: amount(revenue?.received), hint: revenue ? t.stats.counted(revenue.payments) : t.stats.allTime, tone: "green" as const },
    { label: t.stats.thisMonth(monthStart), value: amount(revenue?.thisMonth), hint: revenue ? t.stats.last30(amount(revenue.last30)) : t.stats.sinceFirst, tone: "blue" as const },
    {
      label: t.stats.awaiting,
      value: amount(revenue?.awaiting),
      hint: revenue?.awaitingOrders ? t.stats.owedOn(revenue.awaitingOrders) : t.stats.nothingUnpaid,
      tone: "violet" as const,
    },
    {
      label: t.stats.refunds,
      value: amount(revenue?.refundsDue),
      hint: revenue?.refundOrders ? t.stats.toSendBack(revenue.refundOrders) : revenue?.refunded ? t.stats.sentBack(amount(revenue.refunded)) : t.stats.nothingOwed,
      tone: (revenue?.refundsDue ? "rose" : "neutral") as "rose" | "neutral",
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow={
          settings ? (
            <Badge tone={settings.ready ? (settings.network === "nile" ? "amber" : "green") : "outline"} dot={settings.ready}>
              {settings.ready ? t.taking(networkLabel(settings.network, lang)) : t.notSetUp}
            </Badge>
          ) : undefined
        }
        title={t.title}
        description={t.description}
        actions={
          <>
            <ExportButton href={listExportUrl("payments")} label={t.export} variant="secondary" title={t.exportTitle} />
            <Button asChild variant="secondary">
              <Link href="/ad-shop/orders">
                <Inbox /> {t.orders}
              </Link>
            </Button>
            {canManage && settings && (
              <Button variant={settings.ready ? "secondary" : "primary"} onClick={() => setEditing(true)}>
                <Settings2 /> {settings.ready ? t.settings : t.setUp}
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
                label={
                  <>
                    {stat.label}
                    <span className="sm:hidden"> · USDT</span>
                  </>
                }
                tone={stat.tone}
                hint={stat.hint}
                value={
                  <>
                    {stat.value}
                    <span className="ms-1.5 hidden font-sans text-sm font-normal tracking-normal text-muted-foreground sm:inline-block">USDT</span>
                  </>
                }
              />
            </Reveal>
          ))}
        </div>
      </PageSection>

      <PageSection className="pb-0">
        <div className="relative">
          <Corners />
          <div className="grid grid-cols-1 gap-px border border-border bg-border lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <Cell title={t.dayByDay} aside={<span className="font-mono text-[11px] text-subtle">{t.last30Days}</span>}>
              {revenue ? (
                <ActivityChart
                  series={revenue.days.map((d) => ({ day: d.day, count: d.amount }))}
                  unit={["USDT", "USDT"]}
                  emptyTitle={t.noPayments}
                  emptyText={t.noPaymentsText}
                />
              ) : (
                <Skeleton className="h-[220px]" />
              )}
            </Cell>

            <Cell
              title={t.whereTheyPay}
              aside={
                settings?.ready && canManage ? (
                  <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
                    <Settings2 /> {t.change}
                  </Button>
                ) : undefined
              }
            >
              {loadingSettings || !settings ? (
                <Skeleton className="h-[220px]" />
              ) : settings.ready && settings.address ? (
                <div className="grid gap-4">
                  <div className="flex items-start gap-4">
                    <Qr value={settings.address} size={112} className="shrink-0 border border-border p-1" label={t.qrLabel} />
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => copyText(settings.address!, t.address)}
                        className="focus-ring group block w-full rounded-md text-start font-mono text-[13px] leading-relaxed [overflow-wrap:anywhere] hover:text-blue-text"
                        title={t.copyAddress}
                      >
                        <span dir="ltr">{settings.address}</span>
                        <Copy className="ms-1.5 inline size-3.5 text-subtle group-hover:text-blue-text" />
                      </button>
                      {settings.addressUrl && (
                        <a href={settings.addressUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-[12.5px] text-blue-text hover:underline">
                          {t.onTronscan} <ArrowUpRight className="size-3" />
                        </a>
                      )}
                    </div>
                  </div>
                  <dl className="grid gap-2 border-t border-border pt-4 text-[13px]">
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">{t.network}</dt>
                      <dd>{networkLabel(settings.network, lang)}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">{t.token}</dt>
                      <dd dir="ltr" className="font-mono text-[12px]" title={settings.usdtContract}>
                        USDT · {shortHash(settings.usdtContract, 5, 4)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">{t.timeToPay}</dt>
                      <dd>{t.windows(settings.windowMinutes, settings.graceHours)}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">{t.key}</dt>
                      <dd dir={settings.hasKey ? "ltr" : undefined} className={cn("font-mono text-[12px]", !settings.hasKey && "font-sans text-amber-text")}>
                        {settings.hasKey ? settings.keyHint : t.noKey}
                      </dd>
                    </div>
                  </dl>
                  {settings.network === "nile" && (
                    <p className="rounded-xl border border-amber/25 bg-amber-soft px-3.5 py-3 text-[12.5px] text-amber-text">{t.nileNote}</p>
                  )}
                </div>
              ) : (
                <div className="grid gap-4">
                  <div className="grid size-12 place-items-center rounded-2xl border border-border bg-card shadow-soft">
                    <Wallet className="size-5" />
                  </div>
                  <div>
                    <div className="font-display text-[22px] leading-tight font-medium">{t.setUpToApprove}</div>
                    <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">{t.setUpText}</p>
                  </div>
                  <ol className="grid gap-2 text-[13px]">
                    {t.steps.map((step, i) => (
                      <li key={step} className="flex items-center gap-2.5">
                        <span className="grid size-5 place-items-center rounded-full bg-muted font-mono text-[11px]">{digits(lang, i + 1)}</span>
                        {step}
                      </li>
                    ))}
                  </ol>
                  {canManage && (
                    <Button className="justify-self-start" onClick={() => setEditing(true)}>
                      <Settings2 /> {t.setUp}
                    </Button>
                  )}
                </div>
              )}
            </Cell>
          </div>
        </div>
      </PageSection>

      <PageSection>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="max-w-full overflow-x-auto">
            <Segmented<PaymentTab>
              label={t.show}
              value={tab}
              onChange={setTab}
              options={[
                { value: "all", label: t.tabs.all },
                { value: "credited", label: t.tabs.credited },
                { value: "rejected", label: t.tabs.rejected },
                { value: "checking", label: t.tabs.checking },
              ]}
            />
          </div>
          <span className="inline-flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
            <ShieldCheck className="size-3.5" /> {t.checks}
          </span>
        </div>
        <div className={cn("relative border border-border transition-opacity", isPlaceholderData && "opacity-60")}>
          <Corners />
          {isLoading || !payments ? (
            <div className="grid gap-px">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-14 rounded-none" />
              ))}
            </div>
          ) : payments.length === 0 ? (
            <EmptyState className="py-14" icon={<ReceiptText />} title={t.noneHere} description={t.empty[tab]} />
          ) : (
            <Table>
              <THead>
                <TH>{t.head.transaction}</TH>
                <TH className="hidden sm:table-cell">{t.head.order}</TH>
                <TH className="hidden lg:table-cell">{t.head.from}</TH>
                <TH align="right">{t.head.amount}</TH>
                <TH className="hidden md:table-cell">{t.head.status}</TH>
              </THead>
              <tbody>
                {payments.map((p) => (
                  <TRow key={p.id} href={p.orderId ? `/ad-shop/orders/${p.orderId}` : undefined}>
                    <TD>
                      <span className="grid gap-0.5">
                        <a
                          href={p.url}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 font-mono text-[12.5px] hover:text-blue-text"
                          title={p.txid}
                        >
                          <span dir="ltr">{shortHash(p.txid, 10, 6)}</span> <ArrowUpRight className="size-3 text-subtle" />
                        </a>
                        <span className="text-[11.5px] text-muted-foreground" title={dateTime(p.submittedAt, timeZone, lang)}>
                          {fromNow(p.decidedAt ?? p.submittedAt, now, lang)}
                          {p.network === "nile" && <span className="text-amber-text"> · Nile</span>}
                        </span>
                      </span>
                    </TD>
                    <TD className="hidden sm:table-cell">
                      {p.orderNumber ? <span className="font-mono text-[12.5px]">#{digits(lang, p.orderNumber)}</span> : <span className="text-subtle">—</span>}
                    </TD>
                    <TD className="hidden font-mono text-[12px] text-muted-foreground lg:table-cell">
                      {p.fromAddress ? <span dir="ltr">{shortHash(p.fromAddress, 6, 6)}</span> : "—"}
                    </TD>
                    <TD align="right" className={cn("font-display tabular text-[17px] whitespace-nowrap", p.state !== "credited" && "text-muted-foreground")}>
                      {p.coinAmount > 0 ? paidIn(p, lang) : "—"}
                      {p.coin === "trx" && p.amount > 0 && (
                        <span className="block font-sans text-[11.5px] text-muted-foreground">≈ {usdtExact(p.amount, lang)}</span>
                      )}
                    </TD>
                    <TD className="hidden md:table-cell">
                      <span className="grid justify-items-start gap-1">
                        <Badge tone={paymentStateTones[p.state]} dot pulse={p.state === "checking"}>
                          {paymentStateLabel(p.state, lang)}
                        </Badge>
                        <span className="max-w-[28ch] truncate text-[11.5px] text-muted-foreground">
                          {p.problem ? problemLabel(p.problem, lang) : p.state === "checking" ? <bdi>{p.note}</bdi> : p.byHand ? t.countedByHand : ""}
                        </span>
                      </span>
                    </TD>
                  </TRow>
                ))}
              </tbody>
            </Table>
          )}
        </div>
      </PageSection>

      {settings && <PaymentSettingsDialog open={editing} onOpenChange={setEditing} settings={settings} />}
    </>
  );
}
