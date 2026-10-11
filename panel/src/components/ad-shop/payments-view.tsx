"use client";

import { ArrowUpRight, ChevronLeft, ChevronRight, Copy, Inbox, ReceiptText, Search, Settings2, ShieldCheck, Wallet, X } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { ChannelAvatar } from "@/components/channels/channel-avatar";
import { useLang } from "@/components/i18n/lang-provider";
import { ActivityChart } from "@/components/overview/activity-chart";
import { PageHeader, PageSection } from "@/components/shell/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, Stat } from "@/components/ui/data";
import { Input } from "@/components/ui/input";
import { Corners } from "@/components/ui/marks";
import { Qr } from "@/components/ui/qr";
import { Reveal } from "@/components/ui/reveal";
import { ExportButton } from "@/components/ui/export-button";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TD, TH, THead, TRow } from "@/components/ui/table";
import { coinName, leadCoin, moneyCoins, useShopCoin, type PayCoin } from "@/lib/ad-shop";
import { useBotScope } from "@/lib/bot-scope";
import { dayOf, formatDay } from "@/lib/calendar";
import { copyText } from "@/lib/clipboard";
import { count, plural } from "@/lib/format";
import { CALENDAR, digits, type Copy as Words } from "@/lib/i18n";
import {
  moneyStat,
  moneyText,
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
  type CoinFilter,
  type PaymentFilters,
  type PaymentRow,
  type PaymentTab,
} from "@/lib/payments";
import { useMe } from "@/lib/session";
import { listExportUrl } from "@/lib/statistics";
import { dateTime, fromNow } from "@/lib/time";
import { cn } from "@/lib/utils";
import { PaymentSettingsDialog } from "./payment-settings-dialog";

/** Hairlines between four stat cells laid out 2×2 on narrow screens and 4 across on wide ones. */
const statCell = ["border-e border-b xl:border-b-0", "border-b xl:border-e xl:border-b-0", "border-e", ""];

const periods = [0, 7, 30, 90] as const;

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
  taking: (network: string, coins: string) => string;
  bothCoins: string;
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
  chartCoin: string;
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
  nileNote: (trx: boolean) => string;
  setUpToApprove: string;
  setUpText: string;
  steps: string[];
  show: string;
  tabs: Record<PaymentTab, string>;
  checks: string;
  noneHere: string;
  search: string;
  searchLabel: string;
  coins: Record<CoinFilter, string>;
  periods: Record<(typeof periods)[number], string>;
  clear: string;
  noMatch: string;
  noMatchText: string;
  head: { channel: string; order: string; amount: string; paidOn: string; transaction: string; status: string };
  broadcast: string;
  from: string;
  copyHash: string;
  hash: string;
  page: (from: number, to: number, total: string) => string;
  newer: string;
  older: string;
  countedByHand: string;
}> = {
  en: {
    empty: {
      all: "When an advertiser sends the bot their transaction hash, it’s checked on TRON and listed here.",
      credited: "Payments counted towards orders show here, each with its transaction on Tronscan.",
      rejected: "Payments that couldn’t count (the wrong address, another coin, sent before approval) show here with the reason.",
      checking: "Nothing is being looked up on TRON right now.",
    },
    stats: {
      received: "Received",
      counted: (n) => `${plural(n, "payment", undefined, "en")} counted`,
      allTime: "All time",
      thisMonth: () => "This month",
      last30: (amount) => `${amount} in the last 30 days`,
      sinceFirst: "Since the 1st",
      awaiting: "Awaiting payment",
      owedOn: (n) => `Still owed on ${plural(n, "approved order", undefined, "en")}`,
      nothingUnpaid: "Nothing approved is unpaid",
      refunds: "Refunds due",
      toSendBack: (n) => `To send back on ${plural(n, "order", undefined, "en")}`,
      sentBack: (amount) => `${amount} sent back so far`,
      nothingOwed: "Nothing owed back",
    },
    taking: (network, coins) => `Taking ${coins} on the ${network}`,
    bothCoins: "USDT and TRX",
    notSetUp: "Not set up yet",
    title: "Payments",
    description:
      "Approved orders are paid in USDT or TRX on TRON, straight to your own address. The bot checks every transaction hash on the chain, adds up part payments, and books the order once it’s paid in full.",
    export: "Export CSV",
    exportTitle: "Every payment as CSV",
    orders: "Orders",
    settings: "Settings",
    setUp: "Set up payments",
    dayByDay: "Received, day by day",
    last30Days: "last 30 days",
    chartCoin: "Coin shown",
    noPayments: "No payments yet",
    noPaymentsText: "Each day’s takings show here once advertisers pay.",
    whereTheyPay: "Where they pay",
    change: "Change",
    qrLabel: "QR code of your TRON address",
    copyAddress: "Copy the address",
    address: "Address",
    onTronscan: "On Tronscan",
    network: "Network",
    token: "Coins",
    timeToPay: "Time to pay",
    windows: (minutes, hours) => `${minutes} min, then ${hours} h for the rest`,
    key: "TronGrid key",
    noKey: "None: checks are slow",
    nileNote: (trx) => `On the Nile testnet, test ${trx ? "USDT and TRX pay" : "USDT pays"}. Switch to mainnet before real advertisers order.`,
    setUpToApprove: "Set up payments to approve orders",
    setUpText: "Add the TRON address that receives the payments and a TronGrid key. Until then orders wait in review: approving one sends its payment details.",
    steps: ["Your TRON wallet’s address", "A free TronGrid API key", "How long they have to pay"],
    show: "Show",
    tabs: { all: "All", credited: "Counted", rejected: "Turned down", checking: "Checking" },
    checks: "Confirmed on TRON, the right coin, your address, after approval, used once",
    noneHere: "No payments here",
    search: "Channel, hash, order or advertiser",
    searchLabel: "Search payments",
    coins: { all: "Every coin", usdt: "USDT only", trx: "TRX only" },
    periods: { 0: "Any time", 7: "Last 7 days", 30: "Last 30 days", 90: "Last 90 days" },
    clear: "Clear",
    noMatch: "No payments match",
    noMatchText: "Try another search, or clear the filters.",
    head: { channel: "Channel", order: "Order", amount: "Amount", paidOn: "Paid on", transaction: "Transaction", status: "Status" },
    broadcast: "Broadcast",
    from: "from",
    copyHash: "Copy the transaction hash",
    hash: "Transaction hash",
    page: (from, to, total) => `${from}–${to} of ${total}`,
    newer: "Newer",
    older: "Older",
    countedByHand: "Counted by hand",
  },
  fa: {
    empty: {
      all: "وقتی تبلیغ‌دهنده هش تراکنشش را برای ربات بفرستد، روی TRON بررسی و اینجا فهرست می‌شود.",
      credited: "پرداخت‌هایی که برای سفارش‌ها حساب شده‌اند اینجا هستند، هر کدام با تراکنشش در Tronscan.",
      rejected: "پرداخت‌هایی که حساب نشدند (آدرس اشتباه، ارز دیگر، پیش از تأیید) اینجا با دلیلشان هستند.",
      checking: "الان چیزی روی TRON در حال استعلام نیست.",
    },
    stats: {
      received: "دریافت‌شده",
      counted: (n) => `${count(n, "fa")} پرداخت حساب شد`,
      allTime: "از ابتدا",
      thisMonth: (since) => (CALENDAR.fa === "persian" ? `از ${since}` : "این ماه"),
      last30: (amount) => `${amount} در 30 روز گذشته`,
      sinceFirst: "از ابتدای ماه میلادی",
      awaiting: "در انتظار پرداخت",
      owedOn: (n) => `هنوز روی ${count(n, "fa")} سفارش تأییدشده مانده`,
      nothingUnpaid: "سفارش تأییدشدهٔ پرداخت‌نشده‌ای نیست",
      refunds: "بازپرداخت‌های مانده",
      toSendBack: (n) => `برای برگرداندن در ${count(n, "fa")} سفارش`,
      sentBack: (amount) => `تا اینجا ${amount} برگردانده شده`,
      nothingOwed: "چیزی برای برگرداندن نیست",
    },
    taking: (network, coins) => `دریافت ${coins} روی ${network}`,
    bothCoins: "USDT و TRX",
    notSetUp: "هنوز راه‌اندازی نشده",
    title: "پرداخت‌ها",
    description:
      "سفارش‌های تأییدشده به USDT یا TRX روی TRON، مستقیم به آدرس خود شما پرداخت می‌شوند. ربات هش هر تراکنش را روی زنجیره بررسی می‌کند، پرداخت‌های ناقص را جمع می‌زند و وقتی کامل پرداخت شد، سفارش را رزرو می‌کند.",
    export: "خروجی CSV",
    exportTitle: "همهٔ پرداخت‌ها به صورت CSV",
    orders: "سفارش‌ها",
    settings: "تنظیمات",
    setUp: "راه‌اندازی پرداخت",
    dayByDay: "دریافتی، روز به روز",
    last30Days: "30 روز گذشته",
    chartCoin: "ارز نمودار",
    noPayments: "هنوز پرداختی نیست",
    noPaymentsText: "دریافتی هر روز، وقتی تبلیغ‌دهنده‌ها پرداخت کنند، اینجا دیده می‌شود.",
    whereTheyPay: "محل پرداخت",
    change: "تغییر",
    qrLabel: "کد QR آدرس TRON شما",
    copyAddress: "کپی آدرس",
    address: "آدرس",
    onTronscan: "در Tronscan",
    network: "شبکه",
    token: "ارزها",
    timeToPay: "مهلت پرداخت",
    windows: (minutes, hours) => `${digits("fa", minutes)} دقیقه، سپس ${digits("fa", hours)} ساعت برای بقیه`,
    key: "کلید TronGrid",
    noKey: "ندارد: بررسی‌ها کند است",
    nileNote: (trx) =>
      `روی شبکهٔ آزمایشی Nile، ${trx ? "USDT و TRX آزمایشی" : "USDT آزمایشی"} پرداخت می‌شود. پیش از سفارش تبلیغ‌دهنده‌های واقعی به شبکهٔ اصلی بروید.`,
    setUpToApprove: "برای تأیید سفارش‌ها، پرداخت را راه‌اندازی کنید",
    setUpText: "آدرس TRON که پرداخت‌ها را دریافت می‌کند و یک کلید TronGrid اضافه کنید. تا آن موقع سفارش‌ها در بررسی می‌مانند: تأیید هر سفارش جزئیات پرداختش را می‌فرستد.",
    steps: ["آدرس کیف پول TRON شما", "یک کلید رایگان API از TronGrid", "مدتی که برای پرداخت دارند"],
    show: "نمایش",
    tabs: { all: "همه", credited: "حساب‌شده", rejected: "پذیرفته‌نشده", checking: "در حال استعلام" },
    checks: "تأییدشده روی TRON، ارز درست، آدرس شما، پس از تأیید، فقط یک بار",
    noneHere: "پرداختی اینجا نیست",
    search: "کانال، هش، سفارش یا تبلیغ‌دهنده",
    searchLabel: "جست‌وجوی پرداخت‌ها",
    coins: { all: "همهٔ ارزها", usdt: "فقط USDT", trx: "فقط TRX" },
    periods: { 0: "همهٔ زمان‌ها", 7: "7 روز گذشته", 30: "30 روز گذشته", 90: "90 روز گذشته" },
    clear: "پاک کردن",
    noMatch: "پرداختی پیدا نشد",
    noMatchText: "جست‌وجوی دیگری امتحان کنید، یا فیلترها را پاک کنید.",
    head: { channel: "کانال", order: "سفارش", amount: "مبلغ", paidOn: "تاریخ پرداخت", transaction: "تراکنش", status: "وضعیت" },
    broadcast: "ارسال همگانی",
    from: "از",
    copyHash: "کپی هش تراکنش",
    hash: "هش تراکنش",
    page: (from, to, total) => `${from}–${to} از ${total}`,
    newer: "جدیدتر",
    older: "قدیمی‌تر",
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

const emptyFilters: PaymentFilters = { state: "all", coin: "all", days: 0, q: "", bot: null, page: 0 };

export function PaymentsView() {
  const lang = useLang();
  const t = COPY[lang];
  const { data: me } = useMe();
  const { botId } = useBotScope();
  const { data: settings, isLoading: loadingSettings } = usePaymentSettings();
  const { data: revenue } = useRevenue();
  const shopCoin = useShopCoin();
  const [search, setSearch] = React.useState("");
  const [filters, setFilters] = React.useState<PaymentFilters>(emptyFilters);
  const query = { ...filters, bot: botId };
  const { data, isLoading, isFetching, isPlaceholderData } = usePayments(query);
  const [editing, setEditing] = React.useState(false);
  const [chartPick, setChartPick] = React.useState<PayCoin | null>(null);
  const now = useNow();
  const timeZone = me?.workspace.timeZone ?? "UTC";
  const canManage = !!me?.user.can.everything;
  // The first of this (Gregorian) month in the workspace's time, as the server counts "this month".
  const today = dayOf(new Date(now), timeZone);
  const monthStart = formatDay({ year: today.year, month: today.month, day: 1 }, { day: "numeric", month: "long" }, lang);

  // A search waits for the typing to pause, and starts again from the first page.
  React.useEffect(() => {
    const id = setTimeout(() => setFilters((f) => (f.q === search ? f : { ...f, q: search, page: 0 })), 250);
    return () => clearTimeout(id);
  }, [search]);
  const set = (change: Partial<PaymentFilters>) => setFilters((f) => ({ ...f, ...change, page: 0 }));
  const filtered = !!(filters.q || filters.coin !== "all" || filters.days);

  const received = moneyStat(revenue?.received, shopCoin, lang);
  const month = moneyStat(revenue?.thisMonth, shopCoin, lang);
  const awaiting = moneyStat(revenue?.awaiting, shopCoin, lang);
  const refunds = moneyStat(revenue?.refundsDue, shopCoin, lang);
  const stats = [
    { label: t.stats.received, ...received, hint: revenue ? t.stats.counted(revenue.payments) : t.stats.allTime, tone: "green" as const },
    {
      label: t.stats.thisMonth(monthStart),
      ...month,
      hint: revenue ? t.stats.last30(moneyText(revenue.last30, shopCoin, lang)) : t.stats.sinceFirst,
      tone: "blue" as const,
    },
    {
      label: t.stats.awaiting,
      ...awaiting,
      hint: revenue?.awaitingOrders ? t.stats.owedOn(revenue.awaitingOrders) : t.stats.nothingUnpaid,
      tone: "violet" as const,
    },
    {
      label: t.stats.refunds,
      ...refunds,
      hint: revenue?.refundOrders
        ? t.stats.toSendBack(revenue.refundOrders)
        : moneyCoins(revenue?.refunded).length
          ? t.stats.sentBack(moneyText(revenue?.refunded, shopCoin, lang))
          : t.stats.nothingOwed,
      tone: (moneyCoins(revenue?.refundsDue).length ? "rose" : "neutral") as "rose" | "neutral",
    },
  ];

  // The chart shows one coin: the one that came in, or either when both did.
  const chartCoins = revenue ? moneyCoins(revenue.last30) : [];
  const chartCoin = chartPick && chartCoins.includes(chartPick) ? chartPick : leadCoin(revenue?.last30, shopCoin);
  const coinsTaken = settings?.acceptTrx ? t.bothCoins : "USDT";

  return (
    <>
      <PageHeader
        eyebrow={
          settings ? (
            <Badge tone={settings.ready ? (settings.network === "nile" ? "amber" : "green") : "outline"} dot={settings.ready}>
              {settings.ready ? t.taking(networkLabel(settings.network, lang), coinsTaken) : t.notSetUp}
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
                    <span className="sm:hidden"> · {stat.unit}</span>
                  </>
                }
                tone={stat.tone}
                hint={stat.hint}
                also={stat.also}
                value={
                  <>
                    {stat.value}
                    <span className="ms-1.5 hidden font-sans text-sm font-normal tracking-normal text-muted-foreground sm:inline-block">{stat.unit}</span>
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
            <Cell
              title={t.dayByDay}
              aside={
                <span className="flex items-center gap-3">
                  {chartCoins.length > 1 && (
                    <Segmented<PayCoin>
                      label={t.chartCoin}
                      size="sm"
                      value={chartCoin}
                      onChange={setChartPick}
                      options={chartCoins.map((coin) => ({ value: coin, label: coinName(coin) }))}
                    />
                  )}
                  <span className="font-mono text-[11px] text-subtle">{t.last30Days}</span>
                </span>
              }
            >
              {revenue ? (
                <ActivityChart
                  series={revenue.days.map((d) => ({ day: d.day, count: d.amount[chartCoin] }))}
                  unit={[coinName(chartCoin), coinName(chartCoin)]}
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
                        {settings.acceptTrx && " · TRX"}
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
                    <p className="rounded-xl border border-amber/25 bg-amber-soft px-3.5 py-3 text-[12.5px] text-amber-text">{t.nileNote(settings.acceptTrx)}</p>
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
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="w-full sm:w-[340px]">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.search}
              aria-label={t.searchLabel}
              leading={<Search />}
              trailing={
                search ? (
                  <button type="button" onClick={() => setSearch("")} className="focus-ring grid size-8 place-items-center rounded-md text-subtle hover:text-foreground" aria-label={t.clear}>
                    <X className="size-3.5" />
                  </button>
                ) : undefined
              }
            />
          </div>
          <div className="w-[calc(50%-6px)] sm:w-[170px]">
            <Select
              value={filters.coin}
              onValueChange={(coin) => set({ coin: coin as CoinFilter })}
              options={(["all", "usdt", "trx"] as const).map((coin) => ({ value: coin, label: t.coins[coin] }))}
            />
          </div>
          <div className="w-[calc(50%-6px)] sm:w-[170px]">
            <Select
              value={String(filters.days)}
              onValueChange={(days) => set({ days: Number(days) })}
              options={periods.map((days) => ({ value: String(days), label: t.periods[days] }))}
            />
          </div>
          {filtered && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setSearch("");
                setFilters(emptyFilters);
              }}
            >
              <X /> {t.clear}
            </Button>
          )}
          <span className="ms-auto hidden items-center gap-1.5 text-[12.5px] text-muted-foreground xl:inline-flex">
            <ShieldCheck className="size-3.5" /> {t.checks}
          </span>
        </div>
        <div className="mb-5 max-w-full overflow-x-auto">
          <Segmented<PaymentTab>
            label={t.show}
            value={filters.state}
            onChange={(state) => set({ state })}
            options={(["all", "credited", "rejected", "checking"] as const).map((tab) => ({
              value: tab,
              label: (
                <span className="inline-flex items-center gap-1.5">
                  {t.tabs[tab]}
                  {data && <span className="font-mono text-[11px] text-subtle">{count(data.counts[tab], lang)}</span>}
                </span>
              ),
            }))}
          />
        </div>

        <div className={cn("relative border border-border transition-opacity", (isPlaceholderData || (isFetching && !isLoading && filtered)) && "opacity-70")}>
          <Corners />
          {isLoading || !data ? (
            <div className="grid gap-px">
              {Array.from({ length: 5 }, (_, i) => (
                <Skeleton key={i} className="h-16 rounded-none" />
              ))}
            </div>
          ) : data.payments.length === 0 ? (
            filtered ? (
              <EmptyState
                className="py-14"
                icon={<Search />}
                title={t.noMatch}
                description={t.noMatchText}
                action={
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setSearch("");
                      setFilters(emptyFilters);
                    }}
                  >
                    {t.clear}
                  </Button>
                }
              />
            ) : (
              <EmptyState className="py-14" icon={<ReceiptText />} title={t.noneHere} description={t.empty[filters.state]} />
            )
          ) : (
            <Table>
              <THead>
                <TH>{t.head.channel}</TH>
                <TH className="hidden md:table-cell">{t.head.order}</TH>
                <TH align="right">{t.head.amount}</TH>
                <TH className="hidden sm:table-cell">{t.head.paidOn}</TH>
                <TH className="hidden lg:table-cell">{t.head.transaction}</TH>
                <TH className="hidden sm:table-cell">{t.head.status}</TH>
              </THead>
              <tbody>
                {data.payments.map((p) => (
                  <PaymentLine key={p.id} payment={p} timeZone={timeZone} now={now} />
                ))}
              </tbody>
            </Table>
          )}
        </div>

        {data && data.total > data.pageSize && (
          <div className="mt-4 flex items-center justify-between text-[13px] text-muted-foreground">
            <span>{t.page(data.page * data.pageSize + 1, Math.min((data.page + 1) * data.pageSize, data.total), count(data.total, lang))}</span>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" disabled={data.page <= 0} onClick={() => setFilters((f) => ({ ...f, page: f.page - 1 }))}>
                <ChevronLeft className="rtl:rotate-180" /> {t.newer}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={(data.page + 1) * data.pageSize >= data.total}
                onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}
              >
                {t.older} <ChevronRight className="rtl:rotate-180" />
              </Button>
            </div>
          </div>
        )}
      </PageSection>

      {settings && <PaymentSettingsDialog open={editing} onOpenChange={setEditing} settings={settings} />}
    </>
  );
}

/** One payment: who paid for what, how much, when, the transaction, and whether it counted. */
function PaymentLine({ payment: p, timeZone, now }: { payment: PaymentRow; timeZone: string; now: number }) {
  const lang = useLang();
  const t = COPY[lang];
  const o = p.order;
  const at = p.blockTime ?? p.decidedAt ?? p.submittedAt;
  const title = o ? (o.channelTitle ?? (o.kind === "broadcast" ? t.broadcast : o.name)) : "—";
  const sub = o ? [o.channelUsername ? `@${o.channelUsername}` : o.kind === "broadcast" ? `@${o.botUsername}` : null, o.name].filter(Boolean) : [];
  return (
    <TRow href={p.orderId ? `/ad-shop/orders/${p.orderId}` : undefined}>
      <TD>
        <span className="flex items-center gap-3">
          {o ? (
            <ChannelAvatar
              channel={{ title: o.channelTitle ?? o.name }}
              src={o.kind === "broadcast" ? `/api/bots/${o.botId}/photo` : `/api/ad-shop/orders/${o.id}/channel-photo`}
              size={38}
            />
          ) : (
            <span className="grid size-[38px] shrink-0 place-items-center rounded-full bg-muted text-subtle ring-1 ring-border">
              <ReceiptText className="size-4" />
            </span>
          )}
          <span className="min-w-0">
            <span className="block max-w-[22ch] truncate font-medium sm:max-w-[30ch]">
              <bdi>{title}</bdi>
            </span>
            {sub.length > 0 && (
              <span className="block max-w-[26ch] truncate text-[12px] text-muted-foreground sm:max-w-[34ch]">
                {sub.map((part, i) => (
                  <React.Fragment key={i}>
                    {i > 0 && " · "}
                    <bdi dir={part!.startsWith("@") ? "ltr" : undefined}>{part}</bdi>
                  </React.Fragment>
                ))}
              </span>
            )}
          </span>
        </span>
      </TD>
      <TD className="hidden md:table-cell">
        {p.orderNumber ? (
          <span className="grid gap-0.5">
            <span className="font-mono text-[12.5px]">#{digits(lang, p.orderNumber)}</span>
            {o && (
              <span className="block max-w-[24ch] truncate text-[12px] text-muted-foreground">
                <bdi>{o.cardName}</bdi>
              </span>
            )}
          </span>
        ) : (
          <span className="text-subtle">—</span>
        )}
      </TD>
      <TD align="right" className="whitespace-nowrap">
        <span className={cn("block font-display tabular text-[18px]", p.state !== "credited" && "text-muted-foreground")}>
          {p.coinAmount > 0 ? paidIn(p, lang) : "—"}
        </span>
        {p.coin === "trx" && p.amount > 0 && <span className="block text-[11.5px] text-muted-foreground">≈ {usdtExact(p.amount, lang)}</span>}
        <span className="sm:hidden">
          <Badge tone={paymentStateTones[p.state]} dot pulse={p.state === "checking"} className="mt-1">
            {paymentStateLabel(p.state, lang)}
          </Badge>
        </span>
      </TD>
      <TD className="hidden whitespace-nowrap sm:table-cell">
        <span className="block text-[13px]">{dateTime(at, timeZone, lang)}</span>
        <span className="block text-[11.5px] text-muted-foreground">{fromNow(at, now, lang)}</span>
      </TD>
      <TD className="hidden lg:table-cell">
        <span className="grid gap-0.5">
          <span className="flex items-center gap-1.5">
            <a
              href={p.url}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1 font-mono text-[12.5px] hover:text-blue-text"
              title={p.txid}
            >
              <span dir="ltr">{shortHash(p.txid, 8, 6)}</span> <ArrowUpRight className="size-3 text-subtle" />
            </a>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                copyText(p.txid, t.hash);
              }}
              className="focus-ring grid size-6 place-items-center rounded-md text-subtle hover:bg-muted hover:text-foreground"
              title={t.copyHash}
              aria-label={t.copyHash}
            >
              <Copy className="size-3" />
            </button>
            {p.network === "nile" && <Badge tone="amber">Nile</Badge>}
          </span>
          {p.fromAddress && (
            <span className="font-mono text-[11.5px] text-muted-foreground">
              {t.from} <span dir="ltr">{shortHash(p.fromAddress, 6, 6)}</span>
            </span>
          )}
        </span>
      </TD>
      <TD className="hidden sm:table-cell">
        <span className="grid justify-items-start gap-1">
          <Badge tone={paymentStateTones[p.state]} dot pulse={p.state === "checking"}>
            {paymentStateLabel(p.state, lang)}
          </Badge>
          <span className="max-w-[26ch] truncate text-[11.5px] text-muted-foreground">
            {p.problem ? problemLabel(p.problem, lang) : p.state === "checking" ? <bdi>{p.note}</bdi> : p.byHand ? t.countedByHand : ""}
          </span>
        </span>
      </TD>
    </TRow>
  );
}
