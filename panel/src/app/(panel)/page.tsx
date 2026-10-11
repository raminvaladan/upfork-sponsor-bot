"use client";

import { AlertTriangle, ArrowRight, BarChart3, Bot, Check, Clapperboard, Database, Home, Inbox, Plus, RadioTower, Server, Settings2, Store, Undo2, Workflow } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { useLang } from "@/components/i18n/lang-provider";
import { ActivityChart } from "@/components/overview/activity-chart";
import { PageHeader, PageSection, SectionTitle } from "@/components/shell/page";
import { useSystemStatus } from "@/components/shell/system-status";
import { StatusDot } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CalendarChip, ProgressDashes, Stat } from "@/components/ui/data";
import { Corners, IconTile } from "@/components/ui/marks";
import { Reveal } from "@/components/ui/reveal";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip } from "@/components/ui/tooltip";
import { stateFills, stateLabel, useShopCoin } from "@/lib/ad-shop";
import { moneyStat } from "@/lib/payments";
import { useBotScope } from "@/lib/bot-scope";
import { useBots } from "@/lib/bots";
import { count, plural } from "@/lib/format";
import { digits, ltr, type Copy } from "@/lib/i18n";
import { useOverview, type Overview } from "@/lib/overview";
import { useMe } from "@/lib/session";
import { chipDay, clock, greeting, longDate, offsetLabel, partsIn } from "@/lib/time";
import { cn } from "@/lib/utils";

/** Hairlines between four stat cells laid out 2×2 on narrow screens and 4 across on wide ones. */
const statCell = ["border-e border-b xl:border-b-0", "border-b xl:border-e xl:border-b-0", "border-e", ""];

/** Re-renders every 30 seconds so clocks and greetings stay right. */
function useNow() {
  const [now, setNow] = React.useState(() => new Date());
  React.useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

type StepKey = "workspace" | "bot" | "content" | "channels" | "shop";

const steps: { key: StepKey; href: string; icon: typeof Home; phase: number }[] = [
  { key: "workspace", href: "/settings#workspace", icon: Home, phase: 1 },
  { key: "bot", href: "/bots?connect=1", icon: Bot, phase: 2 },
  { key: "content", href: "/content", icon: Clapperboard, phase: 3 },
  { key: "channels", href: "/channels", icon: RadioTower, phase: 4 },
  { key: "shop", href: "/ad-shop/rate-cards", icon: Store, phase: 6 },
];

/** Everything the page says, in both languages. Counts arrive as numbers; the words around them are each language's. */
const COPY: Copy<{
  steps: Record<StepKey, { title: string; text?: string }>;
  done: {
    workspace: (name: string, zone: string) => string;
    bot: (bots: string[]) => string;
    content: (n: number) => string;
    channels: (n: number) => string;
    shop: (cards: number, places: number) => string;
  };
  gettingStarted: string;
  firstBot: string;
  allSet: string;
  step: (n: number, of: number) => React.ReactNode;
  setupProgress: string;
  doneLabel: string;
  change: string;
  start: string;
  today: string;
  nothingScheduled: string;
  slots: (n: number, taken: number, places: number) => string;
  slotTip: (time: string, blocked: boolean, taken: number, capacity: number, state: string | null) => string;
  openCalendar: string;
  noSlots: [string, string, string];
  slotsHint: string;
  unreachable: string;
  database: string;
  down: string;
  ms: (n: number) => string;
  worker: string;
  online: string;
  notSeen: string;
  neverStarted: string;
  workspaceTime: string;
  system: string;
  emptyPanel: string;
  scoped: (username: string) => string;
  running: (bots: number, people: number | null) => string;
  hello: (greeting: string, name: string) => string;
  settings: string;
  connect: string;
  review: (n: number) => [string, string];
  runs: (n: number) => [string, string];
  refunds: (n: number) => [string, string];
  paused: (n: number) => [string, string];
  stats: {
    users: string;
    usersHint: (people: number, blocked: number) => string;
    usersEmpty: string;
    deliveries: string;
    deliveriesHint: (contents: number) => string;
    deliveriesEmpty: string;
    joins: string;
    joinsHint: (channels: number) => string;
    joinsEmpty: string;
    revenue: string;
    revenueHint: string;
  };
  newPeople: string;
  deliveries: string;
  peopleText: (username: string | null) => string;
  deliveriesText: (username: string | null) => string;
  chart: string;
  statistics: string;
  peopleUnit: [string, string];
  deliveryUnit: [string, string];
  noBots: string;
  nobodyNew: string;
  nothingOut: string;
  noBotsText: string;
  peopleEmpty: string;
  deliveriesEmpty: string;
}> = {
  en: {
    steps: {
      workspace: { title: "Create your workspace" },
      bot: { title: "Connect a bot", text: "Paste a token from @BotFather; the panel does the rest." },
      content: { title: "Add content", text: "Invite yourself as an uploader, then send your bot a file." },
      channels: { title: "Build the gate", text: "Add the channels visitors join before they get the file." },
      shop: { title: "Open the ad shop", text: "Rate cards, a booking calendar, and payments in USDT or TRX on TRON." },
    },
    done: {
      workspace: (name, zone) => `“${name}”, with times in ${zone}.`,
      bot: (bots) => (bots.length === 1 ? `@${bots[0]} is connected.` : `${bots.length} bots connected: ${bots.map((b) => `@${b}`).join(", ")}.`),
      content: (n) => `${plural(n, "piece", "pieces", "en")} of content so far.`,
      channels: (n) => `${plural(n, "channel", undefined, "en")} in the gate.`,
      shop: (cards, places) => `${plural(cards, "rate card", undefined, "en")} on sale, ${plural(places, "place", undefined, "en")} open in the next 30 days.`,
    },
    gettingStarted: "Getting started",
    firstBot: "Get your first bot earning",
    allSet: "All set",
    step: (n, of) => (
      <>
        <span className="font-medium text-foreground">Step {n}</span> of {of}
      </>
    ),
    setupProgress: "Setup progress",
    doneLabel: "Done",
    change: "Change",
    start: "Start",
    today: "Today",
    nothingScheduled: "Nothing scheduled",
    slots: (n, taken, places) => `${plural(n, "ad slot", undefined, "en")} · ${taken} of ${places} booked`,
    slotTip: (time, blocked, taken, capacity, state) =>
      `${time} · ${blocked ? "blocked" : `${taken} of ${capacity} booked`}${state ? ` · ${state.toLowerCase()}` : ""}`,
    openCalendar: "Open the calendar",
    noSlots: ["No ad slots today.", "The calendar", "puts them here as weekly patterns fill it."],
    slotsHint: "Hollow marks are free places, filled ones booked. Hover one for its time.",
    unreachable: "Unreachable",
    database: "Database",
    down: "Down",
    ms: (n) => `${n} ms`,
    worker: "Worker",
    online: "Online",
    notSeen: "Not seen lately",
    neverStarted: "Never started",
    workspaceTime: "Workspace time",
    system: "System",
    emptyPanel:
      "Nothing is running yet. Connect your first bot and this page fills with live numbers: visitors, sponsor joins, deliveries and ad revenue.",
    scoped: (username) => `Numbers for @${username}. Pick “All bots” in the top bar to see everything together.`,
    running: (bots, people) =>
      `${plural(bots, "bot", undefined, "en")} running${people !== null ? `, ${plural(people, "new person", "new people", "en")} today` : ""}. Content, sponsors and the ad shop add their numbers here as they arrive.`,
    hello: (greeting, name) => `${greeting}, ${name}`,
    settings: "Settings",
    connect: "Connect a bot",
    review: (n) => [n === 1 ? "An ad order waits for your review" : `${n} ad orders wait for your review`, `: ${n === 1 ? "its times are" : "their times are"} held until you decide.`],
    runs: (n) => [n === 1 ? "A paid ad can’t run" : `${n} paid ads can’t run`, ": its order’s page says why. Fix it within two hours, or its share is owed back."],
    refunds: (n) => [n === 1 ? "A refund is due" : `${n} refunds are due`, ": send it back from your wallet, then mark it refunded on the order."],
    paused: (n) => [n === 1 ? "A campaign is paused" : `${n} campaigns are paused`, ": a bot lost its admin rights in a sponsor’s channel."],
    stats: {
      users: "Bot users",
      usersHint: (people, blocked) => `${plural(people, "new person", "new people", "en")} today${blocked ? `, ${count(blocked, "en")} blocked` : ""}`,
      usersEmpty: "People who started your bots",
      deliveries: "Deliveries today",
      deliveriesHint: (contents) => `From ${plural(contents, "piece", "pieces", "en")} of content`,
      deliveriesEmpty: "Files handed out after the gate",
      joins: "Gate joins today",
      joinsHint: (channels) => `Into ${plural(channels, "channel", undefined, "en")} in the gate`,
      joinsEmpty: "Channel joins the gate brought",
      revenue: "Ad revenue, 30 days",
      revenueHint: "Paid orders from the ad shop",
    },
    newPeople: "New people",
    deliveries: "Deliveries",
    peopleText: (username) => `First visits per day over the last two weeks${username ? ` to @${username}` : ""}, in your workspace's time zone.`,
    deliveriesText: (username) => `Content handed out per day over the last two weeks${username ? ` by @${username}` : ""}, in your workspace's time zone.`,
    chart: "Chart",
    statistics: "Statistics",
    peopleUnit: ["new person", "new people"],
    deliveryUnit: ["delivery", "deliveries"],
    noBots: "No bots yet",
    nobodyNew: "Nobody new yet",
    nothingOut: "Nothing handed out yet",
    noBotsText: "Connect a bot and every first visit shows up here.",
    peopleEmpty: "The line climbs as people open your bots from channel posts.",
    deliveriesEmpty: "Every time a link hands out its files, it counts here.",
  },
  fa: {
    steps: {
      workspace: { title: "فضای کاری‌تان را بسازید" },
      bot: { title: "یک ربات وصل کنید", text: `توکنی از ${ltr("@BotFather")} بچسبانید؛ بقیه‌اش با پنل.` },
      content: { title: "محتوا اضافه کنید", text: "خودتان را آپلودکننده کنید، بعد برای ربات‌تان فایل بفرستید." },
      channels: { title: "قفل عضویت را بسازید", text: "کانال‌هایی را اضافه کنید که بازدیدکننده پیش از گرفتن فایل عضوشان می‌شود." },
      shop: { title: "فروشگاه تبلیغات را باز کنید", text: "تعرفه‌ها، تقویم رزرو و پرداخت با USDT یا TRX روی TRON." },
    },
    done: {
      workspace: (name, zone) => `«${name}»، به وقت ${ltr(zone)}.`,
      bot: (bots) =>
        bots.length === 1
          ? `${ltr(`@${bots[0]}`)} وصل است.`
          : `${count(bots.length, "fa")} ربات وصل است: ${bots.map((b) => ltr(`@${b}`)).join("، ")}.`,
      content: (n) => `${count(n, "fa")} محتوا تا الان.`,
      channels: (n) => `${count(n, "fa")} کانال در قفل عضویت.`,
      shop: (cards, places) => `${count(cards, "fa")} تعرفه در فروش، ${count(places, "fa")} جای خالی در 30 روز آینده.`,
    },
    gettingStarted: "شروع کار",
    firstBot: "اولین ربات‌تان را به درآمد برسانید",
    allSet: "همه‌چیز آماده است",
    step: (n, of) => (
      <>
        <span className="font-medium text-foreground">مرحلهٔ {digits("fa", n)}</span> از {digits("fa", of)}
      </>
    ),
    setupProgress: "پیشرفت راه‌اندازی",
    doneLabel: "انجام شد",
    change: "تغییر",
    start: "شروع",
    today: "امروز",
    nothingScheduled: "برنامه‌ای نیست",
    slots: (n, taken, places) => `${count(n, "fa")} جایگاه تبلیغ · ${count(taken, "fa")} از ${count(places, "fa")} رزرو شده`,
    slotTip: (time, blocked, taken, capacity, state) =>
      `${digits("fa", time)} · ${blocked ? "مسدود" : `${count(taken, "fa")} از ${count(capacity, "fa")} رزرو شده`}${state ? ` · ${state}` : ""}`,
    openCalendar: "باز کردن تقویم",
    noSlots: ["امروز جایگاه تبلیغی نیست.", "تقویم", "با پر شدن الگوهای هفتگی، آن‌ها را اینجا می‌گذارد."],
    slotsHint: "نشانه‌های توخالی جای خالی‌اند و پرها رزرو شده. نشانگر را رویشان ببرید تا ساعتشان را ببینید.",
    unreachable: "در دسترس نیست",
    database: "دیتابیس",
    down: "از کار افتاده",
    ms: (n) => `${count(n, "fa")} میلی‌ثانیه`,
    worker: "ورکر",
    online: "آنلاین",
    notSeen: "اخیراً دیده نشده",
    neverStarted: "هرگز اجرا نشده",
    workspaceTime: "ساعت فضای کاری",
    system: "سیستم",
    emptyPanel:
      "هنوز چیزی در حال اجرا نیست. اولین ربات‌تان را وصل کنید تا این صفحه با آمار زنده پر شود: بازدیدکننده‌ها، عضویت در اسپانسرها، تحویل‌ها و درآمد تبلیغات.",
    scoped: (username) => `آمار ${ltr(`@${username}`)}. برای دیدن همه با هم، «همهٔ ربات‌ها» را در نوار بالا انتخاب کنید.`,
    running: (bots, people) =>
      `${count(bots, "fa")} ربات فعال${people !== null ? `، ${count(people, "fa")} نفر جدید امروز` : ""}. محتوا، اسپانسرها و فروشگاه تبلیغات آمارشان را همین‌جا اضافه می‌کنند.`,
    hello: (greeting, name) => `${greeting}، ${name}`,
    settings: "تنظیمات",
    connect: "اتصال ربات",
    review: (n) => [n === 1 ? "یک سفارش تبلیغ منتظر بررسی شماست" : `${count(n, "fa")} سفارش تبلیغ منتظر بررسی شماست`, "؛ زمان‌هایش تا تصمیم شما نگه داشته می‌شود."],
    runs: (n) => [
      n === 1 ? "یک تبلیغ پرداخت‌شده نمی‌تواند اجرا شود" : `${count(n, "fa")} تبلیغ پرداخت‌شده نمی‌توانند اجرا شوند`,
      "؛ دلیلش در صفحهٔ سفارش آمده است. تا دو ساعت درستش کنید، وگرنه سهمش باید برگردانده شود.",
    ],
    refunds: (n) => [
      n === 1 ? "یک بازپرداخت مانده است" : `${count(n, "fa")} بازپرداخت مانده است`,
      "؛ آن را از کیف پولتان برگردانید، بعد در صفحهٔ سفارش علامت «بازپرداخت شد» بزنید.",
    ],
    paused: (n) => [n === 1 ? "یک کمپین متوقف شده است" : `${count(n, "fa")} کمپین متوقف شده‌اند`, "؛ یک ربات دسترسی ادمین خود را در کانال اسپانسر از دست داده است."],
    stats: {
      users: "کاربران ربات",
      usersHint: (people, blocked) => `${count(people, "fa")} نفر جدید امروز${blocked ? `، ${count(blocked, "fa")} مسدود` : ""}`,
      usersEmpty: "کسانی که ربات‌هایتان را استارت کرده‌اند",
      deliveries: "تحویل‌های امروز",
      deliveriesHint: (contents) => `از ${count(contents, "fa")} محتوا`,
      deliveriesEmpty: "فایل‌هایی که پس از قفل عضویت تحویل داده شده",
      joins: "عضویت‌های امروز از قفل",
      joinsHint: (channels) => `در ${count(channels, "fa")} کانال قفل عضویت`,
      joinsEmpty: "عضویت‌هایی که قفل عضویت آورده",
      revenue: "درآمد تبلیغات، 30 روز",
      revenueHint: "سفارش‌های پرداخت‌شدهٔ فروشگاه تبلیغات",
    },
    newPeople: "افراد جدید",
    deliveries: "تحویل‌ها",
    peopleText: (username) => `اولین بازدیدها در هر روز طی دو هفتهٔ اخیر${username ? ` در ${ltr(`@${username}`)}` : ""}، به وقت فضای کاری شما.`,
    deliveriesText: (username) => `محتوای تحویل‌شده در هر روز طی دو هفتهٔ اخیر${username ? ` توسط ${ltr(`@${username}`)}` : ""}، به وقت فضای کاری شما.`,
    chart: "نمودار",
    statistics: "آمار",
    peopleUnit: ["نفر جدید", "نفر جدید"],
    deliveryUnit: ["تحویل", "تحویل"],
    noBots: "هنوز رباتی نیست",
    nobodyNew: "هنوز کسی تازه نیامده",
    nothingOut: "هنوز چیزی تحویل داده نشده",
    noBotsText: "رباتی وصل کنید تا هر اولین بازدید اینجا دیده شود.",
    peopleEmpty: "با باز شدن ربات‌هایتان از پست‌های کانال، این خط بالا می‌رود.",
    deliveriesEmpty: "هر بار که لینکی فایل‌هایش را تحویل می‌دهد، اینجا شمرده می‌شود.",
  },
};

function GettingStarted({ workspace, timeZone, bots, contents, gateChannels, rateCards, openPlaces, canAct }: { workspace: string; timeZone: string; bots: string[]; contents: number; gateChannels: number; rateCards: number; openPlaces: number; canAct: boolean }) {
  const t = COPY[useLang()];
  // Steps unlock in order: each later one is done once its phase is built and used.
  const done = bots.length === 0 ? 1 : contents === 0 ? 2 : gateChannels === 0 ? 3 : rateCards === 0 || openPlaces === 0 ? 4 : 5;
  const doneText: Record<StepKey, string> = {
    workspace: t.done.workspace(workspace, timeZone),
    bot: t.done.bot(bots),
    content: t.done.content(contents),
    channels: t.done.channels(gateChannels),
    shop: t.done.shop(rateCards, openPlaces),
  };
  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-end justify-between gap-4 px-6 pt-6 sm:px-8">
        <div>
          <div className="font-mono text-xs tracking-wide text-subtle uppercase">{t.gettingStarted}</div>
          <h2 className="mt-2 font-display text-[28px] font-medium">{t.firstBot}</h2>
        </div>
        <div className="text-[13px] text-muted-foreground">
          {done >= steps.length ? <span className="font-medium text-green-text">{t.allSet}</span> : t.step(done + 1, steps.length)}
        </div>
      </div>
      <ProgressDashes total={12} done={Math.round((done / steps.length) * 12)} className="mx-6 mt-5 sm:mx-8" label={t.setupProgress} />
      <ol className="mt-5 divide-y divide-border border-t border-border">
        {steps.map((step, index) => {
          const state = index < done ? "done" : index === done ? "next" : "later";
          const Icon = step.icon;
          const words = t.steps[step.key];
          return (
            <li key={step.key} className={cn("flex items-center gap-4 px-6 py-4 sm:px-8", state === "later" && "opacity-70")}>
              <IconTile tone={state === "done" ? "green" : state === "next" ? "blue" : "neutral"}>
                <Icon />
              </IconTile>
              <div className="min-w-0 flex-1">
                <div className={cn("text-[14.5px] font-medium", state === "done" && "text-muted-foreground line-through decoration-border-strong")}>
                  {words.title}
                </div>
                <div className="mt-0.5 line-clamp-2 text-[13px] text-muted-foreground sm:truncate">
                  {state === "done" ? doneText[step.key] : (words.text ?? "")}
                </div>
              </div>
              {state === "done" && step.key === "workspace" && canAct ? (
                // The workspace's name and clock stay editable: Settings → Workspace.
                <span className="flex items-center gap-2">
                  <Button asChild variant="ghost" size="sm">
                    <Link href={step.href}>{t.change}</Link>
                  </Button>
                  <span className="grid size-7 place-items-center rounded-full bg-green-soft text-green-text" aria-label={t.doneLabel}>
                    <Check className="size-4" strokeWidth={2.5} />
                  </span>
                </span>
              ) : state === "done" ? (
                <span className="grid size-7 place-items-center rounded-full bg-green-soft text-green-text" aria-label={t.doneLabel}>
                  <Check className="size-4" strokeWidth={2.5} />
                </span>
              ) : state === "next" && canAct ? (
                <Button asChild variant="secondary" size="sm">
                  <Link href={step.href}>
                    {t.start} <ArrowRight />
                  </Link>
                </Button>
              ) : (
                <span className="font-mono text-[11px] text-subtle">P{step.phase}</span>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/**
 * Today as a 24-hour line with "now" on it, and today's ad slots along it: hollow while free, filled once booked. The
 * line runs left to right in either language, like a clock's numbers.
 */
function DayTrack({ timeZone, now, slots }: { timeZone: string; now: Date; slots: Overview["adToday"] }) {
  const lang = useLang();
  const t = COPY[lang];
  const { hour, minute } = partsIn(timeZone, now);
  const at = ((hour * 60 + minute) / 1440) * 100;
  const taken = slots.reduce((n, s) => n + s.taken, 0);
  const places = slots.reduce((n, s) => n + s.capacity, 0);
  return (
    <div className="mt-8">
      <div className="flex items-baseline justify-between">
        <span className="font-mono text-xs tracking-wide text-subtle uppercase">{t.today}</span>
        <span className="text-[12px] text-muted-foreground">{slots.length === 0 ? t.nothingScheduled : t.slots(slots.length, taken, places)}</span>
      </div>
      <div dir="ltr" className="relative mt-4 h-9">
        <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-border-strong" />
        <div className="absolute top-1/2 inset-s-0 h-[3px] -translate-y-1/2 rounded-full bg-blue/70" style={{ width: `${at}%` }} />
        {[0, 6, 12, 18, 24].map((h) => (
          <span key={h} className="absolute top-1/2 h-2 w-px -translate-y-1/2 bg-border-strong" style={{ left: `${(h / 24) * 100}%` }} />
        ))}
        <span
          className="absolute top-1/2 grid size-3 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-blue text-blue ring-4 ring-blue-soft"
          style={{ left: `${at}%` }}
        />
        {slots.map((slot) => {
          const p = partsIn(timeZone, new Date(slot.startsAt));
          const left = ((p.hour * 60 + p.minute) / 1440) * 100;
          const past = new Date(slot.startsAt) < now;
          const state = slot.states[0];
          const time = `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
          return (
            <Tooltip key={slot.startsAt} content={t.slotTip(time, slot.blocked, slot.taken, slot.capacity, state ? stateLabel(state, lang) : null)}>
              <Link
                href="/ad-shop/calendar"
                aria-label={t.openCalendar}
                className={cn(
                  "focus-ring absolute top-1/2 z-[1] h-4 w-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 transition-transform hover:scale-125",
                  slot.blocked ? "border-rose bg-rose-soft" : state ? cn("border-transparent", stateFills[state]) : "border-blue bg-card",
                  past && "opacity-45",
                )}
                style={{ left: `${left}%` }}
              />
            </Tooltip>
          );
        })}
      </div>
      <div dir="ltr" className="relative h-4 font-mono text-[10.5px] text-subtle">
        {["00", "06", "12", "18", "24"].map((label, i) => (
          <span key={label} className="absolute -translate-x-1/2 first:translate-x-0 last:-translate-x-full" style={{ left: `${i * 25}%` }}>
            {digits(lang, label)}
          </span>
        ))}
      </div>
      <p className="mt-3 text-[12.5px] leading-relaxed text-muted-foreground">
        {slots.length === 0 ? (
          <>
            {t.noSlots[0]}{" "}
            <Link href="/ad-shop/calendar" className="text-blue-text hover:underline">
              {t.noSlots[1]}
            </Link>{" "}
            {t.noSlots[2]}
          </>
        ) : (
          t.slotsHint
        )}
      </p>
    </div>
  );
}

function SystemCard({ timeZone, now, slots }: { timeZone: string; now: Date; slots: Overview["adToday"] }) {
  const lang = useLang();
  const t = COPY[lang];
  const { data, isError, isLoading } = useSystemStatus();
  const rows = [
    {
      key: "api",
      icon: Server,
      label: "API",
      ok: !isError,
      detail: isError ? t.unreachable : data ? `v${data.version} · ${data.role}` : "…",
    },
    {
      key: "database",
      icon: Database,
      label: t.database,
      ok: !!data?.database.ok,
      detail: data ? (data.database.ok ? t.ms(data.database.latencyMs ?? 0) : t.down) : "…",
    },
    {
      key: "worker",
      icon: Workflow,
      label: t.worker,
      ok: !!data?.worker.ok,
      detail: data ? (data.worker.ok ? t.online : data.worker.lastSeen ? t.notSeen : t.neverStarted) : "…",
    },
  ];

  return (
    <div className="flex h-full flex-col">
      <div className="px-6 pt-6 sm:px-8">
        <div className="font-mono text-xs tracking-wide text-subtle uppercase">{t.workspaceTime}</div>
        <div className="mt-2 flex items-end gap-3">
          <span className="font-display tabular text-[52px] leading-none font-medium">{clock(timeZone, now, lang)}</span>
          <span dir="ltr" className="mb-1.5 font-mono text-xs text-muted-foreground">
            {offsetLabel(timeZone, now)}
          </span>
        </div>
        <div dir="ltr" className="mt-2 truncate text-start text-[13px] text-muted-foreground rtl:text-end">
          {timeZone.replaceAll("_", " ")}
        </div>
        <DayTrack timeZone={timeZone} now={now} slots={slots} />
      </div>
      <div className="mt-auto border-t border-border">
        <div className="px-6 pt-5 pb-2 font-mono text-xs tracking-wide text-subtle uppercase sm:px-8">{t.system}</div>
        <ul className="px-6 pb-5 sm:px-8">
          {rows.map((row) => {
            const Icon = row.icon;
            return (
              <li key={row.key} className="flex items-center gap-3 py-2">
                <Icon className="size-4 text-subtle" />
                <span className="flex-1 text-[14px]">{row.label}</span>
                {isLoading ? (
                  <Skeleton className="h-3.5 w-20" />
                ) : (
                  <span className="flex items-center gap-2 font-mono text-[12px] text-muted-foreground">
                    {row.detail}
                    <StatusDot tone={row.ok ? "green" : row.key === "worker" ? "amber" : "rose"} pulse={row.ok} />
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

/** One of the banners over the numbers: something waiting on the owner, and where to deal with it. */
function Attention({ href, tone, icon, words }: { href: string; tone: "amber" | "rose" | "muted"; icon: React.ReactNode; words: [string, string] }) {
  return (
    <PageSection className="pb-0">
      <Link
        href={href}
        className={cn(
          "focus-ring flex items-center gap-3 rounded-xl border px-5 py-3.5 text-[13.5px] transition-colors",
          tone === "amber" && "border-amber/30 bg-amber-soft text-amber-text hover:border-amber/50",
          tone === "rose" && "border-rose/25 bg-rose-soft text-rose-text hover:border-rose/40",
          tone === "muted" && "border-border bg-muted hover:border-border-strong",
        )}
      >
        {icon}
        <span className="flex-1">
          <span className="font-medium">{words[0]}</span>
          <span className={cn(tone === "muted" && "text-muted-foreground")}>{words[1]}</span>
        </span>
        <ArrowRight className={cn("size-4", tone === "muted" && "text-muted-foreground")} />
      </Link>
    </PageSection>
  );
}

export default function OverviewPage() {
  const { data: me } = useMe();
  const now = useNow();
  const lang = useLang();
  const t = COPY[lang];
  const { botId } = useBotScope();
  const { data: list } = useBots();
  const { data: overview, isLoading } = useOverview(botId);
  const revenue30 = moneyStat(overview?.revenue30, useShopCoin(), lang);
  const [series, setSeries] = React.useState<"people" | "deliveries">("people");
  if (!me) return null;

  const staff = me.user.can.staff;
  const bots = list?.bots ?? [];
  const scoped = bots.find((b) => b.id === botId);
  const value = (n: number | undefined) => (isLoading || n === undefined ? "–" : count(n, lang));
  const description =
    bots.length === 0
      ? t.emptyPanel
      : scoped
        ? t.scoped(scoped.username)
        : t.running(overview?.activeBots ?? bots.length, overview ? overview.newToday : null);

  const { timeZone, name: workspace } = me.workspace;
  const today = chipDay(timeZone, now, lang);
  const firstName = me.user.name.split(/\s+/)[0];

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <CalendarChip weekday={today.weekday} day={today.day} tone="rose" className="w-10" />
            <span>
              {longDate(timeZone, now, lang)}
              <span className="mx-2 text-border-strong">·</span>
              <span className="font-mono text-[12px]">{clock(timeZone, now, lang)}</span>
            </span>
          </>
        }
        title={t.hello(greeting(timeZone, now, lang), firstName)}
        description={description}
        actions={
          <>
            <Button asChild variant="secondary">
              <Link href="/settings">
                <Settings2 /> {t.settings}
              </Link>
            </Button>
            {me.user.can.everything && (
              <Button asChild>
                <Link href="/bots?connect=1">
                  <Plus /> {t.connect}
                </Link>
              </Button>
            )}
          </>
        }
      />

      {staff && overview && overview.ordersInReview > 0 && (
        <Attention href="/ad-shop/orders" tone="amber" icon={<Inbox className="size-4 shrink-0" />} words={t.review(overview.ordersInReview)} />
      )}

      {staff && overview && overview.runsWaiting > 0 && (
        <Attention href="/ad-shop/orders" tone="rose" icon={<AlertTriangle className="size-4 shrink-0" />} words={t.runs(overview.runsWaiting)} />
      )}

      {staff && overview && overview.refundsDue > 0 && (
        <Attention
          href="/ad-shop/payments"
          tone="muted"
          icon={<Undo2 className="size-4 shrink-0 text-muted-foreground" />}
          words={t.refunds(overview.refundsDue)}
        />
      )}

      {staff && overview && overview.campaignsAttention > 0 && (
        <Attention href="/campaigns" tone="rose" icon={<AlertTriangle className="size-4 shrink-0" />} words={t.paused(overview.campaignsAttention)} />
      )}

      <PageSection className="pb-0">
        <div className="relative grid grid-cols-2 border border-border xl:grid-cols-4">
          <Corners />
          {[
            {
              label: t.stats.users,
              value: value(overview?.botUsers),
              hint: overview ? t.stats.usersHint(overview.newToday, overview.blocked) : t.stats.usersEmpty,
              tone: "neutral" as const,
            },
            {
              label: t.stats.deliveries,
              value: value(overview?.deliveriesToday),
              hint: overview ? t.stats.deliveriesHint(overview.contents) : t.stats.deliveriesEmpty,
              tone: "blue" as const,
            },
            {
              label: t.stats.joins,
              value: value(overview?.joinsToday),
              hint: overview ? t.stats.joinsHint(overview.gateChannels) : t.stats.joinsEmpty,
              tone: "green" as const,
            },
            {
              label: t.stats.revenue,
              value: revenue30.value,
              unit: revenue30.unit,
              also: revenue30.also,
              hint: t.stats.revenueHint,
              tone: "violet" as const,
            },
          ].map((stat, i) => (
            <Reveal key={i} delay={i * 0.06} className={cn("border-border px-5 py-7 sm:px-8", statCell[i])}>
              <Stat
                label={stat.label}
                tone={stat.tone}
                value={
                  <>
                    {stat.value}
                    {stat.unit && <span className="ms-1.5 inline-block font-sans text-sm font-normal tracking-normal text-muted-foreground">{stat.unit}</span>}
                  </>
                }
                hint={stat.hint}
                also={"also" in stat ? stat.also : undefined}
              />
            </Reveal>
          ))}
        </div>
      </PageSection>

      <PageSection className="pb-0">
        <div className="relative grid grid-cols-1 border border-border lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <Corners />
          <Reveal className="border-b border-border pb-2 lg:border-e lg:border-b-0">
            <GettingStarted
              workspace={workspace}
              timeZone={timeZone}
              bots={bots.map((b) => b.username)}
              contents={overview?.contents ?? 0}
              gateChannels={overview?.gateChannels ?? 0}
              rateCards={overview?.rateCards ?? 0}
              openPlaces={overview?.openPlaces ?? 0}
              canAct={me.user.can.everything}
            />
          </Reveal>
          <Reveal delay={0.08}>
            <SystemCard timeZone={timeZone} now={now} slots={overview?.adToday ?? []} />
          </Reveal>
        </div>
      </PageSection>

      <PageSection>
        <SectionTitle
          title={series === "people" ? t.newPeople : t.deliveries}
          description={series === "people" ? t.peopleText(scoped?.username ?? null) : t.deliveriesText(scoped?.username ?? null)}
          actions={
            <>
              <Segmented
                label={t.chart}
                size="sm"
                value={series}
                onChange={setSeries}
                options={[
                  { value: "people", label: t.newPeople },
                  { value: "deliveries", label: t.deliveries },
                ]}
              />
              <Button asChild size="sm" variant="ghost">
                <Link href="/statistics">
                  <BarChart3 /> {t.statistics}
                </Link>
              </Button>
            </>
          }
        />
        <div className="relative border border-border px-4 pt-6 pb-2 sm:px-6">
          <Corners />
          <ActivityChart
            key={series}
            series={(series === "people" ? overview?.newUsersByDay : overview?.deliveriesByDay) ?? []}
            unit={series === "people" ? t.peopleUnit : t.deliveryUnit}
            emptyTitle={bots.length === 0 ? t.noBots : series === "people" ? t.nobodyNew : t.nothingOut}
            emptyText={bots.length === 0 ? t.noBotsText : series === "people" ? t.peopleEmpty : t.deliveriesEmpty}
          />
        </div>
      </PageSection>
    </>
  );
}
