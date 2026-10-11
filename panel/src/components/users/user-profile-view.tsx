"use client";

import { ArrowLeft, Ban, Copy, MessageSquareText, ShieldCheck, UserX } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";
import { useLang } from "@/components/i18n/lang-provider";
import { PageHeader, PageSection } from "@/components/shell/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar, EmptyState, Stat } from "@/components/ui/data";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { HtmlEditor, htmlProblem } from "@/components/ui/html-editor";
import { Textarea } from "@/components/ui/input";
import { Corners } from "@/components/ui/marks";
import { Reveal } from "@/components/ui/reveal";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TD, TH, THead, TRow } from "@/components/ui/table";
import { Switch } from "@/components/ui/toggle";
import { Tooltip } from "@/components/ui/tooltip";
import { inCoin, moneyCoins, useShopCoin } from "@/lib/ad-shop";
import { ApiError, errorMessage } from "@/lib/api";
import { copyText } from "@/lib/clipboard";
import { count, plural } from "@/lib/format";
import { LOCALE, digits, ltr, type Copy as Words, type Lang } from "@/lib/i18n";
import { orderStatusTones, statusLabel } from "@/lib/orders";
import { moneyText } from "@/lib/payments";
import { useMe } from "@/lib/session";
import { TelegramText } from "@/lib/telegram-html";
import { dateTime } from "@/lib/time";
import { banUser, displayName, messageUser, unbanUser, useUserMutation, useUserProfile, type UserProfile } from "@/lib/users";
import { cn } from "@/lib/utils";
import { cameFrom, UserBadges } from "./users-view";

const COPY: Words<{
  used: string;
  away: string;
  today: string;
  banTitle: (name: string) => string;
  banDescription: (bot: string) => string;
  banned: (name: string) => string;
  reason: string;
  reasonHint: string;
  reasonPlaceholder: string;
  everyBot: string;
  alsoUses: (bots: string) => string;
  banEverywhere: string;
  cancel: string;
  ban: string;
  messageTitle: (name: string) => string;
  messageDescription: (bot: string) => string;
  onItsWay: string;
  message: string;
  messagePlaceholder: string;
  messageHint: string;
  send: string;
  notFound: string;
  allUsers: string;
  users: string;
  telegramId: string;
  copyId: string;
  id: (id: number) => string;
  blockedTitle: string;
  canUseAgain: (name: string) => string;
  unban: string;
  bannedLine: (when: string, by: string | null) => string;
  noReason: string;
  bannedElsewhere: string;
  stats: {
    content: string;
    different: (n: number) => string;
    gate: string;
    channelsThrough: (n: number) => string;
    sponsor: string;
    sponsorHint: string;
    days: string;
    starts: (n: number) => string;
  };
  last30: string;
  daysWith: (n: number, bot: string) => string;
  who: string;
  cameFrom: string;
  firstSeen: string;
  lastSeen: string;
  blockedBot: string;
  otherBots: string;
  noOtherBot: string;
  bannedThere: string;
  blockedThere: string;
  contentTaken: string;
  nothingYet: string;
  head: { content: string; link: string; when: string; channel: string; how: string; order: string; card: string; total: string; status: string };
  noTag: string;
  channelsJoined: string;
  noJoins: string;
  throughGate: string;
  sponsor: string;
  leftAgain: string;
  adOrders: string;
  paid: (amount: string) => string;
  noOrders: string;
}> = {
  en: {
    used: "used the bot",
    away: "not around",
    today: "Today",
    banTitle: (name) => `Ban ${name}?`,
    banDescription: (bot) =>
      `@${bot} stops answering them: a /start gets only the “Banned” text (you can change it on the bot’s Messages page), and broadcasts leave them out.`,
    banned: (name) => `${name} is banned`,
    reason: "Reason",
    reasonHint: "Only you and your team see it.",
    reasonPlaceholder: "What happened",
    everyBot: "In every bot",
    alsoUses: (bots) => `They also use ${bots}.`,
    banEverywhere: "Ban in every bot",
    cancel: "Cancel",
    ban: "Ban",
    messageTitle: (name) => `Message ${name}`,
    messageDescription: (bot) => `From @${bot}, now. Only they get it.`,
    onItsWay: "On its way",
    message: "Message",
    messagePlaceholder: "Hi {first_name}, …",
    messageHint: "{first_name} becomes their first name.",
    send: "Send",
    notFound: "Not found",
    allUsers: "All users",
    users: "Users",
    telegramId: "Telegram id",
    copyId: "Copy the Telegram id",
    id: (id) => `id ${id}`,
    blockedTitle: "They blocked the bot",
    canUseAgain: (name) => `${name} can use the bot again`,
    unban: "Unban",
    bannedLine: (when, by) => `Banned ${when}${by ? ` by ${by}` : ""}.`,
    noReason: "No reason given.",
    bannedElsewhere: " Banned in their other bots too.",
    stats: {
      content: "Content taken",
      different: (n) => plural(n, "different one", undefined, "en"),
      gate: "Gate passed",
      channelsThrough: (n) => `${plural(n, "channel", undefined, "en")} joined through it`,
      sponsor: "Sponsor joins",
      sponsorHint: "Campaigns they joined",
      days: "Days around",
      starts: (n) => `${plural(n, "start", undefined, "en")} in all`,
    },
    last30: "The last 30 days",
    daysWith: (n, bot) => `${plural(n, "day", undefined, "en")} with @${bot} this month.`,
    who: "Who they are",
    cameFrom: "Came from",
    firstSeen: "First seen",
    lastSeen: "Last seen",
    blockedBot: "Blocked the bot",
    otherBots: "Also uses",
    noOtherBot: "No other bot",
    bannedThere: " · banned",
    blockedThere: " · blocked",
    contentTaken: "Content taken",
    nothingYet: "Nothing yet.",
    head: { content: "Content", link: "Link", when: "When", channel: "Channel", how: "How", order: "Order", card: "Rate card", total: "Total", status: "Status" },
    noTag: "no tag",
    channelsJoined: "Channels joined",
    noJoins: "No channel joins counted for them.",
    throughGate: "Through the gate",
    sponsor: "Sponsor",
    leftAgain: " · left again",
    adOrders: "Ad orders",
    paid: (amount) => `${amount} paid`,
    noOrders: "They haven’t ordered an ad.",
  },
  fa: {
    used: "از ربات استفاده کرد",
    away: "نبود",
    today: "امروز",
    banTitle: (name) => `${name} محروم شود؟`,
    banDescription: (bot) =>
      `${ltr(`@${bot}`)} دیگر جوابش را نمی‌دهد: ${ltr("/start")} فقط متن «محروم» را می‌گیرد (می‌توانید آن را در صفحهٔ پیام‌های ربات تغییر دهید) و ارسال‌های همگانی او را کنار می‌گذارند.`,
    banned: (name) => `${name} محروم شد`,
    reason: "دلیل",
    reasonHint: "فقط شما و تیمتان آن را می‌بینید.",
    reasonPlaceholder: "چه اتفاقی افتاد",
    everyBot: "در همهٔ ربات‌ها",
    alsoUses: (bots) => `از ${bots} هم استفاده می‌کند.`,
    banEverywhere: "محروم کردن در همهٔ ربات‌ها",
    cancel: "انصراف",
    ban: "محروم کردن",
    messageTitle: (name) => `پیام به ${name}`,
    messageDescription: (bot) => `از ${ltr(`@${bot}`)}، همین حالا. فقط او آن را می‌گیرد.`,
    onItsWay: "در راه است",
    message: "پیام",
    messagePlaceholder: "سلام {first_name}، …",
    messageHint: "{first_name} به نام کوچکش تبدیل می‌شود.",
    send: "ارسال",
    notFound: "پیدا نشد",
    allUsers: "همهٔ کاربران",
    users: "کاربران",
    telegramId: "شناسهٔ تلگرام",
    copyId: "کپی شناسهٔ تلگرام",
    id: (id) => `شناسه ${id}`,
    blockedTitle: "ربات را مسدود کرده",
    canUseAgain: (name) => `${name} دوباره می‌تواند از ربات استفاده کند`,
    unban: "رفع محرومیت",
    bannedLine: (when, by) => `${when}${by ? ` توسط ${by}` : ""} محروم شد.`,
    noReason: "دلیلی ثبت نشده.",
    bannedElsewhere: " در ربات‌های دیگرش هم محروم است.",
    stats: {
      content: "محتوای گرفته‌شده",
      different: (n) => `${count(n, "fa")} محتوای متفاوت`,
      gate: "رد شدن از قفل",
      channelsThrough: (n) => `${count(n, "fa")} کانال از طریق آن عضو شد`,
      sponsor: "عضویت‌های اسپانسر",
      sponsorHint: "کمپین‌هایی که در آن‌ها عضو شد",
      days: "روزهای حضور",
      starts: (n) => `${count(n, "fa")} استارت در کل`,
    },
    last30: "30 روز گذشته",
    daysWith: (n, bot) => `${count(n, "fa")} روز با ${ltr(`@${bot}`)} در این 30 روز.`,
    who: "مشخصات",
    cameFrom: "از کجا آمده",
    firstSeen: "اولین بازدید",
    lastSeen: "آخرین بازدید",
    blockedBot: "ربات را مسدود کرد",
    otherBots: "ربات‌های دیگر",
    noOtherBot: "ربات دیگری نه",
    bannedThere: " · محروم",
    blockedThere: " · مسدودکرده",
    contentTaken: "محتوای گرفته‌شده",
    nothingYet: "هنوز هیچ.",
    head: { content: "محتوا", link: "لینک", when: "زمان", channel: "کانال", how: "چطور", order: "سفارش", card: "تعرفه", total: "مبلغ کل", status: "وضعیت" },
    noTag: "بدون برچسب",
    channelsJoined: "کانال‌هایی که عضو شد",
    noJoins: "عضویتی در کانال برایش شمرده نشده.",
    throughGate: "از طریق قفل عضویت",
    sponsor: "اسپانسر",
    leftAgain: " · دوباره خارج شد",
    adOrders: "سفارش‌های تبلیغ",
    paid: (amount) => `${amount} پرداخت‌شده`,
    noOrders: "هنوز تبلیغی سفارش نداده.",
  },
};

const handle = (username: string, lang: Lang) => (lang === "fa" ? ltr(`@${username}`) : `@${username}`);

function Cell({ title, aside, children, flush, className }: { title: string; aside?: React.ReactNode; children: React.ReactNode; flush?: boolean; className?: string }) {
  return (
    <section className={cn("min-w-0 bg-background", flush ? "pt-6 pb-2" : "px-6 py-6 sm:px-7", className)}>
      <div className={cn("mb-4 flex min-h-8 flex-wrap items-center justify-between gap-3", flush && "px-6 sm:px-7")}>
        <h2 className="font-mono text-xs tracking-wide text-subtle uppercase">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Quiet({ children }: { children: React.ReactNode }) {
  return <p className="px-6 pt-1 pb-6 text-[13px] leading-relaxed text-muted-foreground sm:px-7">{children}</p>;
}

/** The last 30 days as a strip of squares, filled where they used the bot: left to right in either language, like a time track. */
function ActivityStrip({ days }: { days: UserProfile["activity"] }) {
  const lang = useLang();
  const t = COPY[lang];
  const label = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString(LOCALE[lang], { month: "short", day: "numeric", timeZone: "UTC" });
  return (
    <div dir="ltr">
      <div className="grid grid-cols-[repeat(30,minmax(0,1fr))] gap-[3px]">
        {days.map((d) => (
          <Tooltip key={d.day} content={`${label(d.day)}: ${d.count ? t.used : t.away}`}>
            <span className={cn("h-8 rounded-[3px]", d.count ? "bg-blue" : "bg-muted")} />
          </Tooltip>
        ))}
      </div>
      <div className="mt-2 flex justify-between font-mono text-[10.5px] text-subtle">
        <span>{days.length ? label(days[0].day) : ""}</span>
        <span>{t.today}</span>
      </div>
    </div>
  );
}

function BanDialog({ profile, open, onOpenChange }: { profile: UserProfile; open: boolean; onOpenChange: (open: boolean) => void }) {
  const lang = useLang();
  const t = COPY[lang];
  const { user } = profile;
  const [reason, setReason] = React.useState("");
  const [everywhere, setEverywhere] = React.useState(false);
  const ban = useUserMutation(() => banUser(user.botId, user.userId, reason, everywhere));
  const name = displayName(user);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={t.banTitle(name)} description={t.banDescription(user.botUsername)}>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            ban.mutate(undefined, {
              onSuccess: () => {
                toast.success(t.banned(name));
                onOpenChange(false);
              },
              onError: (error) => toast.error(errorMessage(error)),
            });
          }}
        >
          <Field label={t.reason} hint={t.reasonHint} error={ban.error instanceof ApiError ? ban.error.fields.reason : undefined}>
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={300} placeholder={t.reasonPlaceholder} />
          </Field>
          {profile.otherBots.length > 0 && (
            <label className="flex items-center justify-between gap-4 rounded-xl border border-border px-4 py-3">
              <span>
                <span className="block text-[13.5px] font-medium">{t.everyBot}</span>
                <span className="block text-[12.5px] text-muted-foreground">
                  {t.alsoUses(profile.otherBots.map((b) => handle(b.username, lang)).join(lang === "fa" ? "، " : ", "))}
                </span>
              </span>
              <Switch checked={everywhere} onCheckedChange={setEverywhere} aria-label={t.banEverywhere} />
            </label>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t.cancel}
            </Button>
            <Button type="submit" variant="danger" loading={ban.isPending}>
              <Ban /> {t.ban}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function MessageDialog({ profile, open, onOpenChange }: { profile: UserProfile; open: boolean; onOpenChange: (open: boolean) => void }) {
  const lang = useLang();
  const t = COPY[lang];
  const { user } = profile;
  const [text, setText] = React.useState("");
  const send = useUserMutation(() => messageUser(user.botId, user.userId, text));
  const serverError = send.error instanceof ApiError ? send.error.fields.text : undefined;
  const problem = htmlProblem(text, 4096, ["first_name"]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent wide title={t.messageTitle(displayName(user))} description={t.messageDescription(user.botUsername)}>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            send.mutate(undefined, {
              onSuccess: () => {
                toast.success(t.onItsWay);
                setText("");
                onOpenChange(false);
              },
              onError: (error) => {
                if (!(error instanceof ApiError && error.fields.text)) toast.error(errorMessage(error));
              },
            });
          }}
        >
          <HtmlEditor
            label={t.message}
            value={text}
            onChange={setText}
            limit={4096}
            variables={["first_name"]}
            error={serverError}
            placeholder={t.messagePlaceholder}
            hint={t.messageHint}
          />
          {text.trim() && !problem && (
            <div dir="auto" className="rounded-xl border border-border bg-muted px-4 py-3 text-[13.5px] leading-relaxed whitespace-pre-wrap">
              <TelegramText template={text} values={{ first_name: user.firstName }} />
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t.cancel}
            </Button>
            <Button type="submit" variant="blue" disabled={!text.trim() || !!problem} loading={send.isPending}>
              <MessageSquareText /> {t.send}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function UserProfileView({ botId, userId }: { botId: string; userId: string }) {
  const lang = useLang();
  const shopCoin = useShopCoin();
  const t = COPY[lang];
  const { data: me } = useMe();
  const { data: profile, isLoading, error } = useUserProfile(botId, userId);
  const [banning, setBanning] = React.useState(false);
  const [writing, setWriting] = React.useState(false);
  const unban = useUserMutation((everywhere: boolean) => unbanUser(botId, Number(userId), everywhere));
  const canManage = !!me?.user.can.manage;
  const timeZone = me?.workspace.timeZone ?? "UTC";

  if (isLoading || (!profile && !error))
    return (
      <PageSection>
        <Skeleton className="mb-6 h-24 w-2/3" />
        <Skeleton className="h-64" />
      </PageSection>
    );
  if (!profile)
    return (
      <PageSection>
        <div className="relative border border-border">
          <Corners />
          <EmptyState
            icon={<UserX />}
            title={t.notFound}
            description={errorMessage(error)}
            action={
              <Button asChild variant="secondary">
                <Link href="/users">
                  <ArrowLeft /> {t.allUsers}
                </Link>
              </Button>
            }
          />
        </div>
      </PageSection>
    );

  const { user, numbers } = profile;
  const name = displayName(user);
  const came = cameFrom(user, lang);
  const bannedElsewhere = profile.otherBots.some((b) => b.bannedAt);

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <Link href="/users" className="inline-flex items-center gap-1.5 hover:text-foreground">
              <ArrowLeft className="size-3.5" /> {t.users}
            </Link>
            <span className="text-border-strong">/</span>
            <Badge tone="outline">
              <span dir="ltr">@{user.botUsername}</span>
            </Badge>
            <UserBadges user={user} />
          </>
        }
        title={
          <span className="flex items-center gap-4">
            <Avatar name={name} size={52} className="hidden sm:grid" />
            <span dir="auto">{name}</span>
          </span>
        }
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[13px]">
            {user.username && (
              <a dir="ltr" href={`https://t.me/${user.username}`} target="_blank" rel="noreferrer" className="hover:text-blue-text">
                @{user.username}
              </a>
            )}
            <button type="button" onClick={() => copyText(String(user.userId), t.telegramId)} className="inline-flex items-center gap-1 hover:text-foreground" title={t.copyId}>
              {t.id(user.userId)} <Copy className="size-3" />
            </button>
            {user.language && <span>{user.language}</span>}
          </span>
        }
        actions={
          canManage ? (
            <>
              <Button variant="secondary" disabled={!!user.blockedAt || !!user.bannedAt} onClick={() => setWriting(true)} title={user.blockedAt ? t.blockedTitle : undefined}>
                <MessageSquareText /> {t.message}
              </Button>
              {user.bannedAt ? (
                <Button
                  variant="secondary"
                  loading={unban.isPending}
                  onClick={() =>
                    unban.mutate(bannedElsewhere, {
                      onSuccess: () => toast.success(t.canUseAgain(name)),
                      onError: (e) => toast.error(errorMessage(e)),
                    })
                  }
                >
                  <ShieldCheck /> {t.unban}
                </Button>
              ) : (
                <Button variant="danger-ghost" onClick={() => setBanning(true)}>
                  <Ban /> {t.ban}
                </Button>
              )}
            </>
          ) : undefined
        }
      />

      {user.bannedAt && (
        <PageSection className="pb-0">
          <div className="flex items-start gap-3 rounded-xl border border-rose/25 bg-rose-soft px-5 py-3.5 text-[13.5px] text-rose-text">
            <Ban className="mt-0.5 size-4 shrink-0" />
            <span>
              <span className="font-medium">{t.bannedLine(dateTime(user.bannedAt, timeZone, lang), profile.bannedBy)}</span>{" "}
              {profile.banReason ? (
                <>
                  {lang === "fa" ? "«" : "“"}
                  <bdi>{profile.banReason}</bdi>
                  {lang === "fa" ? "»" : "”"}
                </>
              ) : (
                t.noReason
              )}
              {bannedElsewhere ? t.bannedElsewhere : ""}
            </span>
          </div>
        </PageSection>
      )}

      <PageSection className="pb-0">
        <div className="relative grid grid-cols-2 border border-border xl:grid-cols-4">
          <Corners />
          {[
            { label: t.stats.content, value: count(numbers.deliveries, lang), hint: t.stats.different(numbers.contents), tone: "blue" as const },
            { label: t.stats.gate, value: count(numbers.gatesPassed, lang), hint: t.stats.channelsThrough(numbers.channelJoins), tone: "green" as const },
            { label: t.stats.sponsor, value: count(numbers.sponsorJoins, lang), hint: t.stats.sponsorHint, tone: "amber" as const },
            { label: t.stats.days, value: count(numbers.activeDays, lang), hint: t.stats.starts(user.starts), tone: "neutral" as const },
          ].map((stat, i) => (
            <Reveal key={stat.label} delay={i * 0.05} className={cn("min-w-0 border-border px-5 py-6 sm:px-8", ["border-e border-b xl:border-b-0", "border-b xl:border-e xl:border-b-0", "border-e", ""][i])}>
              <Stat label={stat.label} value={stat.value} hint={stat.hint} tone={stat.tone} />
            </Reveal>
          ))}
        </div>
      </PageSection>

      <PageSection className="pb-0">
        <div className="relative">
          <Corners />
          <div className="grid grid-cols-1 gap-px border border-border bg-border lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <Cell title={t.last30}>
              <ActivityStrip days={profile.activity} />
              <p className="mt-4 text-[12.5px] text-muted-foreground">{t.daysWith(profile.activity.filter((d) => d.count).length, user.botUsername)}</p>
            </Cell>
            <Cell title={t.who}>
              <dl className="grid gap-2.5 text-[13px]">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">{t.cameFrom}</dt>
                  <dd className={came.mono ? "font-mono text-[12.5px]" : undefined}>{came.mono ? <bdi>{came.text}</bdi> : came.text}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">{t.firstSeen}</dt>
                  <dd>{dateTime(user.firstSeenAt, timeZone, lang)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">{t.lastSeen}</dt>
                  <dd>{dateTime(user.lastSeenAt, timeZone, lang)}</dd>
                </div>
                {user.blockedAt && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">{t.blockedBot}</dt>
                    <dd className="text-amber-text">{dateTime(user.blockedAt, timeZone, lang)}</dd>
                  </div>
                )}
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">{t.otherBots}</dt>
                  <dd className="text-end">
                    {profile.otherBots.length === 0
                      ? t.noOtherBot
                      : profile.otherBots.map((b) => (
                          <Link key={b.botId} href={`/users/${b.botId}/${user.userId}`} className="block hover:text-blue-text">
                            {handle(b.username, lang)}
                            {b.bannedAt ? t.bannedThere : b.blockedAt ? t.blockedThere : ""}
                          </Link>
                        ))}
                  </dd>
                </div>
              </dl>
            </Cell>
          </div>
        </div>
      </PageSection>

      <PageSection className="pb-0">
        <div className="relative">
          <Corners />
          <div className="grid grid-cols-1 gap-px border border-border bg-border lg:grid-cols-2">
            <Cell title={t.contentTaken} flush>
              {profile.content.length === 0 ? (
                <Quiet>{t.nothingYet}</Quiet>
              ) : (
                <Table>
                  <THead>
                    <TH>{t.head.content}</TH>
                    <TH className="hidden sm:table-cell">{t.head.link}</TH>
                    <TH align="right">{t.head.when}</TH>
                  </THead>
                  <tbody>
                    {profile.content.map((c, i) => (
                      <TRow key={`${c.contentId}-${i}`} href={c.removed ? undefined : `/content/${c.contentId}`}>
                        <TD className="max-w-[240px]">
                          <span className={cn("block truncate font-medium", c.removed && "font-normal text-muted-foreground")}>
                            <bdi>{c.title}</bdi>
                          </span>
                        </TD>
                        <TD className={cn("hidden text-[12px] text-muted-foreground sm:table-cell", (c.source || lang === "en") && "font-mono")}>{c.source ? <bdi>{c.source}</bdi> : t.noTag}</TD>
                        <TD align="right" className="text-[12.5px] whitespace-nowrap text-muted-foreground">
                          {dateTime(c.at, timeZone, lang)}
                        </TD>
                      </TRow>
                    ))}
                  </tbody>
                </Table>
              )}
            </Cell>
            <Cell title={t.channelsJoined} flush>
              {profile.channels.length === 0 && profile.campaigns.length === 0 ? (
                <Quiet>{t.noJoins}</Quiet>
              ) : (
                <Table>
                  <THead>
                    <TH>{t.head.channel}</TH>
                    <TH className="hidden sm:table-cell">{t.head.how}</TH>
                    <TH align="right">{t.head.when}</TH>
                  </THead>
                  <tbody>
                    {profile.channels.map((c, i) => (
                      <TRow key={`g-${c.channelId}-${i}`}>
                        <TD className="max-w-[220px]">
                          <span className="block truncate font-medium">
                            <bdi>{c.title}</bdi>
                          </span>
                          {c.username && <span className="block text-[12px] text-muted-foreground">{handle(c.username, lang)}</span>}
                        </TD>
                        <TD className="hidden text-[12.5px] text-muted-foreground sm:table-cell">{t.throughGate}</TD>
                        <TD align="right" className="text-[12.5px] whitespace-nowrap text-muted-foreground">
                          {dateTime(c.at, timeZone, lang)}
                        </TD>
                      </TRow>
                    ))}
                    {profile.campaigns.map((c) => (
                      <TRow key={`c-${c.campaignId}`} href={`/campaigns/${c.campaignId}`}>
                        <TD className="max-w-[220px]">
                          <span className="block truncate font-medium">
                            <bdi>{c.chatTitle}</bdi>
                          </span>
                          <span className="block truncate text-[12px] text-muted-foreground">
                            <bdi>{c.name}</bdi>
                          </span>
                        </TD>
                        <TD className="hidden text-[12.5px] text-muted-foreground sm:table-cell">
                          {t.sponsor}
                          {c.leftAt ? <span className="text-amber-text">{t.leftAgain}</span> : ""}
                        </TD>
                        <TD align="right" className="text-[12.5px] whitespace-nowrap text-muted-foreground">
                          {dateTime(c.joinedAt, timeZone, lang)}
                        </TD>
                      </TRow>
                    ))}
                  </tbody>
                </Table>
              )}
            </Cell>
          </div>
        </div>
      </PageSection>

      <PageSection>
        <div className="relative">
          <Corners />
          <div className="grid grid-cols-1 gap-px border border-border bg-border">
            <Cell title={t.adOrders} aside={moneyCoins(numbers.paid).length > 0 ? <span className="font-mono text-[12px] text-muted-foreground">{t.paid(moneyText(numbers.paid, shopCoin, lang))}</span> : undefined} flush>
              {profile.orders.length === 0 ? (
                <Quiet>{t.noOrders}</Quiet>
              ) : (
                <Table>
                  <THead>
                    <TH>{t.head.order}</TH>
                    <TH className="hidden sm:table-cell">{t.head.card}</TH>
                    <TH align="right">{t.head.total}</TH>
                    <TH className="hidden md:table-cell">{t.head.status}</TH>
                  </THead>
                  <tbody>
                    {profile.orders.map((o) => (
                      <TRow key={o.id} href={`/ad-shop/orders/${o.id}`}>
                        <TD>
                          <span className="font-mono text-[12.5px]">#{digits(lang, o.number)}</span>
                          <span className="block text-[12px] text-muted-foreground">{dateTime(o.createdAt, timeZone, lang)}</span>
                        </TD>
                        <TD className="hidden max-w-[260px] truncate sm:table-cell">
                          <bdi>{o.cardName}</bdi>
                        </TD>
                        <TD align="right" className="font-display tabular text-[17px] whitespace-nowrap">
                          {inCoin(o.total, o.coin, lang)}
                        </TD>
                        <TD className="hidden md:table-cell">
                          <Badge tone={orderStatusTones[o.status]} dot>
                            {statusLabel(o, lang)}
                          </Badge>
                        </TD>
                      </TRow>
                    ))}
                  </tbody>
                </Table>
              )}
            </Cell>
          </div>
        </div>
      </PageSection>

      {canManage && <BanDialog profile={profile} open={banning} onOpenChange={setBanning} />}
      {canManage && <MessageDialog profile={profile} open={writing} onOpenChange={setWriting} />}
    </>
  );
}
