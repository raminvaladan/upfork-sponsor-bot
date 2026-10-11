"use client";

import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Copy,
  ExternalLink,
  KeyRound,
  MessageSquareText,
  MoreHorizontal,
  Pause,
  Play,
  Radio,
  RadioTower,
  RefreshCw,
  RotateCcw,
  Trash2,
  Users as UsersIcon,
  Webhook,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import * as React from "react";
import { toast } from "sonner";
import { useLang } from "@/components/i18n/lang-provider";
import { PageHeader, PageSection } from "@/components/shell/page";
import { Badge, StatusDot } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar, EmptyState, Stat } from "@/components/ui/data";
import { ExportButton } from "@/components/ui/export-button";
import { Dialog, DialogClose, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { PasswordInput } from "@/components/ui/input";
import { Corners } from "@/components/ui/marks";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Reveal } from "@/components/ui/reveal";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TD, TH, THead, TRow } from "@/components/ui/table";
import { Tooltip } from "@/components/ui/tooltip";
import { api, ApiError, errorMessage } from "@/lib/api";
import {
  botLangName,
  modeLabel,
  statusLabel,
  statusTones,
  useBot,
  useBotAction,
  useBotHealth,
  useBots,
  type BotDetail,
  type BotMode,
  type BotSummary,
} from "@/lib/bots";
import { copyText } from "@/lib/clipboard";
import { count, relativeTime, shortDate } from "@/lib/format";
import { digits, LANGS, ltr, type Copy as Words, type Lang } from "@/lib/i18n";
import { useMe } from "@/lib/session";
import { listExportUrl } from "@/lib/statistics";
import { cn } from "@/lib/utils";
import { ChannelAvatar } from "@/components/channels/channel-avatar";
import { UploadersCell } from "@/components/content/uploaders";
import { useBotScope } from "@/lib/bot-scope";
import { channelState, useChannels } from "@/lib/channels";
import { BotAvatar } from "./bot-avatar";

/** Hairlines between four stat cells laid out 2×2 on narrow screens and 4 across on wide ones. */
const statCell = ["border-e border-b xl:border-b-0", "border-b xl:border-e xl:border-b-0", "border-e", ""];

/** Everything the bot page says, in both languages. */
const COPY: Words<{
  copied: { webhook: string; link: string };
  connection: string;
  askAgain: string;
  checkAgain: string;
  mode: string;
  webhook: string;
  notAsked: string;
  waiting: (n: string) => string;
  reachable: string;
  unreachable: string;
  lastError: (when: string, message: string) => string;
  elsewhere: string;
  stillSet: string;
  sending: string;
  starting: string;
  stopped: string;
  polling: string;
  checked: (when: string) => string;
  queues: string;
  updatesWaiting: string;
  updatesFailed: string;
  retried: (n: number) => string;
  retry: string;
  messagesWaiting: string;
  messagesFailed: string;
  gate: string;
  arrange: string;
  noChannels: string;
  joinedWeek: (n: string) => string;
  messages: string;
  messagesText: (username: string) => string;
  newest: string;
  everyoneCsv: string;
  everyoneTitle: (username: string) => string;
  live: string;
  nobody: string;
  nobodyText: (username: string) => string;
  copyLink: string;
  openTelegram: string;
  person: string;
  cameFrom: string;
  firstSeen: string;
  visits: string;
  blocked: string;
  direct: string;
  once: string;
  back: (when: string) => string;
  replaceTitle: string;
  replaceText: (username: string) => string;
  replaced: string;
  replacedText: (username: string) => string;
  newToken: string;
  pasteNew: string;
  cancel: string;
  replace: string;
  removeTitle: (username: string) => string;
  removeText: string;
  removePeople: (n: string) => string;
  removeWebhook: string;
  keep: string;
  removed: (username: string) => string;
  remove: string;
  notConnected: string;
  notConnectedText: string;
  allBots: string;
  bots: string;
  connectedOn: (date: string) => string;
  token: string;
  resumed: (username: string) => string;
  paused: (username: string) => string;
  resume: string;
  pause: string;
  more: string;
  editMessages: string;
  reread: string;
  rereadDone: string;
  switchTo: (mode: string) => string;
  switched: (mode: string) => string;
  speaks: string;
  speaksNow: (username: string, language: string) => string;
  speaksNowText: string;
  refused: string;
  refusedText: string;
  pausedTitle: string;
  pausedText: string;
  stats: { people: string; peopleHint: string; newToday: string; newHint: string; blocked: string; blockedHint: string; sent: string; sentHint: string };
}> = {
  en: {
    copied: { webhook: "Webhook address", link: "Link" },
    connection: "Connection",
    askAgain: "Ask Telegram again",
    checkAgain: "Check the connection again",
    mode: "Mode",
    webhook: "Webhook",
    notAsked: "Not asked while paused",
    waiting: (n) => `${n} waiting at Telegram`,
    reachable: "Reachable",
    unreachable: "Unreachable",
    lastError: (when, message) => `Telegram’s last delivery error (${when}): ${message}`,
    elsewhere: "Telegram is set to deliver somewhere else. Switching modes twice puts it back.",
    stillSet: "A webhook is still set at Telegram; the poller removes it.",
    sending: "Sending",
    starting: "Starting…",
    stopped: "Stopped",
    polling: "Polling",
    checked: (when) => `Checked ${when}`,
    queues: "Queues",
    updatesWaiting: "Updates waiting",
    updatesFailed: "Updates that failed",
    retried: (n) => `${n} updates queued again`,
    retry: "Retry",
    messagesWaiting: "Messages waiting",
    messagesFailed: "Messages that failed",
    gate: "Gate",
    arrange: "Arrange",
    noChannels: "No channels yet, so links hand out content straight away. Add your channel and your sponsors’ to make visitors join first.",
    joinedWeek: (n) => `${n} joined in 7 days`,
    messages: "Messages",
    messagesText: (username) => `What @${username} says, in any language`,
    newest: "Newest people",
    everyoneCsv: "Everyone as CSV",
    everyoneTitle: (username) => `Everyone who started @${username}, as CSV`,
    live: "Updates live",
    nobody: "Nobody yet",
    nobodyText: (username) => `Nobody has started @${username} yet. Open it in Telegram and send /start to see yourself appear here.`,
    copyLink: "Copy t.me link",
    openTelegram: "Open in Telegram",
    person: "Person",
    cameFrom: "Came from",
    firstSeen: "First seen",
    visits: "Visits",
    blocked: "Blocked",
    direct: "Direct",
    once: "Once",
    back: (when) => `Back ${when}`,
    replaceTitle: "Replace the token",
    replaceText: (username) => `After /revoke in @BotFather, paste @${username}'s new token. A token of another bot is refused.`,
    replaced: "Token replaced",
    replacedText: (username) => `@${username} is running with the new token.`,
    newToken: "New token",
    pasteNew: "Paste the new token",
    cancel: "Cancel",
    replace: "Replace token",
    removeTitle: (username) => `Remove @${username}?`,
    removeText:
      "The panel stops running it and forgets its people and queues. The bot itself stays yours in Telegram, and you can connect it again later.",
    removePeople: (n) => `· ${n} people and their history are deleted.`,
    removeWebhook: "· The webhook is removed, so Telegram stops delivering here.",
    keep: "Keep it",
    removed: (username) => `@${username} was removed`,
    remove: "Remove bot",
    notConnected: "This bot isn't connected",
    notConnectedText: "It may have been removed. Bots that are connected are all on the Bots page.",
    allBots: "All bots",
    bots: "Bots",
    connectedOn: (date) => `connected ${date}`,
    token: "token",
    resumed: (username) => `@${username} is running again`,
    paused: (username) => `@${username} is paused`,
    resume: "Resume",
    pause: "Pause",
    more: "More actions",
    editMessages: "Edit messages",
    reread: "Read name and photo again",
    rereadDone: "Name and photo read again from Telegram",
    switchTo: (mode) => `Switch to ${mode.toLowerCase()}`,
    switched: (mode) => `Switched to ${mode.toLowerCase()}`,
    speaks: "Language",
    speaksNow: (username, language) => `@${username} speaks ${language} now`,
    speaksNowText: "Its default texts, dates and menu follow. Texts you rewrote stay as they are.",
    refused: "Telegram refused this bot's token",
    refusedText: "It was probably revoked in @BotFather. Nothing is received or sent until the new token is in.",
    pausedTitle: "Paused",
    pausedText:
      "The bot doesn’t answer anyone right now. Telegram keeps what people send for up to 24 hours, and it’s handled when you resume.",
    stats: {
      people: "People",
      peopleHint: "Everyone who started it",
      newToday: "New today",
      newHint: "In your workspace's time zone",
      blocked: "Blocked",
      blockedHint: "People who blocked the bot",
      sent: "Messages sent today",
      sentHint: "Everything the bot said",
    },
  },
  fa: {
    copied: { webhook: "نشانی وب‌هوک", link: "لینک" },
    connection: "اتصال",
    askAgain: "دوباره از تلگرام بپرس",
    checkAgain: "بررسی دوبارهٔ اتصال",
    mode: "حالت",
    webhook: "وب‌هوک",
    notAsked: "در حالت توقف پرسیده نمی‌شود",
    waiting: (n) => `${n} مورد در تلگرام منتظر است`,
    reachable: "در دسترس",
    unreachable: "در دسترس نیست",
    lastError: (when, message) => `آخرین خطای تحویل تلگرام (${when}): ${message}`,
    elsewhere: "تلگرام برای تحویل به جای دیگری تنظیم شده است. دو بار عوض کردن حالت آن را برمی‌گرداند.",
    stillSet: "هنوز وب‌هوکی در تلگرام تنظیم است؛ پولر آن را برمی‌دارد.",
    sending: "ارسال",
    starting: "در حال شروع…",
    stopped: "متوقف",
    polling: "پولینگ",
    checked: (when) => `بررسی‌شده ${when}`,
    queues: "صف‌ها",
    updatesWaiting: "به‌روزرسانی‌های منتظر",
    updatesFailed: "به‌روزرسانی‌های ناموفق",
    retried: (n) => `${digits("fa", n)} به‌روزرسانی دوباره در صف رفت`,
    retry: "تلاش دوباره",
    messagesWaiting: "پیام‌های منتظر",
    messagesFailed: "پیام‌های ناموفق",
    gate: "قفل عضویت",
    arrange: "چیدمان",
    noChannels:
      "هنوز کانالی نیست، پس لینک‌ها محتوا را فوراً تحویل می‌دهند. کانال خودتان و کانال اسپانسرها را اضافه کنید تا بازدیدکننده‌ها اول عضو شوند.",
    joinedWeek: (n) => `${n} عضو در 7 روز`,
    messages: "پیام‌ها",
    messagesText: (username) => `آنچه ${ltr(`@${username}`)} می‌گوید، به هر زبانی`,
    newest: "تازه‌ترین افراد",
    everyoneCsv: "همه به صورت CSV",
    everyoneTitle: (username) => `همهٔ کسانی که ${ltr(`@${username}`)} را استارت کرده‌اند، به صورت CSV`,
    live: "به‌روزرسانی زنده",
    nobody: "هنوز کسی نیست",
    nobodyText: (username) =>
      `هنوز کسی ${ltr(`@${username}`)} را استارت نکرده است. آن را در تلگرام باز کنید و /start بفرستید تا خودتان را اینجا ببینید.`,
    copyLink: "کپی لینک t.me",
    openTelegram: "باز کردن در تلگرام",
    person: "شخص",
    cameFrom: "از کجا آمده",
    firstSeen: "اولین بازدید",
    visits: "بازدیدها",
    blocked: "مسدود",
    direct: "مستقیم",
    once: "یک بار",
    back: (when) => `برگشت ${when}`,
    replaceTitle: "تعویض توکن",
    replaceText: (username) =>
      `بعد از /revoke در ${ltr("@BotFather")}، توکن تازهٔ ${ltr(`@${username}`)} را بچسبانید. توکن ربات دیگر پذیرفته نمی‌شود.`,
    replaced: "توکن عوض شد",
    replacedText: (username) => `${ltr(`@${username}`)} با توکن تازه در حال اجراست.`,
    newToken: "توکن تازه",
    pasteNew: "توکن تازه را بچسبانید",
    cancel: "انصراف",
    replace: "تعویض توکن",
    removeTitle: (username) => `${ltr(`@${username}`)} حذف شود؟`,
    removeText:
      "پنل دیگر آن را اجرا نمی‌کند و افراد و صف‌هایش را فراموش می‌کند. خود ربات در تلگرام مال شما می‌ماند و بعداً می‌توانید دوباره وصلش کنید.",
    removePeople: (n) => `· ${n} نفر و سابقه‌شان پاک می‌شوند.`,
    removeWebhook: "· وب‌هوک برداشته می‌شود، پس تلگرام دیگر اینجا تحویل نمی‌دهد.",
    keep: "نگه دار",
    removed: (username) => `${ltr(`@${username}`)} حذف شد`,
    remove: "حذف ربات",
    notConnected: "این ربات وصل نیست",
    notConnectedText: "شاید حذف شده باشد. ربات‌های وصل همه در صفحهٔ ربات‌ها هستند.",
    allBots: "همهٔ ربات‌ها",
    bots: "ربات‌ها",
    connectedOn: (date) => `وصل‌شده ${date}`,
    token: "توکن",
    resumed: (username) => `${ltr(`@${username}`)} دوباره در حال اجراست`,
    paused: (username) => `${ltr(`@${username}`)} متوقف شد`,
    resume: "ادامه",
    pause: "توقف",
    more: "کارهای بیشتر",
    editMessages: "ویرایش پیام‌ها",
    reread: "خواندن دوبارهٔ نام و عکس",
    rereadDone: "نام و عکس دوباره از تلگرام خوانده شد",
    switchTo: (mode) => `رفتن به ${mode}`,
    switched: (mode) => `به ${mode} رفت`,
    speaks: "زبان ربات",
    speaksNow: (username, language) => `${ltr(`@${username}`)} حالا ${language} حرف می‌زند`,
    speaksNowText: "متن‌های پیش‌فرض، تاریخ‌ها و منوی آن هم عوض شد. متن‌هایی که خودتان نوشته‌اید همان‌طور ماندند.",
    refused: "تلگرام توکن این ربات را رد کرد",
    refusedText: `احتمالاً در ${ltr("@BotFather")} باطل شده است. تا توکن تازه وارد نشود، چیزی دریافت یا ارسال نمی‌شود.`,
    pausedTitle: "متوقف",
    pausedText: "ربات فعلاً به کسی جواب نمی‌دهد. تلگرام آنچه افراد می‌فرستند را تا 24 ساعت نگه می‌دارد و با ادامه دادن رسیدگی می‌شود.",
    stats: {
      people: "افراد",
      peopleHint: "همهٔ کسانی که استارتش کرده‌اند",
      newToday: "جدید امروز",
      newHint: "به وقت فضای کاری شما",
      blocked: "مسدود",
      blockedHint: "کسانی که ربات را مسدود کرده‌اند",
      sent: "پیام‌های ارسالی امروز",
      sentHint: "هر چه ربات گفته است",
    },
  },
};

/** A titled cell in the page's bento grid. */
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

function Row({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2 text-[13.5px]">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 text-end">{children}</span>
    </div>
  );
}

function Callout({ tone, icon, title, children, action }: { tone: "amber" | "rose"; icon: React.ReactNode; title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div
      className={cn(
        "flex flex-col gap-4 rounded-xl border px-5 py-4 sm:flex-row sm:items-center",
        tone === "amber" ? "border-amber/25 bg-amber-soft text-amber-text" : "border-rose/25 bg-rose-soft text-rose-text",
      )}
    >
      <span className="[&_svg]:size-5">{icon}</span>
      <div className="flex-1">
        <div className="text-[14px] font-medium">{title}</div>
        <div className="mt-0.5 text-[13px] opacity-90">{children}</div>
      </div>
      {action}
    </div>
  );
}

function ConnectionCell({ detail, canManage }: { detail: BotDetail; canManage: boolean }) {
  const bot = detail.bot;
  const health = useBotHealth(bot.id, bot.status !== "paused");
  const report = health.data;
  const lang = useLang();
  const t = COPY[lang];
  const client = useQueryClient();
  const speak = useBotAction<BotSummary, Lang>((language) => api<BotSummary>(`/bots/${bot.id}/language`, { method: "PUT", body: { language } }));
  const changeLanguage = (language: Lang) =>
    speak.mutate(language, {
      onSuccess: (summary) => {
        client.invalidateQueries({ queryKey: ["bots", bot.id, "texts"] });
        toast.success(t.speaksNow(summary.username, botLangName(summary.language, lang)), { description: t.speaksNowText });
      },
      onError: (e) => toast.error(errorMessage(e)),
    });

  return (
    <Cell
      title={t.connection}
      aside={
        <Tooltip content={t.askAgain}>
          <Button variant="ghost" size="icon-sm" aria-label={t.checkAgain} onClick={() => health.refetch()} disabled={health.isFetching}>
            <RefreshCw className={cn(health.isFetching && "animate-spin")} />
          </Button>
        </Tooltip>
      }
    >
      <div className="divide-y divide-border">
        <Row label={t.mode}>
          <span className="inline-flex items-center gap-1.5">
            {bot.mode === "webhook" ? <Webhook className="size-3.5" /> : <Radio className="size-3.5" />}
            {modeLabel(bot.mode, lang)}
          </span>
        </Row>
        <Row label={t.speaks}>
          {canManage ? (
            <Segmented<Lang>
              label={t.speaks}
              size="sm"
              value={speak.isPending && speak.variables ? speak.variables : bot.language}
              onChange={(language) => language !== bot.language && changeLanguage(language)}
              options={LANGS.map((value) => ({ value, label: <span lang={value}>{botLangName(value, value)}</span> }))}
            />
          ) : (
            botLangName(bot.language, lang)
          )}
        </Row>
        {detail.webhookUrl && (
          <Row label={t.webhook}>
            <button
              type="button"
              dir="ltr"
              onClick={() => copyText(detail.webhookUrl!, t.copied.webhook)}
              className="focus-ring inline-flex max-w-[220px] items-center gap-1.5 rounded font-mono text-[12px] text-muted-foreground hover:text-foreground"
            >
              <span className="truncate">{detail.webhookUrl.replace(/^https:\/\//, "")}</span>
              <Copy className="size-3 shrink-0" />
            </button>
          </Row>
        )}
        <Row label={lang === "fa" ? "تلگرام" : "Telegram"}>
          {bot.status === "paused" ? (
            <span className="text-muted-foreground">{t.notAsked}</span>
          ) : !report ? (
            <Skeleton className="ms-auto h-3.5 w-24" />
          ) : report.reachable ? (
            <span className="inline-flex items-center gap-2">
              {report.webhook && report.webhook.pendingUpdateCount > 0 ? t.waiting(count(report.webhook.pendingUpdateCount, lang)) : t.reachable}
              <StatusDot tone={report.webhook?.matches === false ? "amber" : "green"} />
            </span>
          ) : (
            <span className="inline-flex items-center gap-2 text-rose-text">
              {t.unreachable} <StatusDot tone="rose" />
            </span>
          )}
        </Row>
        {report?.webhook?.lastErrorMessage && (
          <div className="py-2 text-[12.5px] text-rose-text">
            {t.lastError(relativeTime(report.webhook.lastErrorAt, undefined, lang), report.webhook.lastErrorMessage)}
          </div>
        )}
        {report?.webhook && !report.webhook.matches && bot.status === "active" && (
          <div className="py-2 text-[12.5px] text-amber-text">
            {bot.mode === "webhook" ? t.elsewhere : t.stillSet}
          </div>
        )}
        {!report?.reachable && report?.error && <div className="py-2 text-[12.5px] text-rose-text">{report.error}</div>}
        <Row label={t.sending}>
          {report?.sender ? (
            <span className="inline-flex items-center gap-2 font-mono text-[12px]">
              {report.sender.worker} <StatusDot tone={report.sender.alive ? "green" : "amber"} pulse={report.sender.alive} />
            </span>
          ) : (
            <span className="text-muted-foreground">{bot.status === "active" ? t.starting : t.stopped}</span>
          )}
        </Row>
        {bot.mode === "polling" && (
          <Row label={t.polling}>
            {report?.poller ? (
              <span className="inline-flex items-center gap-2 font-mono text-[12px]">
                {report.poller.worker} <StatusDot tone={report.poller.alive ? "green" : "amber"} pulse={report.poller.alive} />
              </span>
            ) : (
              <span className="text-muted-foreground">{bot.status === "active" ? t.starting : t.stopped}</span>
            )}
          </Row>
        )}
      </div>
      {report && <div className="mt-3 text-[11.5px] text-subtle">{t.checked(relativeTime(report.checkedAt, undefined, lang))}</div>}
    </Cell>
  );
}

function QueueCell({ detail, canManage }: { detail: BotDetail; canManage: boolean }) {
  const q = detail.queue;
  const retry = useBotAction<{ retried: number }>(() => api(`/bots/${detail.bot.id}/retry-failed`, { method: "POST" }));
  const lang = useLang();
  const t = COPY[lang];
  return (
    <Cell title={t.queues}>
      <div className="divide-y divide-border">
        <Row label={t.updatesWaiting}>{count(q.inboxPending, lang)}</Row>
        <Row label={t.updatesFailed}>
          <span className="inline-flex items-center gap-2">
            <span className={cn(q.inboxDead > 0 && "text-rose-text")}>{count(q.inboxDead, lang)}</span>
            {q.inboxDead > 0 && canManage && (
              <Button
                size="sm"
                variant="secondary"
                className="h-7 px-2.5 text-xs"
                loading={retry.isPending}
                onClick={() => retry.mutate(undefined, { onSuccess: (r) => toast.success(t.retried(r.retried)) })}
              >
                <RotateCcw /> {t.retry}
              </Button>
            )}
          </span>
        </Row>
        <Row label={t.messagesWaiting}>{count(q.outboxPending, lang)}</Row>
        <Row label={t.messagesFailed}>
          <span className={cn(q.outboxFailed > 0 && "text-rose-text")}>{count(q.outboxFailed, lang)}</span>
        </Row>
      </div>
    </Cell>
  );
}

function GateCell({ bot }: { bot: BotSummary }) {
  const { data } = useChannels(bot.id);
  const { setBotId } = useBotScope();
  const router = useRouter();
  const channels = data?.channels ?? [];
  const lang = useLang();
  const t = COPY[lang];
  const arrange = () => {
    setBotId(bot.id);
    router.push("/channels");
  };
  return (
    <Cell
      title={t.gate}
      aside={
        <Button size="sm" variant="secondary" className="h-7 px-2.5 text-xs" onClick={arrange}>
          <RadioTower /> {t.arrange}
        </Button>
      }
    >
      {!data ? (
        <Skeleton className="h-12" />
      ) : channels.length === 0 ? (
        <p className="text-[13px] leading-relaxed text-muted-foreground">{t.noChannels}</p>
      ) : (
        <ul className="divide-y divide-border">
          {channels.map((channel) => (
            <li key={channel.id} className={cn("flex items-center gap-3 py-2.5", !channel.inGate && "opacity-60")}>
              <ChannelAvatar channel={channel} size={28} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13.5px] font-medium">{channel.title}</div>
                <div className="truncate text-[11.5px] text-muted-foreground">
                  {channelState(channel, lang).label} · {t.joinedWeek(count(channel.joinsWeek, lang))}
                </div>
              </div>
              <StatusDot tone={channelState(channel).tone} />
            </li>
          ))}
        </ul>
      )}
      <Link
        href={`/bots/${bot.id}/messages`}
        className="focus-ring mt-4 flex items-center gap-3 rounded-xl border border-border px-3.5 py-3 transition-colors hover:bg-muted/60"
      >
        <MessageSquareText className="size-4 text-muted-foreground" />
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-medium">{t.messages}</span>
          <span className="block text-[12px] text-muted-foreground">{t.messagesText(bot.username)}</span>
        </span>
        <ArrowRight className="size-4 text-subtle" />
      </Link>
    </Cell>
  );
}

function PeopleCell({ detail, canManage }: { detail: BotDetail; canManage: boolean }) {
  const { bot, recentUsers } = detail;
  const link = `https://t.me/${bot.username}`;
  const lang = useLang();
  const t = COPY[lang];
  return (
    <section className="bg-background">
      <div className="flex items-center justify-between gap-3 px-6 pt-6 pb-4 sm:px-7">
        <h2 className="font-mono text-xs tracking-wide text-subtle uppercase">{t.newest}</h2>
        {canManage && recentUsers.length > 0 ? (
          <ExportButton href={listExportUrl("users", bot.id)} label={t.everyoneCsv} title={t.everyoneTitle(bot.username)} />
        ) : (
          <span className="text-[12px] text-muted-foreground">{t.live}</span>
        )}
      </div>
      {recentUsers.length === 0 ? (
        <EmptyState
          className="py-10"
          icon={<UsersIcon />}
          title={t.nobody}
          description={t.nobodyText(bot.username)}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => copyText(link, t.copied.link)}>
                <Copy /> {t.copyLink}
              </Button>
              <Button asChild size="sm">
                <a href={link} target="_blank" rel="noreferrer">
                  <ExternalLink /> {t.openTelegram}
                </a>
              </Button>
            </div>
          }
        />
      ) : (
        <Table>
          <THead>
            <TH>{t.person}</TH>
            <TH>{t.cameFrom}</TH>
            <TH className="hidden md:table-cell">{t.firstSeen}</TH>
            <TH align="right" className="hidden lg:table-cell">{t.visits}</TH>
          </THead>
          <tbody>
            {recentUsers.map((user) => (
              <TRow key={user.userId} href={`/users/${bot.id}/${user.userId}`}>
                <TD>
                  <span className="flex items-center gap-3">
                    <Avatar name={user.name} size={30} />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{user.name}</span>
                      <span dir="ltr" className="block truncate text-start font-mono text-[11.5px] text-muted-foreground rtl:text-end">
                        {user.username ? `@${user.username}` : `id ${user.userId}`}
                      </span>
                    </span>
                    {user.blocked && (
                      <Badge tone="rose" dot className="ms-1">
                        {t.blocked}
                      </Badge>
                    )}
                  </span>
                </TD>
                <TD>
                  {user.firstSource ? (
                    <span className="rounded-md border border-border bg-muted/60 px-1.5 py-0.5 font-mono text-[11.5px] whitespace-nowrap">{user.firstSource}</span>
                  ) : (
                    <span className="text-subtle">{t.direct}</span>
                  )}
                </TD>
                <TD className="hidden whitespace-nowrap text-muted-foreground md:table-cell">{relativeTime(user.firstSeenAt, undefined, lang)}</TD>
                <TD align="right" className="hidden whitespace-nowrap text-muted-foreground lg:table-cell">
                  {relativeTime(user.lastSeenAt) === relativeTime(user.firstSeenAt) ? t.once : t.back(relativeTime(user.lastSeenAt, undefined, lang))}
                </TD>
              </TRow>
            ))}
          </tbody>
        </Table>
      )}
    </section>
  );
}

function TokenDialog({ bot, open, onOpenChange }: { bot: BotSummary; open: boolean; onOpenChange: (o: boolean) => void }) {
  const [token, setToken] = React.useState("");
  const t = COPY[useLang()];
  const replace = useBotAction(() => api<BotSummary>(`/bots/${bot.id}/token`, { method: "PUT", body: { token } }));
  const error = replace.error instanceof ApiError ? (replace.error.fields.token ?? replace.error.message) : replace.error ? errorMessage(replace.error) : undefined;
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) {
          setToken("");
          replace.reset();
        }
      }}
    >
      <DialogContent
        title={t.replaceTitle}
        description={t.replaceText(bot.username)}
      >
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            replace.mutate(undefined, {
              onSuccess: () => {
                toast.success(t.replaced, { description: t.replacedText(bot.username) });
                onOpenChange(false);
                setToken("");
              },
            });
          }}
        >
          <Field label={t.newToken} error={error}>
            <PasswordInput value={token} onChange={(e) => setToken(e.target.value)} placeholder={t.pasteNew} leading={<KeyRound />} autoFocus autoComplete="off" />
          </Field>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="ghost">{t.cancel}</Button>
            </DialogClose>
            <Button type="submit" disabled={!token.trim()} loading={replace.isPending}>
              {t.replace}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RemoveDialog({ bot, open, onOpenChange }: { bot: BotSummary; open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const remove = useBotAction(() => api<void>(`/bots/${bot.id}`, { method: "DELETE" }));
  const lang = useLang();
  const t = COPY[lang];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={t.removeTitle(bot.username)} description={t.removeText}>
        <ul className="grid gap-2 text-[13.5px] text-muted-foreground">
          <li>{t.removePeople(count(bot.users, lang))}</li>
          <li>{t.removeWebhook}</li>
        </ul>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">{t.keep}</Button>
          </DialogClose>
          <Button
            variant="danger"
            loading={remove.isPending}
            onClick={() =>
              remove.mutate(undefined, {
                onSuccess: () => {
                  toast.success(t.removed(bot.username));
                  router.replace("/bots");
                },
                onError: (e) => toast.error(errorMessage(e)),
              })
            }
          >
            <Trash2 /> {t.remove}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function BotDetailView({ id }: { id: string }) {
  const { data: detail, isLoading, error } = useBot(id);
  const { data: list } = useBots();
  const { data: me } = useMe();
  const canManage = !!me?.user.can.manage;
  const canRemove = !!me?.user.can.everything;
  const canUpload = !!me?.user.can.operate;
  const [tokenOpen, setTokenOpen] = React.useState(false);
  const [removeOpen, setRemoveOpen] = React.useState(false);
  const lang = useLang();
  const t = COPY[lang];

  const action = useBotAction<BotSummary, { path: string; body?: unknown; method?: "POST" | "PUT"; done: string }>(({ path, body, method }) =>
    api<BotSummary>(`/bots/${id}/${path}`, { method: method ?? "POST", body }),
  );
  const run = (path: string, done: string, body?: unknown, method?: "POST" | "PUT") =>
    action.mutate({ path, body, method, done }, { onSuccess: () => toast.success(done), onError: (e) => toast.error(errorMessage(e)) });

  React.useEffect(() => {
    if (detail) document.title = `@${detail.bot.username} · Sponsor Bot`;
  }, [detail]);

  if (error instanceof ApiError && error.status === 404) {
    return (
      <PageSection className="py-24">
        <EmptyState
          icon={<AlertTriangle />}
          title={t.notConnected}
          description={t.notConnectedText}
          action={
            <Button asChild variant="secondary">
              <Link href="/bots">
                <ArrowLeft /> {t.allBots}
              </Link>
            </Button>
          }
        />
      </PageSection>
    );
  }

  if (isLoading || !detail) {
    return (
      <div className="grid gap-4 px-6 pt-12 sm:px-8 lg:px-10">
        <Skeleton className="h-4 w-40" />
        <div className="flex items-center gap-4">
          <Skeleton className="size-14 rounded-2xl" />
          <Skeleton className="h-11 w-72" />
        </div>
        <Skeleton className="h-4 w-80" />
      </div>
    );
  }

  const bot = detail.bot;
  const otherMode: BotMode = bot.mode === "webhook" ? "polling" : "webhook";
  const canSwitch = otherMode === "polling" || (list?.webhookAvailable ?? detail.webhookAvailable);

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <Link href="/bots" className="focus-ring inline-flex items-center gap-1.5 rounded hover:text-foreground">
              <ArrowLeft className="size-3.5" /> {t.bots}
            </Link>
            <span className="text-border-strong">/</span>
            <Badge tone={statusTones[bot.status]} pulse={bot.status === "active"} dot={bot.status !== "active"}>
              {statusLabel(bot.status, lang)}
            </Badge>
          </>
        }
        title={
          <span className="flex items-center gap-4">
            <BotAvatar bot={bot} size={52} />
            <span className="min-w-0 truncate">{bot.name}</span>
          </span>
        }
        description={
          <>
            <span dir="ltr" className="font-mono text-[14px] text-foreground">
              @{bot.username}
            </span>
            <span className="mx-2 text-border-strong">·</span>
            {t.connectedOn(me ? shortDate(bot.createdAt, me.workspace.timeZone, lang) : "")}
            <span className="mx-2 text-border-strong">·</span>
            {t.token}{" "}
            <span dir="ltr" className="font-mono text-[13px]">
              ••••{bot.tokenHint}
            </span>
          </>
        }
        actions={
          <>
            <Button asChild variant="secondary">
              <a href={`https://t.me/${bot.username}`} target="_blank" rel="noreferrer">
                <ExternalLink /> {t.openTelegram}
              </a>
            </Button>
            {canManage && bot.status !== "tokenInvalid" && (
              bot.status === "paused" ? (
                <Button onClick={() => run("resume", t.resumed(bot.username))} loading={action.isPending && action.variables?.path === "resume"}>
                  <Play /> {t.resume}
                </Button>
              ) : (
                <Button variant="secondary" onClick={() => run("pause", t.paused(bot.username))} loading={action.isPending && action.variables?.path === "pause"}>
                  <Pause /> {t.pause}
                </Button>
              )
            )}
            {canManage && (
              <Menu>
                <MenuTrigger asChild>
                  <Button variant="secondary" size="icon" aria-label={t.more}>
                    <MoreHorizontal />
                  </Button>
                </MenuTrigger>
                <MenuContent align="end" className="w-[248px]">
                  <MenuItem asChild>
                    <Link href={`/bots/${bot.id}/messages`}>
                      <MessageSquareText /> {t.editMessages}
                    </Link>
                  </MenuItem>
                  <MenuItem onSelect={() => run("refresh", t.rereadDone)}>
                    <RefreshCw /> {t.reread}
                  </MenuItem>
                  <MenuItem
                    disabled={!canSwitch}
                    onSelect={() => run("mode", t.switched(modeLabel(otherMode, lang)), { mode: otherMode }, "PUT")}
                  >
                    {otherMode === "webhook" ? <Webhook /> : <Radio />} {t.switchTo(modeLabel(otherMode, lang))}
                  </MenuItem>
                  <MenuItem onSelect={() => setTokenOpen(true)}>
                    <KeyRound /> {t.replaceTitle}
                  </MenuItem>
                  {canRemove && (
                    <>
                      <MenuSeparator />
                      <MenuItem tone="danger" onSelect={() => setRemoveOpen(true)}>
                        <Trash2 /> {t.remove}
                      </MenuItem>
                    </>
                  )}
                </MenuContent>
              </Menu>
            )}
          </>
        }
      />

      {(bot.status === "tokenInvalid" || bot.status === "paused") && (
        <PageSection className="pb-0">
          {bot.status === "tokenInvalid" ? (
            <Callout
              tone="rose"
              icon={<KeyRound />}
              title={t.refused}
              action={
                canManage && (
                  <Button variant="danger" size="sm" onClick={() => setTokenOpen(true)}>
                    {t.replaceTitle}
                  </Button>
                )
              }
            >
              {t.refusedText} {bot.statusDetail && <span className="font-mono text-[12px]">({bot.statusDetail})</span>}
            </Callout>
          ) : (
            <Callout tone="amber" icon={<Pause />} title={t.pausedTitle}>
              {t.pausedText}
            </Callout>
          )}
        </PageSection>
      )}

      <PageSection className="pb-0">
        <div className="relative grid grid-cols-2 border border-border xl:grid-cols-4">
          <Corners />
          {[
            { label: t.stats.people, value: bot.users, hint: t.stats.peopleHint, tone: "neutral" as const },
            { label: t.stats.newToday, value: bot.newToday, hint: t.stats.newHint, tone: "blue" as const },
            { label: t.stats.blocked, value: bot.blocked, hint: t.stats.blockedHint, tone: "rose" as const },
            { label: t.stats.sent, value: detail.queue.sentToday, hint: t.stats.sentHint, tone: "green" as const },
          ].map((stat, i) => (
            <Reveal
              key={i}
              delay={i * 0.05}
              className={cn("border-border px-5 py-6 sm:px-8", statCell[i])}
            >
              <Stat label={stat.label} value={count(stat.value, lang)} hint={stat.hint} tone={stat.tone} />
            </Reveal>
          ))}
        </div>
      </PageSection>

      <PageSection>
        <div className="relative">
          <Corners />
          <div className="grid grid-cols-1 gap-px border border-border bg-border lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
            <PeopleCell detail={detail} canManage={canManage} />
            <div className="grid content-start divide-y divide-border bg-background">
              <ConnectionCell detail={detail} canManage={canManage} />
              <UploadersCell botId={bot.id} botUsername={bot.username} canManage={canUpload} />
              <QueueCell detail={detail} canManage={canManage} />
              <GateCell bot={bot} />
            </div>
          </div>
        </div>
      </PageSection>

      <TokenDialog bot={bot} open={tokenOpen} onOpenChange={setTokenOpen} />
      <RemoveDialog bot={bot} open={removeOpen} onOpenChange={setRemoveOpen} />
    </>
  );
}
