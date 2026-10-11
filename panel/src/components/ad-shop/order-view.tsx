"use client";

import { AlertTriangle, ArrowLeft, ArrowUpRight, Check, Clock3, Pencil, RotateCcw, Undo2, Wallet, X } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";
import { BotAvatar } from "@/components/bots/bot-avatar";
import { ChannelAvatar } from "@/components/channels/channel-avatar";
import { useLang } from "@/components/i18n/lang-provider";
import { PageHeader, PageSection } from "@/components/shell/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar, CalendarChip, EmptyState, ProgressDashes } from "@/components/ui/data";
import { Dialog, DialogClose, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Corners } from "@/components/ui/marks";
import { Skeleton } from "@/components/ui/skeleton";
import { api, ApiError, errorMessage } from "@/lib/api";
import { coinName, inCoin, kindLabel, stateLabel, stateTones, type PayCoin } from "@/lib/ad-shop";
import { clockLabel, dayKey, dayLabel, dayOf, formatDay, minutesOf, monthDay } from "@/lib/calendar";
import { copyText } from "@/lib/clipboard";
import { count } from "@/lib/format";
import { DIR, digits, ltr, type Copy, type Lang } from "@/lib/i18n";
import {
  orderStatusLabel,
  orderStatusTones,
  joinsBought,
  owesRefund,
  quickReasons,
  runStateLabel,
  runStateTones,
  statusLabel,
  useOrder,
  useOrderMutation,
  useSlotOptions,
  type OrderDetail,
  type RunRow,
} from "@/lib/orders";
import { exactIn, paidIn, paymentStateLabel, paymentStateTones, problemLabel, shortHash, usdtExact } from "@/lib/payments";
import { useMe } from "@/lib/session";
import { TelegramText } from "@/lib/telegram-html";
import { dateTime, fromNow } from "@/lib/time";
import { cn } from "@/lib/utils";
import { TimeLeft } from "./orders-view";

const tgVars = { "--tg-link": "var(--blue)", "--tg-accent": "var(--blue)", "--tg-accent-soft": "var(--blue-soft)" } as React.CSSProperties;

/** A run's line of small print: when it goes, how it went. */
type RunLine = (r: RunRow, at: { from: (iso: string) => string; clock: (iso: string) => string; date: (iso: string) => string; n: (value: number) => string }) => string;

const COPY: Copy<{
  gateCaption: (channel: string | null) => React.ReactNode;
  picture: string;
  notLoaded: (kind: "photo" | "video") => string;
  rejectTitle: (n: string) => string;
  rejectDescription: (name: string, paid: string | null) => string;
  rejected: (n: string) => string;
  reasonPassed: string;
  why: string;
  whyPlaceholder: string;
  cancel: string;
  rejectAndTell: string;
  changeTimes: string;
  changeTimesHint: string;
  noFreeTimes: string;
  placesLeft: (n: string) => string;
  timesChanged: string;
  oldFree: string;
  saveTimes: string;
  running: string;
  ran: (done: string, all: string) => string;
  runLine: Record<RunRow["kind"], RunLine>;
  waiting: string;
  openPost: string;
  itsCampaign: string;
  triedAgain: string;
  triedAgainHint: string;
  tryAgain: string;
  waitingNote: string;
  payment: string;
  network: (nile: boolean) => string;
  of: (total: string) => string;
  payBy: (when: string) => string;
  orOther: (amount: string, rate: string) => string;
  paidSoFar: string;
  payTo: (address: string) => string;
  copyPayTo: string;
  address: string;
  countedByHand: string;
  counted: (amount: string) => string;
  botTold: string;
  countIt: string;
  noPayment: (name: string) => string;
  refundDue: string;
  refunded: string;
  backTo: (address: string) => string;
  copyBackTo: string;
  theirAddress: string;
  markedRefunded: string;
  botToldName: (name: string) => string;
  refundHash: string;
  markRefunded: string;
  sendFirst: string;
  sentBack: (when: string | null) => string;
  pageTitle: (n: string) => string;
  notHere: string;
  backToOrders: string;
  orders: string;
  ordered: (name: string, slots: number, total: string, bot: string, ago: string | null) => string;
  reject: string;
  approved: (n: string) => string;
  approvedHint: (name: string) => string;
  approve: string;
  setUpToApprove: string;
  theAd: string;
  asItRuns: string;
  skipped: string;
  reviewBy: string;
  timeLeft: string;
  expires: string;
  setUpFirst: string;
  times: string;
  change: string;
  timesFreed: string;
  freed: string;
  advertiser: string;
  noUsername: string;
  id: (id: number) => string;
  orderedThrough: string;
  sent: string;
  rejectedOn: string;
  approvedOn: string;
  by: (name: string) => string;
}> = {
  en: {
    gateCaption: (channel) => (
      <>
        Their channel in your gate
        {channel ? (
          <>
            {" · "}
            <span className="font-mono">@{channel}</span>
          </>
        ) : null}
        . It runs as a campaign from its time, once paid.
      </>
    ),
    picture: "The ad’s picture",
    notLoaded: (kind) => `The ${kind} couldn’t be loaded from Telegram.`,
    rejectTitle: (n) => `Reject #${n}`,
    rejectDescription: (name, paid) => `The bot tells ${name} why, and the times they picked are free again.${paid ? ` The ${paid} they already paid is owed back.` : ""}`,
    rejected: (n) => `#${n} rejected`,
    reasonPassed: "The bot passed your reason on.",
    why: "Why",
    whyPlaceholder: "A sentence they’ll read in the bot.",
    cancel: "Cancel",
    rejectAndTell: "Reject and tell them",
    changeTimes: "Change the times",
    changeTimesHint: "Any future time of this card with room, inside the lead time or past the horizon too. The advertiser sees the new times when you approve.",
    noFreeTimes: "This card has no free times. Add some in the calendar.",
    placesLeft: (n) => `${n} left`,
    timesChanged: "Times changed",
    oldFree: "The old ones are free again.",
    saveTimes: "Save the times",
    running: "Running",
    ran: (done, all) => `${done}/${all} ran`,
    runLine: {
      channelPost: (r, at) =>
        r.state === "scheduled"
          ? `Goes up in ${r.chatTitle ?? "the channel"} ${at.from(r.startsAt)}`
          : r.state === "posting"
            ? "On its way to the channel"
            : r.state === "live"
              ? r.pinUntil && !r.unpinnedAt
                ? `Up and pinned until ${at.clock(r.pinUntil)}`
                : r.endsAt
                  ? `Up until ${at.date(r.endsAt)}`
                  : "Up for good"
              : r.state === "done"
                ? r.endsAt
                  ? `Was up ${at.date(r.startedAt ?? r.startsAt)} to ${at.date(r.endedAt ?? r.endsAt)}`
                  : "Went up, and stays"
                : "Couldn’t go up",
      gateSponsorship: (r, at) =>
        r.state === "scheduled"
          ? `Joins the gate ${at.from(r.startsAt)}`
          : r.state === "failed"
            ? "Couldn’t join the gate"
            : `${at.n(r.campaignJoins ?? 0)} joined${r.state === "live" ? " so far" : ""}`,
      broadcast: (r, at) =>
        r.state === "scheduled"
          ? `Goes out ${at.from(r.startsAt)}`
          : r.state === "failed"
            ? "Couldn’t go out"
            : `Reached ${at.n(r.reached ?? 0)} of ${at.n(r.audience ?? 0)}`,
    },
    waiting: "Waiting",
    openPost: "Open the post",
    itsCampaign: "Its campaign",
    triedAgain: "Tried again",
    triedAgainHint: "If it still can’t run, it says why.",
    tryAgain: "Try again",
    waitingNote: "A waiting time keeps trying for two hours (a sponsorship for a day), then fails, and its share is owed back.",
    payment: "Payment",
    network: (nile) => (nile ? "Nile testnet" : "TRON"),
    of: (total) => `of ${total}`,
    payBy: (when) => `Pay by ${when}`,
    orOther: (amount, rate) => `Or ${amount}, at 1 TRX = ${rate}, locked when it was approved`,
    paidSoFar: "Paid so far",
    payTo: (address) => `To ${address}`,
    copyPayTo: "Copy the address they pay",
    address: "Address",
    countedByHand: "Counted by hand",
    counted: (amount) => `${amount} counted`,
    botTold: "The bot told the advertiser.",
    countIt: "Count it",
    noPayment: (name) => `No payment yet. The bot sent ${name} the amount, the address and its QR code; they send back the transaction hash and it’s checked here.`,
    refundDue: "Refund due",
    refunded: "Refunded",
    backTo: (address) => `Back to ${address}`,
    copyBackTo: "Copy the address they paid from",
    theirAddress: "Their address",
    markedRefunded: "Marked refunded",
    botToldName: (name) => `The bot told ${name}.`,
    refundHash: "Optional: the refund’s transaction hash",
    markRefunded: "Mark refunded",
    sendFirst: "Send it from your wallet first; this only records it and tells them.",
    sentBack: (when) => `Sent back${when ? ` ${when}` : ""}.`,
    pageTitle: (n) => `#${n} · Orders · Sponsor Bot`,
    notHere: "That order isn’t here",
    backToOrders: "Back to orders",
    orders: "Orders",
    ordered: (name, slots, total, bot, ago) =>
      `${name} ordered ${slots === 1 ? "one time" : `${slots} times`} for ${total} through @${bot}${ago ? `, ${ago}` : ""}.`,
    reject: "Reject",
    approved: (n) => `#${n} approved`,
    approvedHint: (name) => `The bot sent ${name} the payment details. Their times stay held while they pay.`,
    approve: "Approve",
    setUpToApprove: "Set up payments to approve",
    theAd: "The ad",
    asItRuns: "as it will run",
    skipped: "Skipped",
    reviewBy: "Review by",
    timeLeft: "Time left to review",
    expires: "If nobody decides by then (or by its first time, if that’s sooner), the order expires and its times are freed. The bot tells the advertiser.",
    setUpFirst: "Approving sends the payment details, so set up payments first: your TRON address and a TronGrid key.",
    times: "Times",
    change: "Change",
    timesFreed: "Its times were freed.",
    freed: "Freed",
    advertiser: "Advertiser",
    noUsername: "No username",
    id: (id) => `id ${id}`,
    orderedThrough: "Ordered through",
    sent: "Sent",
    rejectedOn: "Rejected",
    approvedOn: "Approved",
    by: (name) => ` by ${name}`,
  },
  fa: {
    gateCaption: (channel) => (
      <>
        کانال آن‌ها در قفل عضویت شما
        {channel ? (
          <>
            {" · "}
            <span dir="ltr" className="font-mono">
              @{channel}
            </span>
          </>
        ) : null}
        . پس از پرداخت، از زمانش به‌صورت یک کمپین اجرا می‌شود.
      </>
    ),
    picture: "تصویر تبلیغ",
    notLoaded: (kind) => `${kind === "video" ? "ویدیو" : "عکس"} از تلگرام بارگذاری نشد.`,
    rejectTitle: (n) => `رد سفارش #${n}`,
    rejectDescription: (name, paid) =>
      `ربات دلیلش را به ${name} می‌گوید و زمان‌هایی که انتخاب کرده بود دوباره آزاد می‌شوند.${paid ? ` ${paid} که پرداخت کرده باید برگردانده شود.` : ""}`,
    rejected: (n) => `سفارش #${n} رد شد`,
    reasonPassed: "ربات دلیل شما را رساند.",
    why: "دلیل",
    whyPlaceholder: "جمله‌ای که در ربات می‌خوانند.",
    cancel: "انصراف",
    rejectAndTell: "رد کن و به او بگو",
    changeTimes: "تغییر زمان‌ها",
    changeTimesHint: "هر زمان آیندهٔ این تعرفه که جا دارد، حتی نزدیک‌تر از مهلت رزرو یا دورتر از بازهٔ رزرو. تبلیغ‌دهنده زمان‌های تازه را وقتی تأیید کنید می‌بیند.",
    noFreeTimes: "این تعرفه زمان آزادی ندارد. در تقویم چند زمان اضافه کنید.",
    placesLeft: (n) => `${n} جای آزاد`,
    timesChanged: "زمان‌ها تغییر کرد",
    oldFree: "زمان‌های قبلی دوباره آزادند.",
    saveTimes: "ذخیرهٔ زمان‌ها",
    running: "اجرا",
    ran: (done, all) => `${done}/${all} اجرا شد`,
    runLine: {
      channelPost: (r, at) =>
        r.state === "scheduled"
          ? `${at.from(r.startsAt)} در ${r.chatTitle ?? "کانال"} منتشر می‌شود`
          : r.state === "posting"
            ? "در راه کانال است"
            : r.state === "live"
              ? r.pinUntil && !r.unpinnedAt
                ? `منتشر و سنجاق‌شده تا ${at.clock(r.pinUntil)}`
                : r.endsAt
                  ? `منتشرشده تا ${at.date(r.endsAt)}`
                  : "برای همیشه منتشر شد"
              : r.state === "done"
                ? r.endsAt
                  ? `از ${at.date(r.startedAt ?? r.startsAt)} تا ${at.date(r.endedAt ?? r.endsAt)} منتشر بود`
                  : "منتشر شد و می‌ماند"
                : "منتشر نشد",
      gateSponsorship: (r, at) =>
        r.state === "scheduled"
          ? `${at.from(r.startsAt)} به قفل عضویت می‌پیوندد`
          : r.state === "failed"
            ? "به قفل عضویت نپیوست"
            : `${r.state === "live" ? "تا اینجا " : ""}${at.n(r.campaignJoins ?? 0)} نفر عضو شدند`,
      broadcast: (r, at) =>
        r.state === "scheduled"
          ? `${at.from(r.startsAt)} فرستاده می‌شود`
          : r.state === "failed"
            ? "فرستاده نشد"
            : `به ${at.n(r.reached ?? 0)} نفر از ${at.n(r.audience ?? 0)} نفر رسید`,
    },
    waiting: "در انتظار",
    openPost: "باز کردن پست",
    itsCampaign: "کمپین آن",
    triedAgain: "دوباره امتحان شد",
    triedAgainHint: "اگر باز هم اجرا نشود، دلیلش را می‌گوید.",
    tryAgain: "دوباره امتحان کنید",
    waitingNote: "زمانی که منتظر مانده دو ساعت (اسپانسری یک روز) دوباره تلاش می‌کند، بعد ناموفق می‌شود و سهمش باید برگردانده شود.",
    payment: "پرداخت",
    network: (nile) => (nile ? "شبکهٔ آزمایشی Nile" : "TRON"),
    of: (total) => `از ${total}`,
    payBy: (when) => `مهلت پرداخت: ${when}`,
    orOther: (amount, rate) => `یا ${amount}، با نرخ هر TRX = ${rate} که هنگام تأیید ثابت شد`,
    paidSoFar: "پرداخت تا اینجا",
    payTo: (address) => `به ${ltr(address)}`,
    copyPayTo: "کپی آدرسی که به آن پرداخت می‌کنند",
    address: "آدرس",
    countedByHand: "دستی حساب شد",
    counted: (amount) => `${amount} حساب شد`,
    botTold: "ربات به تبلیغ‌دهنده خبر داد.",
    countIt: "حسابش کن",
    noPayment: (name) => `هنوز پرداختی نیست. ربات مبلغ، آدرس و کد QR آن را برای ${name} فرستاده؛ او هش تراکنش را برمی‌گرداند و اینجا بررسی می‌شود.`,
    refundDue: "بازپرداخت مانده",
    refunded: "بازپرداخت‌شده",
    backTo: (address) => `برگشت به ${ltr(address)}`,
    copyBackTo: "کپی آدرسی که از آن پرداخت کرد",
    theirAddress: "آدرس او",
    markedRefunded: "بازپرداخت ثبت شد",
    botToldName: (name) => `ربات به ${name} خبر داد.`,
    refundHash: "اختیاری: هش تراکنش بازپرداخت",
    markRefunded: "ثبت بازپرداخت",
    sendFirst: "اول از کیف پول خودتان بفرستید؛ این فقط آن را ثبت می‌کند و به او خبر می‌دهد.",
    sentBack: (when) => `${when ? `${when} ` : ""}برگردانده شد.`,
    pageTitle: (n) => `#${n} · سفارش‌ها · Sponsor Bot`,
    notHere: "این سفارش اینجا نیست",
    backToOrders: "بازگشت به سفارش‌ها",
    orders: "سفارش‌ها",
    ordered: (name, slots, total, bot, ago) =>
      `${name} از طریق ${ltr(`@${bot}`)} ${slots === 1 ? "یک زمان" : `${count(slots, "fa")} زمان`} به مبلغ ${total} سفارش داد${ago ? `، ${ago}` : ""}.`,
    reject: "رد کردن",
    approved: (n) => `سفارش #${n} تأیید شد`,
    approvedHint: (name) => `ربات جزئیات پرداخت را برای ${name} فرستاد. زمان‌هایش تا پرداخت نگه داشته می‌شوند.`,
    approve: "تأیید",
    setUpToApprove: "برای تأیید، پرداخت را راه‌اندازی کنید",
    theAd: "تبلیغ",
    asItRuns: "همان‌طور که اجرا می‌شود",
    skipped: "بی‌پاسخ",
    reviewBy: "مهلت بررسی",
    timeLeft: "زمان باقی‌مانده برای بررسی",
    expires: "اگر تا آن موقع (یا تا اولین زمانش، اگر زودتر باشد) کسی تصمیم نگیرد، سفارش منقضی می‌شود و زمان‌هایش آزاد می‌شوند. ربات به تبلیغ‌دهنده خبر می‌دهد.",
    setUpFirst: "تأیید، جزئیات پرداخت را می‌فرستد؛ پس اول پرداخت را راه‌اندازی کنید: آدرس TRON شما و یک کلید TronGrid.",
    times: "زمان‌ها",
    change: "تغییر",
    timesFreed: "زمان‌هایش آزاد شدند.",
    freed: "آزادشده",
    advertiser: "تبلیغ‌دهنده",
    noUsername: "بدون نام کاربری",
    id: (id) => `شناسه ${id}`,
    orderedThrough: "سفارش از طریق",
    sent: "ارسال",
    rejectedOn: "رد شد",
    approvedOn: "تأیید شد",
    by: (name) => ` توسط ${name}`,
  },
};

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
 * button; for a sponsorship, the gate with their channel's Join button. Laid out like Telegram in either language (the
 * bot's message on the left), each text in its own direction; only the caption under it is the panel's.
 */
function AdPreview({ detail }: { detail: OrderDetail }) {
  const lang = useLang();
  const t = COPY[lang];
  const { order } = detail;
  const [failed, setFailed] = React.useState(false);
  if (order.kind === "gateSponsorship")
    return (
      <div dir="ltr" style={tgVars} className="grid max-w-[460px] gap-1.5">
        <div className="rounded-2xl rounded-es-md border border-border bg-card px-4 py-3 text-[14px] leading-relaxed whitespace-pre-wrap shadow-soft">
          <div dir="auto">
            <TelegramText template={detail.gateHtml} values={{}} />
          </div>
        </div>
        <a
          href={detail.channelUsername ? `https://t.me/${detail.channelUsername}` : undefined}
          target="_blank"
          rel="noreferrer"
          className="relative flex h-10 items-center justify-center rounded-lg bg-foreground/[0.07] px-8 text-[13.5px] font-medium dark:bg-white/[0.09]"
        >
          <bdi>{detail.joinButton}</bdi>
          {detail.channelUsername && <ArrowUpRight className="absolute top-1.5 inset-e-1.5 size-3.5 opacity-60" />}
        </a>
        <p dir={DIR[lang]} className="mt-2 text-[12.5px] text-muted-foreground">
          {t.gateCaption(detail.channelUsername)}
        </p>
      </div>
    );

  return (
    <div dir="ltr" style={tgVars} className="grid max-w-[460px] gap-1.5">
      <div className="overflow-hidden rounded-2xl rounded-es-md border border-border bg-card shadow-soft">
        {order.hasPreview && !failed ? (
          <div className="relative bg-muted">
            {/* eslint-disable-next-line @next/next/no-img-element -- served by our API with the session cookie */}
            <img src={`/api/ad-shop/orders/${order.id}/media`} alt={t.picture} onError={() => setFailed(true)} className="max-h-[420px] w-full object-cover" />
            {order.mediaKind === "video" && (
              <span className="absolute inset-0 grid place-items-center">
                <span className="grid size-14 place-items-center rounded-full bg-black/55 text-[20px] text-white backdrop-blur-sm">▶</span>
              </span>
            )}
          </div>
        ) : order.mediaKind ? (
          <div dir={DIR[lang]} className="grid h-40 place-items-center bg-muted text-[13px] text-muted-foreground">
            {t.notLoaded(order.mediaKind)}
          </div>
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
          <bdi>{detail.linkButton}</bdi>
          <ArrowUpRight className="absolute top-1.5 inset-e-1.5 size-3.5 opacity-60" />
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
  const lang = useLang();
  const t = COPY[lang];
  const [reason, setReason] = React.useState("");
  const reject = useOrderMutation<string>((text) => api<OrderDetail>(`/ad-shop/orders/${detail.order.id}/reject`, { method: "POST", body: { reason: text } }));
  const fields = reject.error instanceof ApiError ? reject.error.fields : {};
  const number = digits(lang, detail.order.number);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={t.rejectTitle(number)}
        description={t.rejectDescription(detail.order.name, detail.order.paid > 0 ? exactIn(detail.order.paid, detail.order.coin, lang) : null)}
      >
        <form
          id="reject-form"
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            reject.mutate(reason, {
              onSuccess: () => {
                toast.success(t.rejected(number), { description: t.reasonPassed });
                onOpenChange(false);
              },
            });
          }}
        >
          <Field label={t.why} error={fields.reason} aside={<span className="font-mono">{digits(lang, `${reason.trim().length}/500`)}</span>}>
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} autoFocus className="min-h-28" placeholder={t.whyPlaceholder} />
          </Field>
          <div className="grid gap-1.5">
            {quickReasons(lang).map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => setReason(q)}
                aria-pressed={reason === q}
                className={cn(
                  "focus-ring rounded-lg border px-3 py-2 text-start text-[12.5px] transition-colors",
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
            <Button variant="ghost">{t.cancel}</Button>
          </DialogClose>
          <Button type="submit" form="reject-form" variant="danger" loading={reject.isPending} disabled={!reason.trim()}>
            {t.rejectAndTell}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** "2 × 15 USDT" (times × price), "3 × 30 TRX" (blocks × price), read left to right in either language, like the sum it is. */
function Times({ n, price, coin, blocks = 1, lang }: { n: number; price: number; coin: PayCoin; blocks?: number; lang: Lang }) {
  const factors = [...(n > 1 || blocks <= 1 ? [n] : []), ...(blocks > 1 ? [blocks] : [])].map((f) => digits(lang, f));
  return <span dir="ltr">{`${factors.join(" × ")} × ${inCoin(price, coin, lang)}`}</span>;
}

/** Moves the order to other times of its card: every future time with room, day by day; the ones it holds are ticked. */
function TimesDialog({ open, onOpenChange, detail, timeZone }: { open: boolean; onOpenChange: (open: boolean) => void; detail: OrderDetail; timeZone: string }) {
  const lang = useLang();
  const t = COPY[lang];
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
      <DialogContent wide title={t.changeTimes} description={t.changeTimesHint}>
        <div className="-mx-6 grid max-h-[56vh] grid-cols-[minmax(0,1fr)] gap-4 overflow-y-auto px-6 pb-1">
          {isLoading || !options ? (
            <Skeleton className="h-40" />
          ) : options.length === 0 ? (
            <p className="text-[13px] text-muted-foreground">{t.noFreeTimes}</p>
          ) : (
            [...days.entries()].map(([k, slots]) => {
              const day = dayOf(slots[0].startsAt, timeZone);
              return (
                <div key={k} className="grid gap-2">
                  <div className="text-[12.5px] font-medium">{dayLabel(day, lang)}</div>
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
                          {clockLabel(minutesOf(o.startsAt, timeZone), lang)}
                          {!o.held && o.capacity > 1 && (
                            <span className={cn("text-[10.5px]", on ? "opacity-70" : "text-subtle")}>{t.placesLeft(digits(lang, o.capacity - o.taken))}</span>
                          )}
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
          <span className="me-auto text-[13px] text-muted-foreground">
            <Times n={chosen.length} price={detail.order.price} coin={detail.order.coin} blocks={detail.order.blocks} lang={lang} /> ={" "}
            <span className="font-medium text-foreground">{inCoin(chosen.length * detail.order.price * detail.order.blocks, detail.order.coin, lang)}</span>
          </span>
          <DialogClose asChild>
            <Button variant="ghost">{t.cancel}</Button>
          </DialogClose>
          <Button
            loading={save.isPending}
            disabled={chosen.length === 0}
            onClick={() =>
              save.mutate(chosen, {
                onSuccess: () => {
                  toast.success(t.timesChanged, { description: t.oldFree });
                  onOpenChange(false);
                },
              })
            }
          >
            {t.saveTimes}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Each booked time as it runs: going up, up, pinned, down; in the gate with its joins; sent to how many. */
function RunsCell({ detail, timeZone, now, canManage }: { detail: OrderDetail; timeZone: string; now: number; canManage: boolean }) {
  const lang = useLang();
  const t = COPY[lang];
  const retry = useOrderMutation<string>((runId) => api<OrderDetail>(`/ad-shop/orders/${detail.order.id}/runs/${runId}/retry`, { method: "POST" }));
  const at = {
    from: (iso: string) => fromNow(iso, now, lang),
    clock: (iso: string) => clockLabel(minutesOf(iso, timeZone), lang),
    date: (iso: string) => dateTime(iso, timeZone, lang),
    n: (value: number) => count(value, lang),
  };
  return (
    <Cell
      title={t.running}
      aside={<span className="font-mono text-[11px] text-subtle">{t.ran(digits(lang, detail.runs.filter((r) => r.state === "done").length), digits(lang, detail.runs.length))}</span>}
    >
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-3">
        {detail.runs.map((r) => {
          const day = dayOf(r.startsAt, timeZone);
          const waiting = r.state === "scheduled" && new Date(r.startsAt).getTime() <= now;
          return (
            <li key={r.id} className="grid grid-cols-[minmax(0,1fr)] gap-2">
              <div className="flex items-center gap-3">
                <CalendarChip
                  weekday={formatDay(day, { weekday: "short" }, lang)}
                  day={digits(lang, monthDay(day, lang))}
                  tone={r.state === "failed" ? "rose" : r.state === "live" ? "green" : "neutral"}
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-medium">
                    {dayLabel(day, lang)} · <span className="font-mono text-[13px]">{clockLabel(minutesOf(r.startsAt, timeZone), lang)}</span>
                  </span>
                  <span className="block truncate text-[12.5px] text-muted-foreground">{t.runLine[r.kind](r, at)}</span>
                </span>
                <Badge tone={waiting ? "amber" : runStateTones[r.state]} dot={r.state === "live"} pulse={r.state === "live" || r.state === "posting"}>
                  {waiting ? t.waiting : runStateLabel(r.state, lang)}
                </Badge>
              </div>
              {(r.link || r.campaignId) && (
                <div className="flex flex-wrap gap-x-4 gap-y-1 ps-[52px] text-[12.5px]">
                  {r.link && r.state !== "done" && (
                    <a href={r.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-blue-text hover:underline">
                      {t.openPost} <ArrowUpRight className="size-3" />
                    </a>
                  )}
                  {r.campaignId && (
                    <Link href={`/campaigns/${r.campaignId}`} className="inline-flex items-center gap-1 text-blue-text hover:underline">
                      {t.itsCampaign} <ArrowUpRight className="size-3" />
                    </Link>
                  )}
                </div>
              )}
              {r.problem && (
                <div className={cn("ms-[52px] flex flex-wrap items-center gap-3 rounded-lg px-3 py-2 text-[12.5px]", r.state === "failed" ? "bg-rose-soft text-rose-text" : "bg-amber-soft text-amber-text")}>
                  <AlertTriangle className="size-3.5 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <bdi>{r.problem}</bdi>
                  </span>
                  {r.canRetry && canManage && (
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={retry.isPending && retry.variables === r.id}
                      onClick={() => retry.mutate(r.id, { onSuccess: () => toast.success(t.triedAgain, { description: t.triedAgainHint }), onError: (e) => toast.error(errorMessage(e)) })}
                    >
                      <RotateCcw /> {t.tryAgain}
                    </Button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {detail.runs.some((r) => r.state === "scheduled" && r.problem) && <p className="mt-4 text-[12.5px] text-muted-foreground">{t.waitingNote}</p>}
    </Cell>
  );
}

/** What's been paid, what's left, by when, and every transaction they sent with what TRON said about it. */
function PaymentCell({ detail, timeZone, now, canManage }: { detail: OrderDetail; timeZone: string; now: number; canManage: boolean }) {
  const lang = useLang();
  const t = COPY[lang];
  const { order } = detail;
  const credit = useOrderMutation<string>((paymentId) => api<OrderDetail>(`/ad-shop/orders/${order.id}/payments/${paymentId}/credit`, { method: "POST" }));
  const waiting = order.status === "payment";
  const share = order.total > 0 ? Math.min(1, order.paid / order.total) : 0;
  return (
    <Cell
      title={t.payment}
      aside={
        detail.payTo ? (
          <span className="font-mono text-[11px] text-subtle">
            {t.network(detail.network === "nile")} · {order.trxRate ? "USDT · TRX" : coinName(order.coin)}
          </span>
        ) : undefined
      }
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="font-display tabular text-[30px] leading-none font-medium">
            {exactIn(order.paid, order.coin, lang).replace(` ${coinName(order.coin)}`, "")}
            <span className="ms-1.5 inline-block font-sans text-sm font-normal text-muted-foreground">{t.of(exactIn(order.total, order.coin, lang))}</span>
          </div>
          {waiting && order.payBy && (
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-muted-foreground">
              <span>{t.payBy(dateTime(order.payBy, timeZone, lang))}</span>
              <TimeLeft reviewBy={order.payBy} now={now} />
            </div>
          )}
          {waiting && order.dueOther && order.trxRate && (
            <div className="mt-1 text-[12.5px] text-muted-foreground">
              {t.orOther(exactIn(order.dueOther, order.coin === "trx" ? "usdt" : "trx", lang), usdtExact(order.trxRate, lang))}
            </div>
          )}
        </div>
        <Wallet className="size-5 text-subtle" />
      </div>
      <ProgressDashes total={16} done={Math.round(share * 16)} className="mt-4" label={t.paidSoFar} />
      {detail.payTo && (
        <button
          type="button"
          onClick={() => copyText(detail.payTo!, t.address)}
          className="focus-ring mt-3 block max-w-full truncate rounded font-mono text-[11.5px] text-muted-foreground hover:text-foreground"
          title={t.copyPayTo}
        >
          {t.payTo(detail.payTo)}
        </button>
      )}

      {detail.payments.length > 0 ? (
        <ul className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-2.5 border-t border-border pt-4">
          {detail.payments.map((p) => (
            <li key={p.id} className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
              <div className="flex items-center gap-3">
                <a href={p.url} target="_blank" rel="noreferrer" className="inline-flex min-w-0 items-center gap-1 font-mono text-[12.5px] hover:text-blue-text" title={p.txid}>
                  <span dir="ltr">{shortHash(p.txid, 8, 6)}</span> <ArrowUpRight className="size-3 shrink-0 text-subtle" />
                </a>
                <span className={cn("ms-auto font-mono text-[12.5px] whitespace-nowrap", p.state !== "credited" && "text-muted-foreground")}>
                  {p.coinAmount > 0 ? paidIn(p, lang) : "—"}
                  {p.coin === "trx" && p.amount > 0 && <span className="ms-1.5 font-sans text-[11.5px] text-muted-foreground">≈ {usdtExact(p.amount, lang)}</span>}
                </span>
                <Badge tone={paymentStateTones[p.state]} dot pulse={p.state === "checking"}>
                  {paymentStateLabel(p.state, lang)}
                </Badge>
              </div>
              {(p.problem || p.note || p.byHand) && (
                <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground">
                  <span>{p.problem ? problemLabel(p.problem, lang) : p.byHand ? t.countedByHand : <bdi>{p.note}</bdi>}</span>
                  {p.problem === "wrongAddress" && p.toAddress && (
                    <span className="font-mono text-[11px]">
                      {lang === "fa" ? "←" : "→"} <span dir="ltr">{shortHash(p.toAddress, 6, 6)}</span>
                    </span>
                  )}
                  {p.problem === "tooEarly" && waiting && canManage && p.amount > 0 && (
                    <Button
                      size="sm"
                      variant="secondary"
                      className="ms-auto h-7"
                      loading={credit.isPending && credit.variables === p.id}
                      onClick={() =>
                        credit.mutate(p.id, {
                          onSuccess: () => toast.success(t.counted(paidIn(p, lang)), { description: t.botTold }),
                          onError: (e) => toast.error(errorMessage(e)),
                        })
                      }
                    >
                      <Check /> {t.countIt}
                    </Button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        waiting && <p className="mt-4 text-[12.5px] leading-relaxed text-muted-foreground">{t.noPayment(order.name)}</p>
      )}
    </Cell>
  );
}

/** Money owed back: how much, where it goes, and one click to mark it sent (a note, like its hash, is optional). */
function RefundCell({ detail, timeZone }: { detail: OrderDetail; timeZone: string }) {
  const lang = useLang();
  const t = COPY[lang];
  const { order } = detail;
  const [note, setNote] = React.useState("");
  const mark = useOrderMutation<string>((text) => api<OrderDetail>(`/ad-shop/orders/${order.id}/refunded`, { method: "POST", body: { note: text || null } }));
  const sender = detail.payments.find((p) => p.fromAddress && (p.state === "credited" || p.problem === "closed"))?.fromAddress;
  const owed = owesRefund(order);
  return (
    <Cell title={owed ? t.refundDue : t.refunded}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className={cn("font-display tabular text-[30px] leading-none font-medium", owed && "text-rose-text")}>
          {exactIn(order.refundDue ?? 0, order.coin, lang).replace(` ${coinName(order.coin)}`, "")}
          <span className="ms-1.5 inline-block font-sans text-sm font-normal text-muted-foreground">{coinName(order.coin)}</span>
        </div>
        <Undo2 className="size-5 text-subtle" />
      </div>
      {sender && (
        <button
          type="button"
          onClick={() => copyText(sender, t.theirAddress)}
          className="focus-ring mt-3 block max-w-full truncate rounded font-mono text-[11.5px] text-muted-foreground hover:text-foreground"
          title={t.copyBackTo}
        >
          {t.backTo(sender)}
        </button>
      )}
      {owed ? (
        <form
          className="mt-4 grid gap-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            mark.mutate(note.trim(), {
              onSuccess: () => toast.success(t.markedRefunded, { description: t.botToldName(order.name) }),
              onError: (err) => toast.error(errorMessage(err)),
            });
          }}
        >
          <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder={t.refundHash} className={cn("font-mono text-[12.5px]", lang === "fa" && "placeholder:font-sans")} />
          <Button type="submit" variant="secondary" loading={mark.isPending} className="justify-self-start">
            <Check /> {t.markRefunded}
          </Button>
          <p className="text-[12px] text-muted-foreground">{t.sendFirst}</p>
        </form>
      ) : (
        <p className="mt-3 text-[12.5px] text-muted-foreground">
          {t.sentBack(order.refundedAt ? dateTime(order.refundedAt, timeZone, lang) : null)}
          {detail.refundNote && (
            <span dir="auto" className="mt-1 block font-mono text-[11.5px] [overflow-wrap:anywhere]">
              {detail.refundNote}
            </span>
          )}
        </p>
      )}
    </Cell>
  );
}

export function OrderView({ id }: { id: string }) {
  const lang = useLang();
  const t = COPY[lang];
  const { data: me } = useMe();
  const { data: detail, isLoading, error } = useOrder(id);
  const [rejecting, setRejecting] = React.useState(false);
  const [moving, setMoving] = React.useState(false);
  const approve = useOrderMutation<void>(() => api<OrderDetail>(`/ad-shop/orders/${id}/approve`, { method: "POST" }));
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  React.useEffect(() => {
    if (detail) document.title = COPY[lang].pageTitle(digits(lang, detail.order.number));
  }, [detail, lang]);

  const timeZone = me?.workspace.timeZone ?? "UTC";
  const canManage = !!me?.user.can.operate;

  if (error)
    return (
      <PageSection>
        <EmptyState
          icon={<X />}
          title={t.notHere}
          description={errorMessage(error)}
          action={
            <Button asChild variant="secondary">
              <Link href="/ad-shop/orders">{t.backToOrders}</Link>
            </Button>
          }
        />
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
  const number = digits(lang, order.number);
  const inReview = order.status === "review";
  const total = new Date(order.reviewBy ?? 0).getTime() - new Date(order.submittedAt ?? 0).getTime();
  const left = new Date(order.reviewBy ?? 0).getTime() - now;
  const share = total > 0 ? Math.max(0, Math.min(1, left / total)) : 0;
  const showPayment = order.status === "payment" || order.paid > 0 || detail.payments.length > 0;
  const showRefund = (order.refundDue ?? 0) > 0;

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <Link href="/ad-shop/orders" className="inline-flex items-center gap-1 hover:text-foreground">
              <ArrowLeft className="size-3.5" /> {t.orders}
            </Link>
            <span className="text-border-strong">/</span>
            <span className="font-mono">#{number}</span>
            <Badge tone={orderStatusTones[order.status]} dot>
              {statusLabel(order, lang)}
            </Badge>
            {owesRefund(order) && <Badge tone="rose">{t.refundDue}</Badge>}
          </>
        }
        title={joinsBought(order, lang) ? `${order.cardName} · ${joinsBought(order, lang)}` : order.cardName}
        description={t.ordered(order.name, order.slotCount, inCoin(order.total, order.coin, lang), order.botUsername, order.submittedAt ? fromNow(order.submittedAt, now, lang) : null)}
        actions={
          canManage && (inReview || order.status === "payment") ? (
            <>
              <Button variant="danger-ghost" onClick={() => setRejecting(true)}>
                <X /> {t.reject}
              </Button>
              {inReview && (
                <>
                  <Button variant="secondary" onClick={() => setMoving(true)}>
                    <Pencil /> {t.changeTimes}
                  </Button>
                  {detail.paymentsReady ? (
                    <Button
                      variant="blue"
                      loading={approve.isPending}
                      onClick={() =>
                        approve.mutate(undefined, {
                          onSuccess: () => toast.success(t.approved(number), { description: t.approvedHint(order.name) }),
                          onError: (e) => toast.error(errorMessage(e)),
                        })
                      }
                    >
                      <Check /> {t.approve}
                    </Button>
                  ) : (
                    <Button asChild variant="blue">
                      <Link href="/ad-shop/payments">
                        <Wallet /> {t.setUpToApprove}
                      </Link>
                    </Button>
                  )}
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
            <Cell title={t.theAd} aside={<Badge tone="outline">{kindLabel(order.kind, lang)}</Badge>}>
              <div className="rounded-2xl bg-[radial-gradient(var(--border)_1px,transparent_1px)] [background-size:14px_14px] p-4 sm:p-6">
                <div className="mb-3 flex items-center gap-2.5">
                  {detail.postChannelTitle ? (
                    <ChannelAvatar channel={{ id: detail.postChannelId ?? undefined, title: detail.postChannelTitle, hasPhoto: detail.postChannelHasPhoto }} size={28} />
                  ) : (
                    <BotAvatar bot={{ id: order.botId, name: detail.botName, username: order.botUsername, hasPhoto: detail.botHasPhoto }} size={28} />
                  )}
                  <span className="text-[13px] font-medium">
                    <bdi>{detail.postChannelTitle ?? detail.botName}</bdi>
                  </span>
                  <span className="font-mono text-[11px] text-subtle">{t.asItRuns}</span>
                </div>
                <AdPreview detail={detail} />
              </div>
              {detail.answers.length > 0 && (
                <dl className="mt-6 grid gap-4 border-t border-border pt-5">
                  {detail.answers.map((a) => (
                    <div key={a.id}>
                      <dt dir="auto" className="text-[12.5px] text-muted-foreground">
                        {a.label}
                      </dt>
                      <dd dir="auto" className={cn("mt-1 text-[14px] whitespace-pre-wrap", !a.answer && "text-subtle")}>
                        {a.answer ?? t.skipped}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </Cell>
            <div className="flex flex-col gap-px bg-border [&>*:last-child]:flex-1">
              {inReview && order.reviewBy && (
                <Cell title={t.reviewBy}>
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <div className="font-display text-[30px] leading-none font-medium">{dateTime(order.reviewBy, timeZone, lang)}</div>
                      <div className="mt-2">
                        <TimeLeft reviewBy={order.reviewBy} now={now} />
                      </div>
                    </div>
                    <Clock3 className="size-5 text-subtle" />
                  </div>
                  <ProgressDashes total={16} done={Math.round(share * 16)} className="mt-4" label={t.timeLeft} />
                  <p className="mt-3 text-[12.5px] text-muted-foreground">{detail.paymentsReady ? t.expires : t.setUpFirst}</p>
                </Cell>
              )}

              {showRefund && <RefundCell detail={detail} timeZone={timeZone} />}
              {showPayment && <PaymentCell detail={detail} timeZone={timeZone} now={now} canManage={canManage} />}
              {detail.runs.length > 0 && <RunsCell detail={detail} timeZone={timeZone} now={now} canManage={canManage} />}

              <Cell
                title={t.times}
                aside={
                  canManage && inReview ? (
                    <Button size="sm" variant="ghost" onClick={() => setMoving(true)}>
                      <Pencil /> {t.change}
                    </Button>
                  ) : undefined
                }
              >
                {detail.slots.length === 0 && <p className="text-[13px] text-muted-foreground">{t.timesFreed}</p>}
                <ul className="grid gap-2">
                  {detail.slots.map((s) => {
                    const day = dayOf(s.startsAt, timeZone);
                    return (
                      <li key={s.slotId} className="flex items-center gap-3">
                        <CalendarChip
                          weekday={formatDay(day, { weekday: "short" }, lang)}
                          day={digits(lang, monthDay(day, lang))}
                          tone={s.state ? stateTones[s.state] : "neutral"}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block text-[14px] font-medium">{dayLabel(day, lang)}</span>
                          <span className="font-mono text-[12.5px] text-muted-foreground">{clockLabel(minutesOf(s.startsAt, timeZone), lang)}</span>
                        </span>
                        {s.state ? <Badge tone={stateTones[s.state]}>{stateLabel(s.state, lang)}</Badge> : <Badge tone="neutral">{t.freed}</Badge>}
                      </li>
                    );
                  })}
                </ul>
                <div className="mt-5 flex items-baseline justify-between border-t border-border pt-4 text-[13px] text-muted-foreground">
                  <Times n={order.slotCount} price={order.price} coin={order.coin} blocks={order.blocks} lang={lang} />
                  <span className="font-display tabular text-[26px] text-foreground">{inCoin(order.total, order.coin, lang)}</span>
                </div>
              </Cell>

              <Cell title={t.advertiser}>
                <div className="flex items-center gap-3">
                  <Avatar name={order.name} size={40} />
                  <div className="min-w-0">
                    <div className="truncate text-[15px] font-medium">
                      <bdi>{order.name}</bdi>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 text-[12.5px] text-muted-foreground">
                      {order.username ? (
                        <a dir="ltr" href={`https://t.me/${order.username}`} target="_blank" rel="noreferrer" className="font-mono text-blue-text hover:underline">
                          @{order.username}
                        </a>
                      ) : (
                        <span>{t.noUsername}</span>
                      )}
                      <span className="font-mono text-subtle">{t.id(order.userId)}</span>
                    </div>
                  </div>
                </div>
                <dl className="mt-5 grid gap-2 text-[13px]">
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">{t.orderedThrough}</dt>
                    <dd dir="ltr" className="font-mono">
                      @{order.botUsername}
                    </dd>
                  </div>
                  {order.submittedAt && (
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">{t.sent}</dt>
                      <dd>{dateTime(order.submittedAt, timeZone, lang)}</dd>
                    </div>
                  )}
                  {order.decidedAt && (
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">{order.status === "rejected" ? t.rejectedOn : t.approvedOn}</dt>
                      <dd>
                        {dateTime(order.decidedAt, timeZone, lang)}
                        {detail.decidedByName && <span className="text-muted-foreground">{t.by(detail.decidedByName)}</span>}
                      </dd>
                    </div>
                  )}
                  {detail.closedAt && order.status !== "rejected" && (
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">{orderStatusLabel(order.status, lang)}</dt>
                      <dd>{dateTime(detail.closedAt, timeZone, lang)}</dd>
                    </div>
                  )}
                </dl>
                {detail.rejectReason && (
                  <p dir="auto" className="mt-4 rounded-xl border border-rose/20 bg-rose-soft px-3.5 py-3 text-[13px] text-rose-text">
                    {detail.rejectReason}
                  </p>
                )}
              </Cell>
            </div>
          </div>
        </div>
      </PageSection>

      <RejectDialog open={rejecting} onOpenChange={setRejecting} detail={detail} />
      <TimesDialog open={moving} onOpenChange={setMoving} detail={detail} timeZone={timeZone} />
    </>
  );
}
