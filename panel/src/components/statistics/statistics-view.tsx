"use client";

import { AlertTriangle, BarChart3, Bot, ChevronLeft, ChevronRight, RotateCw } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import * as React from "react";
import { useLang } from "@/components/i18n/lang-provider";
import { ActivityChart } from "@/components/overview/activity-chart";
import { PageHeader, PageSection } from "@/components/shell/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, Stat } from "@/components/ui/data";
import { ExportButton } from "@/components/ui/export-button";
import { Corners } from "@/components/ui/marks";
import { Reveal } from "@/components/ui/reveal";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TD, TH, THead, TRow } from "@/components/ui/table";
import { coinName, inCoin, kindLabel, leadCoin, moneyCoins, useShopCoin, type PayCoin } from "@/lib/ad-shop";
import { moneyStat, moneyText } from "@/lib/payments";
import { errorMessage } from "@/lib/api";
import { useBotScope } from "@/lib/bot-scope";
import { useBots } from "@/lib/bots";
import { campaignStatusLabel, money, statusTones } from "@/lib/campaigns";
import { count, plural } from "@/lib/format";
import { digits, ltr, type Copy, type Lang } from "@/lib/i18n";
import { useMe } from "@/lib/session";
import {
  change,
  dayKey,
  daysBetween,
  percent,
  presetRange,
  rangeLabel,
  statsExportUrl,
  useStatistics,
  type Statistics,
  type StatsRange,
  type StatsTable,
} from "@/lib/statistics";
import { clock, offsetLabel, wallClock } from "@/lib/time";
import { cn } from "@/lib/utils";
import { Funnel } from "./funnel";
import { Heatmap } from "./heatmap";
import { maxDays, RangePicker, stepRange } from "./range-picker";

/** Re-renders every minute, so "today" turns over at the workspace's midnight. */
function useNow() {
  const [now, setNow] = React.useState(() => new Date());
  React.useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

const isDay = (value: string | null): value is string => !!value && /^\d{4}-\d{2}-\d{2}$/.test(value);

/** Hairlines between eight stat cells: 2 across on narrow screens, 4 across on wide ones. */
const statCell = [
  "border-e border-b",
  "border-b xl:border-e",
  "border-e border-b",
  "border-b",
  "border-e border-b xl:border-b-0",
  "border-b xl:border-e xl:border-b-0",
  "border-e",
  "",
];

type Trend = "newUsers" | "active" | "deliveries" | "joins" | "sponsorJoins" | "revenue";
type HeatMetric = "active" | "deliveries" | "newUsers";
type Unit = [one: string, many: string];
type Linked = (link: (text: string, href: string) => React.ReactNode) => React.ReactNode;

const COPY: Copy<{
  trends: Record<Trend, { label: string; unit: Unit; empty: string }>;
  heatUnits: Record<HeatMetric, Unit>;
  allBots: string;
  title: string;
  description: string;
  before: string;
  after: string;
  daysCsv: string;
  tableCsv: (range: string) => string;
  noBots: string;
  noBotsText: string;
  connect: string;
  didntLoad: string;
  tryAgain: string;
  funnel: string;
  sources: string;
  busyHours: string;
  count: string;
  heatOptions: Record<HeatMetric, string>;
  topContent: string;
  joinsByChannel: string;
  campaigns: string;
  occupancy: string;
  revenueByCard: string;
  headline: {
    newPeople: string;
    starts: (n: string) => string;
    firstVisits: string;
    active: string;
    activeHint: string;
    delivered: string;
    fromLinks: (n: number) => string;
    handedOut: string;
    received: string;
    payments: (n: number, refunded: string | null) => string;
    shopPayments: string;
    everyone: string;
    blockedSome: (n: string) => string;
    everStarted: string;
    blocked: string;
    cameBack: (n: string) => string;
    nobodyBack: string;
    blockedHint: string;
    gateJoins: string;
    joinedAll: (n: number) => string;
    gateJoinsHint: string;
    sponsorJoins: string;
    campaignsIn: (n: number) => string;
    sponsorHint: string;
    versus: (range: string) => string;
  };
  dayByDay: string;
  chart: string;
  eachOnce: string;
  nothingInDays: string;
  sourcesQuiet: Linked;
  sourceHead: { tag: string; new: string; opened: string; through: string; delivered: string };
  noTag: string;
  noGate: string;
  contentQuiet: string;
  contentHead: { content: string; opened: string; gate: string; delivered: string };
  channelsQuiet: string;
  channelsHead: { channel: string; joins: string };
  notInGate: string;
  privateChannel: string;
  campaignsQuiet: Linked;
  campaignsHead: { campaign: string; status: string; joins: string; stillIn: string; day: string; week: string; whole: string; perJoin: string };
  tooSoon: string;
  noPrice: string;
  cardsQuiet: Linked;
  cardsHead: { card: string; sold: string; orders: string; received: string };
  orderRemoved: string;
  noSlots: string;
  noSlotsText: Linked;
  parts: { sold: string; reserved: string; waiting: string; free: string };
  taken: (places: number) => string;
  occupancyNote: string;
  rolledUp: (time: string) => string;
  live: string;
}> = {
  en: {
    trends: {
      newUsers: { label: "New people", unit: ["new person", "new people"], empty: "First visits to your bots show here, day by day." },
      active: { label: "Active", unit: ["active person", "active people"], empty: "Everyone who uses a bot on a day counts once that day." },
      deliveries: { label: "Delivered", unit: ["delivery", "deliveries"], empty: "Each time a link hands out its files, it counts here." },
      joins: { label: "Gate joins", unit: ["gate join", "gate joins"], empty: "Channels joined because the gate asked show here." },
      sponsorJoins: { label: "Sponsor joins", unit: ["sponsor join", "sponsor joins"], empty: "Joins your sponsors' campaigns brought show here." },
      revenue: { label: "Received", unit: ["", ""], empty: "What the ad shop received shows here, by the day it was paid." },
    },
    heatUnits: {
      active: ["active person", "active people"],
      deliveries: ["delivery", "deliveries"],
      newUsers: ["new person", "new people"],
    },
    allBots: "All bots",
    title: "Statistics",
    description:
      "How your bots, the gate, your sponsors and the ad shop did over any range of days. Days and hours are your workspace’s; every table downloads as CSV with all its rows.",
    before: "The range before",
    after: "The range after",
    daysCsv: "Days as CSV",
    tableCsv: (range) => `Download this table for ${range} as CSV`,
    noBots: "No bots yet",
    noBotsText: "Connect a bot and this page fills on its own: who came, what the gate did, what sponsors got and what the ad shop took in.",
    connect: "Connect a bot",
    didntLoad: "The numbers didn’t load",
    tryAgain: "Try again",
    funnel: "The gate funnel",
    sources: "Sources",
    busyHours: "Busy hours",
    count: "Count",
    heatOptions: { active: "Active people", deliveries: "Delivered", newUsers: "New people" },
    topContent: "Top content",
    joinsByChannel: "Gate joins by channel",
    campaigns: "Sponsor campaigns",
    occupancy: "Ad shop occupancy",
    revenueByCard: "Ad shop revenue by rate card",
    headline: {
      newPeople: "New people",
      starts: (n) => `${n} starts in all`,
      firstVisits: "First visits",
      active: "Active people",
      activeHint: "Used a bot at least once, each counted once",
      delivered: "Delivered",
      fromLinks: (n) => `From ${plural(n, "link", undefined, "en")} opened`,
      handedOut: "Content handed out",
      received: "Received",
      payments: (n, refunded) => `${plural(n, "payment", undefined, "en")}${refunded ? `, ${refunded} refunded` : ""}`,
      shopPayments: "Ad shop payments",
      everyone: "Everyone, now",
      blockedSome: (n) => `${n} of them blocked a bot`,
      everStarted: "People who ever started your bots",
      blocked: "Blocked",
      cameBack: (n) => `${n} came back and unblocked`,
      nobodyBack: "Nobody came back yet",
      blockedHint: "People who blocked a bot",
      gateJoins: "Gate joins",
      joinedAll: (n) => `${plural(n, "visitor", undefined, "en")} joined everything`,
      gateJoinsHint: "Channels joined because the gate asked",
      sponsorJoins: "Sponsor joins",
      campaignsIn: (n) => `${plural(n, "campaign", undefined, "en")} in these days`,
      sponsorHint: "People sponsors' campaigns brought",
      versus: (range) => `Changes are vs ${range}`,
    },
    dayByDay: "Day by day",
    chart: "Chart",
    eachOnce: ", each person once",
    nothingInDays: "Nothing in these days",
    sourcesQuiet: () => (
      <>
        Add a tag to a content link (t.me/yourbot?start=code<span className="font-mono">-channel1</span>) and each post’s people, gate and
        deliveries show here side by side.
      </>
    ),
    sourceHead: { tag: "Source tag", new: "New", opened: "Opened", through: "Through", delivered: "Delivered" },
    noTag: "No tag",
    noGate: "no gate",
    contentQuiet: "No content links were opened in these days.",
    contentHead: { content: "Content", opened: "Opened", gate: "Gate", delivered: "Delivered" },
    channelsQuiet: "Nobody joined a channel through the gate in these days.",
    channelsHead: { channel: "Channel", joins: "Joins" },
    notInGate: "No longer in the gate",
    privateChannel: "Private channel",
    campaignsQuiet: (link) => (
      <>
        No sponsor campaign ran in these days. {link("Campaigns", "/campaigns")} put a sponsor’s channel in the gate and count every join it
        brings.
      </>
    ),
    campaignsHead: {
      campaign: "Campaign",
      status: "Status",
      joins: "Joins",
      stillIn: "Still in",
      day: "Stayed a day",
      week: "Stayed a week",
      whole: "Whole run",
      perJoin: "Per join",
    },
    tooSoon: "too soon",
    noPrice: "no price",
    cardsQuiet: (link) => <>Nothing was paid or sold in these days. Paid orders from the {link("ad shop", "/ad-shop/rate-cards")} show here by rate card.</>,
    cardsHead: { card: "Rate card", sold: "Times sold", orders: "Orders", received: "Received" },
    orderRemoved: "Its order was removed",
    noSlots: "No ad slots in these days",
    noSlotsText: (link) => (
      <>
        The {link("calendar", "/ad-shop/calendar")}’s weekly patterns fill it with times advertisers can book; how many sell shows here.
      </>
    ),
    parts: { sold: "Sold", reserved: "Reserved by you", waiting: "In review or awaiting payment", free: "Free" },
    taken: (places) => `of ${plural(places, "place", undefined, "en")} taken`,
    occupancyNote: "Places in slots that fall in these days, blocked times left out.",
    rolledUp: (time) => `Counted hour by hour up to ${time}; everything since is read live.`,
    live: "Read live from the events; the hourly roll-up takes over as the hours pass.",
  },
  fa: {
    trends: {
      newUsers: { label: "افراد جدید", unit: ["نفر جدید", "نفر جدید"], empty: "اولین بازدیدها از ربات‌هایتان اینجا روز به روز دیده می‌شود." },
      active: { label: "فعال", unit: ["نفر فعال", "نفر فعال"], empty: "هر کسی که در روزی از یک ربات استفاده کند، آن روز یک بار شمرده می‌شود." },
      deliveries: { label: "تحویل‌شده", unit: ["تحویل", "تحویل"], empty: "هر بار که لینکی فایل‌هایش را تحویل بدهد، اینجا شمرده می‌شود." },
      joins: { label: "عضویت‌های قفل", unit: ["عضویت از قفل", "عضویت از قفل"], empty: "کانال‌هایی که چون قفل عضویت خواست عضوشان شدند اینجا دیده می‌شوند." },
      sponsorJoins: { label: "عضویت‌های اسپانسر", unit: ["عضویت اسپانسر", "عضویت اسپانسر"], empty: "عضویت‌هایی که کمپین‌های اسپانسرها آوردند اینجا دیده می‌شوند." },
      revenue: { label: "دریافتی", unit: ["", ""], empty: "دریافتی فروشگاه تبلیغات اینجا، بر اساس روز پرداخت، دیده می‌شود." },
    },
    heatUnits: {
      active: ["نفر فعال", "نفر فعال"],
      deliveries: ["تحویل", "تحویل"],
      newUsers: ["نفر جدید", "نفر جدید"],
    },
    allBots: "همهٔ ربات‌ها",
    title: "آمار",
    description:
      "عملکرد ربات‌ها، قفل عضویت، اسپانسرها و فروشگاه تبلیغات در هر بازه‌ای از روزها. روزها و ساعت‌ها به وقت فضای کاری شما هستند؛ هر جدول با همهٔ ردیف‌هایش به صورت CSV دانلود می‌شود.",
    before: "بازهٔ قبل",
    after: "بازهٔ بعد",
    daysCsv: "روزها به صورت CSV",
    tableCsv: (range) => `دانلود این جدول برای ${range} به صورت CSV`,
    noBots: "هنوز رباتی نیست",
    noBotsText: "یک ربات وصل کنید تا این صفحه خودش پر شود: چه کسانی آمدند، قفل عضویت چه کرد، اسپانسرها چه گرفتند و فروشگاه تبلیغات چقدر درآمد داشت.",
    connect: "اتصال ربات",
    didntLoad: "اعداد بارگذاری نشدند",
    tryAgain: "دوباره امتحان کنید",
    funnel: "قیف قفل عضویت",
    sources: "منبع‌ها",
    busyHours: "ساعت‌های شلوغ",
    count: "شمارش",
    heatOptions: { active: "افراد فعال", deliveries: "تحویل‌شده", newUsers: "افراد جدید" },
    topContent: "پربازدیدترین محتوا",
    joinsByChannel: "عضویت‌های قفل به تفکیک کانال",
    campaigns: "کمپین‌های اسپانسر",
    occupancy: "پرشدگی فروشگاه تبلیغات",
    revenueByCard: "درآمد فروشگاه تبلیغات به تفکیک تعرفه",
    headline: {
      newPeople: "افراد جدید",
      starts: (n) => `${n} استارت در کل`,
      firstVisits: "اولین بازدیدها",
      active: "افراد فعال",
      activeHint: "دست‌کم یک بار از رباتی استفاده کردند، هر نفر یک بار",
      delivered: "تحویل‌شده",
      fromLinks: (n) => `از ${count(n, "fa")} لینک بازشده`,
      handedOut: "محتوای تحویل‌شده",
      received: "دریافتی",
      payments: (n, refunded) => `${count(n, "fa")} پرداخت${refunded ? `، ${refunded} بازپرداخت` : ""}`,
      shopPayments: "پرداخت‌های فروشگاه تبلیغات",
      everyone: "همه، تا الان",
      blockedSome: (n) => `${n} نفرشان رباتی را مسدود کرده‌اند`,
      everStarted: "هر کسی که تا حالا ربات‌هایتان را استارت کرده",
      blocked: "مسدودکرده‌ها",
      cameBack: (n) => `${n} نفر برگشتند و مسدودی را برداشتند`,
      nobodyBack: "هنوز کسی برنگشته",
      blockedHint: "کسانی که رباتی را مسدود کردند",
      gateJoins: "عضویت‌های قفل",
      joinedAll: (n) => `${count(n, "fa")} بازدیدکننده در همه عضو شدند`,
      gateJoinsHint: "کانال‌هایی که چون قفل خواست عضوشان شدند",
      sponsorJoins: "عضویت‌های اسپانسر",
      campaignsIn: (n) => `${count(n, "fa")} کمپین در این روزها`,
      sponsorHint: "کسانی که کمپین‌های اسپانسرها آوردند",
      versus: (range) => `تغییرها نسبت به ${range}`,
    },
    dayByDay: "روز به روز",
    chart: "نمودار",
    eachOnce: "، هر نفر یک بار",
    nothingInDays: "در این روزها چیزی نیست",
    sourcesQuiet: () => (
      <>
        به لینک محتوا یک برچسب اضافه کنید (
        <span dir="ltr">
          t.me/yourbot?start=code<span className="font-mono">-channel1</span>
        </span>
        ) تا آدم‌ها، قفل و تحویل‌های هر پست اینجا کنار هم دیده شوند.
      </>
    ),
    sourceHead: { tag: "برچسب منبع", new: "جدید", opened: "باز شده", through: "رد شده", delivered: "تحویل" },
    noTag: "بدون برچسب",
    noGate: "بدون قفل",
    contentQuiet: "در این روزها هیچ لینک محتوایی باز نشد.",
    contentHead: { content: "محتوا", opened: "باز شده", gate: "قفل", delivered: "تحویل" },
    channelsQuiet: "در این روزها کسی از طریق قفل عضویت در کانالی عضو نشد.",
    channelsHead: { channel: "کانال", joins: "عضویت" },
    notInGate: "دیگر در قفل نیست",
    privateChannel: "کانال خصوصی",
    campaignsQuiet: (link) => (
      <>
        در این روزها کمپین اسپانسری اجرا نشد. {link("کمپین‌ها", "/campaigns")} کانال یک اسپانسر را در قفل عضویت می‌گذارند و هر عضویتی را که
        می‌آورد می‌شمارند.
      </>
    ),
    campaignsHead: {
      campaign: "کمپین",
      status: "وضعیت",
      joins: "عضویت",
      stillIn: "هنوز عضو",
      day: "یک روز ماندند",
      week: "یک هفته ماندند",
      whole: "کل اجرا",
      perJoin: "هر عضویت",
    },
    tooSoon: "هنوز زود است",
    noPrice: "بدون قیمت",
    cardsQuiet: (link) => (
      <>در این روزها چیزی پرداخت یا فروخته نشد. سفارش‌های پرداخت‌شدهٔ {link("فروشگاه تبلیغات", "/ad-shop/rate-cards")} اینجا به تفکیک تعرفه دیده می‌شوند.</>
    ),
    cardsHead: { card: "تعرفه", sold: "دفعات فروش", orders: "سفارش", received: "دریافتی" },
    orderRemoved: "سفارشش حذف شده",
    noSlots: "در این روزها جایگاه تبلیغی نیست",
    noSlotsText: (link) => (
      <>الگوهای هفتگی {link("تقویم", "/ad-shop/calendar")} آن را با زمان‌هایی پر می‌کنند که تبلیغ‌دهنده‌ها می‌توانند رزرو کنند؛ اینکه چندتا فروش می‌رود اینجا دیده می‌شود.</>
    ),
    parts: { sold: "فروخته‌شده", reserved: "رزروشده توسط شما", waiting: "در حال بررسی یا در انتظار پرداخت", free: "آزاد" },
    taken: (places) => `از ${count(places, "fa")} جا پر شده`,
    occupancyNote: "جاهای جایگاه‌هایی که در این روزها هستند، بدون زمان‌های مسدود.",
    rolledUp: (time) => `ساعت به ساعت تا ${time} شمرده شده؛ بعد از آن زنده خوانده می‌شود.`,
    live: "زنده از رویدادها خوانده می‌شود؛ با گذشت ساعت‌ها، جمع‌بندی ساعتی جایش را می‌گیرد.",
  },
};

const link = (text: string, href: string) => (
  <Link href={href} className="text-blue-text hover:underline">
    {text}
  </Link>
);

/** A @username in a line of either direction. */
const handle = (username: string, lang: Lang) => (lang === "fa" ? ltr(`@${username}`) : `@${username}`);

/** A cell of a hairline bento grid: a small mono title, an aside (a switch, a CSV link), and its body. */
function Cell({
  title,
  aside,
  children,
  flush,
  className,
}: {
  title: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
  /** For tables: the body runs to the cell's edges. */
  flush?: boolean;
  className?: string;
}) {
  return (
    <section className={cn("min-w-0 bg-background", flush ? "pt-6 pb-2" : "px-6 py-6 sm:px-7", className)}>
      <div className={cn("mb-4 flex min-h-8 flex-wrap items-center justify-between gap-x-3 gap-y-2", flush && "px-6 sm:px-7")}>
        <h2 className="font-mono text-xs tracking-wide text-subtle uppercase">{title}</h2>
        {aside && <div className="flex max-w-full min-w-0 items-center gap-1">{aside}</div>}
      </div>
      {children}
    </section>
  );
}

/** What a table shows when the range has nothing for it. */
function Quiet({ children }: { children: React.ReactNode }) {
  return <p className="px-6 pt-2 pb-6 text-[13px] leading-relaxed text-muted-foreground sm:px-7">{children}</p>;
}

/** A thin bar under a row's name: its share of the table's biggest number. */
function Share({ value, max, tone = "bg-blue" }: { value: number; max: number; tone?: string }) {
  return (
    <span className="mt-1.5 block h-[3px] w-full max-w-[220px] overflow-hidden rounded-full bg-muted">
      <span className={cn("block h-full rounded-full", tone)} style={{ width: `${max ? Math.max(2, (value / max) * 100) : 0}%` }} />
    </span>
  );
}

function Pct({ part, whole, empty = "—" }: { part: number; whole: number; empty?: string }) {
  const lang = useLang();
  const value = percent(part, whole);
  return value === null ? <span className="text-subtle">{empty}</span> : <>{digits(lang, `${value}%`)}</>;
}

function StatisticsPage() {
  const lang = useLang();
  const t = COPY[lang];
  const { data: me } = useMe();
  const { botId } = useBotScope();
  const { data: list } = useBots();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const now = useNow();
  const [trend, setTrend] = React.useState<Trend>("newUsers");
  const [heat, setHeat] = React.useState<HeatMetric>("active");

  const timeZone = me?.workspace.timeZone ?? "UTC";
  const wall = wallClock(timeZone, now);
  const today = dayKey(wall.year, wall.month, wall.day);

  // The range lives in the address, so a view can be bookmarked or sent to a colleague.
  const asked = { from: params.get("from"), to: params.get("to") };
  const range: StatsRange =
    isDay(asked.from) && isDay(asked.to) && asked.from <= asked.to && daysBetween(asked.from, asked.to) <= maxDays
      ? { from: asked.from, to: asked.to > today ? today : asked.to }
      : presetRange("30d", today);
  const setRange = (next: StatsRange) => router.replace(`${pathname}?from=${next.from}&to=${next.to}`, { scroll: false });

  const { data, isLoading, isError, error, refetch, isFetching, isPlaceholderData } = useStatistics(botId, range);
  const bots = list?.bots ?? [];
  const scoped = bots.find((b) => b.id === botId);
  const csv = (table: StatsTable) => <ExportButton href={statsExportUrl(table, botId, range)} title={t.tableCsv(rangeLabel(range, lang))} />;
  const earlier = stepRange(range, -1, today);
  const later = stepRange(range, 1, today);

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <Badge tone={scoped ? "blue" : "outline"} dot={!!scoped}>
              {scoped ? <span dir="ltr">@{scoped.username}</span> : t.allBots}
            </Badge>
            <span dir="ltr" className="font-mono text-[12px]">
              {timeZone.replaceAll("_", " ")} · {offsetLabel(timeZone, now)}
            </span>
          </>
        }
        title={t.title}
        description={t.description}
        actions={
          <>
            <div className="flex items-center">
              <Button size="icon-sm" variant="ghost" aria-label={t.before} disabled={!earlier} onClick={() => earlier && setRange(earlier)}>
                <ChevronLeft />
              </Button>
              <RangePicker value={range} onChange={setRange} today={today} />
              <Button size="icon-sm" variant="ghost" aria-label={t.after} disabled={!later} onClick={() => later && setRange(later)}>
                <ChevronRight />
              </Button>
            </div>
            <ExportButton href={statsExportUrl("days", botId, range)} label={t.daysCsv} variant="secondary" />
          </>
        }
      />

      {bots.length === 0 && list ? (
        <PageSection>
          <div className="relative border border-border">
            <Corners />
            <EmptyState
              icon={<Bot />}
              title={t.noBots}
              description={t.noBotsText}
              action={
                <Button asChild>
                  <Link href="/bots?connect=1">{t.connect}</Link>
                </Button>
              }
            />
          </div>
        </PageSection>
      ) : isError && !data ? (
        <PageSection>
          <div className="relative border border-border">
            <Corners />
            <EmptyState
              icon={<AlertTriangle />}
              title={t.didntLoad}
              description={errorMessage(error)}
              action={
                <Button variant="secondary" onClick={() => refetch()}>
                  <RotateCw /> {t.tryAgain}
                </Button>
              }
            />
          </div>
        </PageSection>
      ) : (
        <div className={cn("transition-opacity duration-300", isPlaceholderData && isFetching && "opacity-60")}>
          <Headline data={data} loading={isLoading} />
          <TrendSection data={data} trend={trend} setTrend={setTrend} csv={csv("days")} />

          <PageSection className="pb-0">
            <div className="relative">
              <Corners />
              <div className="grid grid-cols-1 gap-px border border-border bg-border lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
                <Cell title={t.funnel}>{data ? <Funnel totals={data.totals} /> : <Skeleton className="h-[300px]" />}</Cell>
                <Cell title={t.sources} aside={csv("sources")} flush>
                  {data ? <SourcesTable data={data} /> : <Skeleton className="mx-6 h-[300px]" />}
                </Cell>
              </div>
            </div>
          </PageSection>

          <PageSection className="pb-0">
            <div className="relative">
              <Corners />
              <div className="grid grid-cols-1 gap-px border border-border bg-border">
                <Cell
                  title={t.busyHours}
                  aside={
                    <>
                      <div className="max-w-full min-w-0 overflow-x-auto">
                        <Segmented
                          label={t.count}
                          size="sm"
                          value={heat}
                          onChange={setHeat}
                          options={[
                            { value: "active", label: t.heatOptions.active },
                            { value: "deliveries", label: t.heatOptions.deliveries },
                            { value: "newUsers", label: t.heatOptions.newUsers },
                          ]}
                        />
                      </div>
                      {csv("hours")}
                    </>
                  }
                >
                  {data ? <Heatmap values={data.heatmap[heat]} unit={t.heatUnits[heat]} /> : <Skeleton className="h-[260px]" />}
                </Cell>
              </div>
            </div>
          </PageSection>

          <PageSection className="pb-0">
            <div className="relative">
              <Corners />
              <div className="grid grid-cols-1 gap-px border border-border bg-border lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
                <Cell title={t.topContent} aside={csv("content")} flush>
                  {data ? <ContentTable data={data} showBot={!scoped} /> : <Skeleton className="mx-6 h-[280px]" />}
                </Cell>
                <Cell title={t.joinsByChannel} aside={csv("channels")} flush>
                  {data ? <ChannelsTable data={data} showBot={!scoped} /> : <Skeleton className="mx-6 h-[280px]" />}
                </Cell>
              </div>
            </div>
          </PageSection>

          <PageSection className="pb-0">
            <div className="relative">
              <Corners />
              <div className="grid grid-cols-1 gap-px border border-border bg-border">
                <Cell title={t.campaigns} aside={csv("campaigns")} flush>
                  {data ? <CampaignsTable data={data} /> : <Skeleton className="mx-6 h-[220px]" />}
                </Cell>
              </div>
            </div>
          </PageSection>

          <PageSection>
            <div className="relative">
              <Corners />
              <div className="grid grid-cols-1 gap-px border border-border bg-border lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
                <Cell title={t.occupancy}>{data ? <Occupancy data={data} /> : <Skeleton className="h-[240px]" />}</Cell>
                <Cell title={t.revenueByCard} aside={csv("ad-shop")} flush>
                  {data ? <CardsTable data={data} /> : <Skeleton className="mx-6 h-[240px]" />}
                </Cell>
              </div>
            </div>
            {data && <RollupNote data={data} timeZone={timeZone} />}
          </PageSection>
        </div>
      )}
    </>
  );
}

/* ── The headline: eight numbers, with the change against the range before ─────────────────────── */

function Headline({ data, loading }: { data?: Statistics; loading: boolean }) {
  const lang = useLang();
  const h = COPY[lang].headline;
  const t = data?.totals;
  const p = data?.previous;
  const shopCoin = useShopCoin();
  const received = moneyStat(t?.revenue, shopCoin, lang);
  const receivedCoin = leadCoin(t?.revenue, shopCoin);
  const value = (n: number | undefined) => (loading || n === undefined ? "–" : count(n, lang));
  const versus = data ? h.versus(rangeLabel({ from: data.previousFrom, to: data.previousTo }, lang)) : undefined;
  const stats = [
    {
      label: h.newPeople,
      value: value(t?.newUsers),
      delta: t && p ? change(t.newUsers, p.newUsers, lang) : undefined,
      hint: data ? h.starts(count(t!.starts, lang)) : h.firstVisits,
      tone: "neutral" as const,
    },
    {
      label: h.active,
      value: value(t?.active),
      delta: t && p ? change(t.active, p.active, lang) : undefined,
      hint: h.activeHint,
      tone: "blue" as const,
    },
    {
      label: h.delivered,
      value: value(t?.deliveries),
      delta: t && p ? change(t.deliveries, p.deliveries, lang) : undefined,
      hint: data ? h.fromLinks(t!.opens) : h.handedOut,
      tone: "blue" as const,
    },
    {
      label: h.received,
      value: data ? `${received.value} ${received.unit}` : "–",
      also: received.also,
      delta: t && p ? change(t.revenue[receivedCoin], p.revenue[receivedCoin], lang) : undefined,
      hint: data
        ? h.payments(data.adShop.payments, moneyCoins(data.adShop.refunded).length ? moneyText(data.adShop.refunded, shopCoin, lang) : null)
        : h.shopPayments,
      tone: "violet" as const,
    },
    {
      label: h.everyone,
      value: value(data?.audience.total),
      hint: data ? h.blockedSome(count(data.audience.blocked, lang)) : h.everStarted,
      tone: "neutral" as const,
    },
    {
      label: h.blocked,
      value: value(t?.blocked),
      hint: data ? (t!.unblocked ? h.cameBack(count(t!.unblocked, lang)) : h.nobodyBack) : h.blockedHint,
      tone: "rose" as const,
    },
    {
      label: h.gateJoins,
      value: value(t?.joins),
      delta: t && p ? change(t.joins, p.joins, lang) : undefined,
      hint: data ? h.joinedAll(t!.passes) : h.gateJoinsHint,
      tone: "green" as const,
    },
    {
      label: h.sponsorJoins,
      value: value(t?.sponsorJoins),
      delta: t && p ? change(t.sponsorJoins, p.sponsorJoins, lang) : undefined,
      hint: data ? h.campaignsIn(data.campaigns.length) : h.sponsorHint,
      tone: "amber" as const,
    },
  ];

  return (
    <PageSection className="pb-0">
      <div className="relative grid grid-cols-2 border border-border xl:grid-cols-4">
        <Corners />
        {stats.map((stat, i) => (
          <Reveal key={stat.label} delay={(i % 4) * 0.05} className={cn("min-w-0 border-border px-5 py-6 sm:px-8", statCell[i])}>
            <Stat label={stat.label} value={stat.value} also={"also" in stat ? stat.also : undefined} delta={stat.delta} hint={stat.hint} tone={stat.tone} />
          </Reveal>
        ))}
      </div>
      {versus && <p className="mt-2.5 text-end font-mono text-[11px] text-subtle">{versus}</p>}
    </PageSection>
  );
}

/* ── Day by day ─────────────────────────────────────────────────────────────────────────────────── */

function TrendSection({ data, trend, setTrend, csv }: { data?: Statistics; trend: Trend; setTrend: (t: Trend) => void; csv: React.ReactNode }) {
  const lang = useLang();
  const t = COPY[lang];
  const shopCoin = useShopCoin();
  const [coinPick, setCoinPick] = React.useState<PayCoin | null>(null);
  const meta = t.trends[trend];
  // Money is drawn one coin at a time: the one that came in, or either when both did.
  const coins = moneyCoins(data?.totals.revenue);
  const coin = coinPick && coins.includes(coinPick) ? coinPick : leadCoin(data?.totals.revenue, shopCoin);
  const series =
    data?.days.map((d) => ({ day: d.day, count: trend === "revenue" ? d.revenue[coin] : d[trend as Exclude<Trend, "revenue">] })) ?? [];
  const total = trend === "active" ? data?.totals.active : series.reduce((sum, d) => sum + d.count, 0);
  const unit: [string, string] = trend === "revenue" ? [coinName(coin), coinName(coin)] : meta.unit;
  return (
    <PageSection className="pb-0">
      <div className="relative">
        <Corners />
        <div className="grid grid-cols-1 gap-px border border-border bg-border">
          <Cell
            title={t.dayByDay}
            aside={
              <>
                <div className="max-w-full min-w-0 overflow-x-auto">
                  <Segmented
                    label={t.chart}
                    size="sm"
                    value={trend}
                    onChange={setTrend}
                    options={(Object.keys(t.trends) as Trend[]).map((key) => ({ value: key, label: t.trends[key].label }))}
                  />
                </div>
                {trend === "revenue" && coins.length > 1 && (
                  <Segmented<PayCoin>
                    label={t.trends.revenue.label}
                    size="sm"
                    value={coin}
                    onChange={setCoinPick}
                    options={coins.map((c) => ({ value: c, label: coinName(c) }))}
                  />
                )}
                {csv}
              </>
            }
          >
            <div className="mb-2 flex items-baseline gap-2">
              <span className="font-display tabular text-[30px] leading-none font-medium">
                {total === undefined ? "–" : trend === "revenue" ? inCoin(total, coin, lang).replace(` ${coinName(coin)}`, "") : count(total, lang)}
              </span>
              <span className="inline-block text-[13px] text-muted-foreground">
                {trend === "revenue" ? coinName(coin) : total === 1 ? meta.unit[0] : meta.unit[1]}
                {data ? ` · ${rangeLabel({ from: data.from, to: data.to }, lang)}` : ""}
                {trend === "active" ? t.eachOnce : ""}
              </span>
            </div>
            {data ? (
              <ActivityChart key={`${trend}-${coin}-${data.from}-${data.to}`} series={series} unit={unit} emptyTitle={t.nothingInDays} emptyText={meta.empty} />
            ) : (
              <Skeleton className="h-[220px]" />
            )}
          </Cell>
        </div>
      </div>
    </PageSection>
  );
}

/* ── Tables ─────────────────────────────────────────────────────────────────────────────────────── */

function SourcesTable({ data }: { data: Statistics }) {
  const lang = useLang();
  const t = COPY[lang];
  if (data.sources.length === 0) return <Quiet>{t.sourcesQuiet(link)}</Quiet>;
  const max = Math.max(...data.sources.map((s) => s.newUsers + s.opens));
  return (
    <Table>
      <THead>
        <TH>{t.sourceHead.tag}</TH>
        <TH align="right">{t.sourceHead.new}</TH>
        <TH align="right" className="hidden sm:table-cell">
          {t.sourceHead.opened}
        </TH>
        <TH align="right" className="hidden md:table-cell">
          {t.sourceHead.through}
        </TH>
        <TH align="right">{t.sourceHead.delivered}</TH>
      </THead>
      <tbody>
        {data.sources.map((s) => (
          <TRow key={s.source || "none"}>
            <TD>
              <span className={cn("font-mono text-[12.5px]", !s.source && "font-sans text-[13px] text-muted-foreground")}>
                {s.source ? <bdi>{s.source}</bdi> : t.noTag}
              </span>
              <Share value={s.newUsers + s.opens} max={max} />
            </TD>
            <TD align="right" className="tabular">
              {count(s.newUsers, lang)}
            </TD>
            <TD align="right" className="hidden tabular sm:table-cell">
              {count(s.opens, lang)}
            </TD>
            <TD align="right" className="hidden tabular text-muted-foreground md:table-cell">
              <Pct part={s.passes} whole={s.gates} empty={s.opens ? t.noGate : "—"} />
            </TD>
            <TD align="right" className="tabular">
              {count(s.deliveries, lang)}
            </TD>
          </TRow>
        ))}
      </tbody>
    </Table>
  );
}

function ContentTable({ data, showBot }: { data: Statistics; showBot: boolean }) {
  const lang = useLang();
  const t = COPY[lang];
  if (data.content.length === 0) return <Quiet>{t.contentQuiet}</Quiet>;
  const max = Math.max(...data.content.map((c) => c.deliveries));
  return (
    <Table>
      <THead>
        <TH>{t.contentHead.content}</TH>
        <TH align="right" className="hidden sm:table-cell">
          {t.contentHead.opened}
        </TH>
        <TH align="right" className="hidden sm:table-cell">
          {t.contentHead.gate}
        </TH>
        <TH align="right">{t.contentHead.delivered}</TH>
      </THead>
      <tbody>
        {data.content.map((c) => (
          <TRow key={c.id} href={c.removed ? undefined : `/content/${c.id}`}>
            <TD className="max-w-[230px] sm:max-w-[320px]">
              <span className={cn("block truncate font-medium", c.removed && "font-normal text-muted-foreground")}>
                <bdi>{c.title}</bdi>
              </span>
              <span className="mt-0.5 block truncate font-mono text-[11.5px] text-muted-foreground">
                {c.code && <span dir="ltr">{c.code}</span>}
                {showBot && c.botUsername ? ` · ${handle(c.botUsername, lang)}` : ""}
              </span>
              <Share value={c.deliveries} max={max} />
            </TD>
            <TD align="right" className="hidden tabular sm:table-cell">
              {count(c.opens, lang)}
            </TD>
            <TD align="right" className="hidden tabular text-muted-foreground sm:table-cell">
              {count(c.gates, lang)}
            </TD>
            <TD align="right" className="font-display tabular text-[17px]">
              {count(c.deliveries, lang)}
            </TD>
          </TRow>
        ))}
      </tbody>
    </Table>
  );
}

function ChannelsTable({ data, showBot }: { data: Statistics; showBot: boolean }) {
  const lang = useLang();
  const t = COPY[lang];
  if (data.channels.length === 0) return <Quiet>{t.channelsQuiet}</Quiet>;
  const max = Math.max(...data.channels.map((c) => c.joins));
  return (
    <Table>
      <THead>
        <TH>{t.channelsHead.channel}</TH>
        <TH align="right">{t.channelsHead.joins}</TH>
      </THead>
      <tbody>
        {data.channels.map((c) => (
          <TRow key={c.id} href={c.removed ? undefined : "/channels"}>
            <TD className="max-w-[300px]">
              <span className={cn("block truncate font-medium", c.removed && "font-normal text-muted-foreground")}>
                <bdi>{c.title}</bdi>
              </span>
              <span className="mt-0.5 block truncate text-[12px] text-muted-foreground">
                {c.username ? handle(c.username, lang) : c.removed ? t.notInGate : t.privateChannel}
                {showBot && c.botUsername ? ` · ${handle(c.botUsername, lang)}` : ""}
              </span>
              <Share value={c.joins} max={max} tone="bg-green" />
            </TD>
            <TD align="right" className="font-display tabular text-[17px]">
              {count(c.joins, lang)}
            </TD>
          </TRow>
        ))}
      </tbody>
    </Table>
  );
}

function CampaignsTable({ data }: { data: Statistics }) {
  const lang = useLang();
  const t = COPY[lang];
  if (data.campaigns.length === 0) return <Quiet>{t.campaignsQuiet(link)}</Quiet>;
  const head = t.campaignsHead;
  return (
    <Table>
      <THead>
        <TH>{head.campaign}</TH>
        <TH className="hidden md:table-cell">{head.status}</TH>
        <TH align="right">{head.joins}</TH>
        <TH align="right" className="hidden sm:table-cell">
          {head.stillIn}
        </TH>
        <TH align="right" className="hidden lg:table-cell">
          {head.day}
        </TH>
        <TH align="right" className="hidden lg:table-cell">
          {head.week}
        </TH>
        <TH align="right" className="hidden xl:table-cell">
          {head.whole}
        </TH>
        <TH align="right">{head.perJoin}</TH>
      </THead>
      <tbody>
        {data.campaigns.map((c) => (
          <TRow key={c.id} href={`/campaigns/${c.id}`}>
            <TD className="max-w-[170px] sm:max-w-[280px]">
              <span className="block truncate font-medium">
                <bdi>{c.name}</bdi>
              </span>
              <span className="mt-0.5 block truncate text-[12px] text-muted-foreground">{c.chatUsername ? handle(c.chatUsername, lang) : c.chatTitle}</span>
            </TD>
            <TD className="hidden md:table-cell">
              <Badge tone={statusTones[c.status]} dot={c.status === "running"}>
                {campaignStatusLabel(c.status, lang)}
              </Badge>
            </TD>
            <TD align="right" className="font-display tabular text-[17px]">
              {count(c.joins, lang)}
            </TD>
            <TD align="right" className="hidden tabular sm:table-cell">
              <Pct part={c.stillIn} whole={c.joins} />
            </TD>
            <TD align="right" className="hidden tabular text-muted-foreground lg:table-cell">
              <Pct part={c.stayed1} whole={c.joined1} empty={c.joins ? t.tooSoon : "—"} />
            </TD>
            <TD align="right" className="hidden tabular text-muted-foreground lg:table-cell">
              <Pct part={c.stayed7} whole={c.joined7} empty={c.joins ? t.tooSoon : "—"} />
            </TD>
            <TD align="right" className="hidden tabular text-muted-foreground xl:table-cell">
              {count(c.totalJoins, lang)}
            </TD>
            <TD align="right" className="tabular whitespace-nowrap">
              {c.costPerJoin === null ? <span className="text-subtle">{c.price === null ? t.noPrice : "—"}</span> : money(c.costPerJoin, c.currency, lang)}
            </TD>
          </TRow>
        ))}
      </tbody>
    </Table>
  );
}

function CardsTable({ data }: { data: Statistics }) {
  const lang = useLang();
  const t = COPY[lang];
  const shopCoin = useShopCoin();
  if (data.adShop.cards.length === 0) return <Quiet>{t.cardsQuiet(link)}</Quiet>;
  // The two coins don't add up, so the bars weigh payments.
  const max = Math.max(...data.adShop.cards.map((c) => c.payments));
  return (
    <Table>
      <THead>
        <TH>{t.cardsHead.card}</TH>
        <TH align="right" className="hidden sm:table-cell">
          {t.cardsHead.sold}
        </TH>
        <TH align="right" className="hidden sm:table-cell">
          {t.cardsHead.orders}
        </TH>
        <TH align="right">{t.cardsHead.received}</TH>
      </THead>
      <tbody>
        {data.adShop.cards.map((c) => (
          <TRow key={c.id ?? c.name}>
            <TD className="max-w-[280px]">
              <span className={cn("block truncate font-medium", !c.kind && "font-normal text-muted-foreground")}>
                <bdi>{c.name}</bdi>
              </span>
              <span className="mt-0.5 block text-[12px] text-muted-foreground">{c.kind ? kindLabel(c.kind, lang) : t.orderRemoved}</span>
              <Share value={c.payments} max={max} tone="bg-violet" />
            </TD>
            <TD align="right" className="hidden tabular sm:table-cell">
              {count(c.sold, lang)}
            </TD>
            <TD align="right" className="hidden tabular text-muted-foreground sm:table-cell">
              {count(c.orders, lang)}
            </TD>
            <TD align="right" className="font-display tabular text-[17px] whitespace-nowrap">
              {moneyCoins(c.revenue).length ? moneyText(c.revenue, shopCoin, lang) : "—"}
            </TD>
          </TRow>
        ))}
      </tbody>
    </Table>
  );
}

/* ── Ad shop occupancy: the places offered, and what holds them ─────────────────────────────────── */

function Occupancy({ data }: { data: Statistics }) {
  const lang = useLang();
  const t = COPY[lang];
  const { offered, sold, reserved, waiting } = data.adShop;
  if (offered === 0)
    return (
      <div className="grid gap-3">
        <div className="font-display text-[22px] leading-tight font-medium">{t.noSlots}</div>
        <p className="text-[13px] leading-relaxed text-muted-foreground">{t.noSlotsText(link)}</p>
      </div>
    );
  const taken = Math.min(offered, sold + reserved + waiting);
  const parts = [
    { label: t.parts.sold, value: sold, tone: "bg-green" },
    { label: t.parts.reserved, value: reserved, tone: "bg-violet" },
    { label: t.parts.waiting, value: waiting, tone: "bg-amber" },
    { label: t.parts.free, value: Math.max(0, offered - taken), tone: "bg-border-strong" },
  ];
  return (
    <div className="grid gap-5">
      <div className="flex items-baseline gap-2">
        <span className="font-display tabular text-[44px] leading-none font-medium">{digits(lang, `${percent(taken, offered) ?? 0}%`)}</span>
        <span className="text-[13px] text-muted-foreground">{t.taken(offered)}</span>
      </div>
      <div className="flex h-2.5 gap-[3px] overflow-hidden rounded-full" role="img" aria-label={parts.map((p) => `${p.label}: ${count(p.value, lang)}`).join(lang === "fa" ? "، " : ", ")}>
        {parts
          .filter((p) => p.value > 0)
          .map((p) => (
            <span key={p.label} className={cn("h-full first:rounded-s-full last:rounded-e-full", p.tone)} style={{ flexGrow: p.value }} />
          ))}
      </div>
      <ul className="grid gap-2 text-[13px]">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center gap-2.5">
            <span className={cn("size-2 rounded-full", p.tone)} />
            <span className="flex-1 text-muted-foreground">{p.label}</span>
            <span className="tabular">{count(p.value, lang)}</span>
          </li>
        ))}
      </ul>
      <p className="border-t border-border pt-4 text-[12.5px] leading-relaxed text-muted-foreground">{t.occupancyNote}</p>
    </div>
  );
}

function RollupNote({ data, timeZone }: { data: Statistics; timeZone: string }) {
  const lang = useLang();
  const t = COPY[lang];
  return (
    <p className="mt-4 flex items-center gap-2 text-[12px] text-muted-foreground">
      <BarChart3 className="size-3.5 text-subtle" />
      {data.rolledUpThrough ? t.rolledUp(clock(timeZone, new Date(data.rolledUpThrough), lang)) : t.live}
    </p>
  );
}

/** The page reads its range from the address, which needs a Suspense boundary while the page renders. */
export function StatisticsView() {
  return (
    <React.Suspense>
      <StatisticsPage />
    </React.Suspense>
  );
}
