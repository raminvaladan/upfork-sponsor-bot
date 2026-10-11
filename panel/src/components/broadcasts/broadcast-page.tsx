"use client";

import { AlertTriangle, ArrowLeft, Ban, Copy, Pause, Play, Send, Store, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { ChatPreview } from "@/components/bots/chat-preview";
import { useLang } from "@/components/i18n/lang-provider";
import { PageHeader, PageSection } from "@/components/shell/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, Stat } from "@/components/ui/data";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Corners } from "@/components/ui/marks";
import { Reveal } from "@/components/ui/reveal";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TD, TH, THead, TRow } from "@/components/ui/table";
import { errorMessage } from "@/lib/api";
import { useBots } from "@/lib/bots";
import {
  broadcastAction,
  broadcastStatusLabel,
  deleteBroadcast,
  isEveryone,
  mediaLabel,
  sampleName,
  segmentLine,
  statusTones,
  useBroadcast,
  useBroadcastMutation,
  type BroadcastDetail,
} from "@/lib/broadcasts";
import { count, plural } from "@/lib/format";
import { digits, ltr, type Copy as Words, type Lang } from "@/lib/i18n";
import { useMe } from "@/lib/session";
import { clock, dateTime, longDate } from "@/lib/time";
import { cn } from "@/lib/utils";
import { BroadcastEditor } from "./broadcast-editor";
import { ProgressBar } from "./broadcasts-view";

type Action = "pause" | "resume" | "cancel" | "duplicate";
type Linked = (link: (text: string) => React.ReactNode) => React.ReactNode;

const COPY: Words<{
  underMinute: string;
  aboutMin: (n: string) => string;
  aboutHours: (n: string) => string;
  done: Record<Exclude<Action, "duplicate">, string>;
  broadcasts: string;
  order: (n: string) => string;
  adShop: string;
  to: (segment: string, bots: string, everyone: boolean) => string;
  pause: string;
  resume: string;
  cancel: string;
  duplicate: string;
  delete: string;
  resumeOnceFixed: string;
  heading: { sending: string; paused: string; cancelled: string; done: string };
  reached: (n: number) => string;
  left: (eta: string, rate: number) => string;
  finished: (when: string) => string;
  pausedAt: (when: string) => string;
  legend: { sent: string; blocked: string; failed: string; queued: string; waiting: string; cancelled: string };
  stats: {
    audience: string;
    audienceHint: string;
    started: string;
    notYet: string;
    speed: string;
    speedValue: (rate: number) => string;
    speedHint: string;
    bots: string;
    allRunning: string;
    notRunning: (n: number) => string;
  };
  byBot: string;
  head: { bot: string; people: string; sent: string; progress: string };
  message: string;
  advertisersAd: Linked;
  silent: string;
  protect: string;
  created: (when: string) => string;
  cancelTitle: string;
  cancelDescription: (n: number) => string;
  keepGoing: string;
  cancelIt: string;
  notFound: string;
  all: string;
}> = {
  en: {
    underMinute: "under a minute",
    aboutMin: (n) => `about ${n} min`,
    aboutHours: (n) => `about ${n} h`,
    done: { pause: "Paused", resume: "Going again", cancel: "Cancelled" },
    broadcasts: "Broadcasts",
    order: (n) => `Order #${n}`,
    adShop: "An ad shop broadcast: the advertiser’s ad, to everyone who started the card’s bots.",
    to: (segment, bots) => `To ${segment.toLowerCase()}, through ${bots}.`,
    pause: "Pause",
    resume: "Resume",
    cancel: "Cancel",
    duplicate: "Duplicate",
    delete: "Delete",
    resumeOnceFixed: "Resume it once that’s fixed.",
    heading: { sending: "Going out", paused: "Paused", cancelled: "Stopped", done: "Done" },
    reached: (n) => `of ${plural(n, "person", "people", "en")} reached`,
    left: (eta, rate) => `${eta} left, ${rate} a second per bot`,
    finished: (when) => `Finished ${when}`,
    pausedAt: (when) => `Paused ${when}`,
    legend: { sent: "Sent", blocked: "Blocked the bot", failed: "Failed or skipped", queued: "In the queue", waiting: "Still to go", cancelled: "Cancelled" },
    stats: {
      audience: "Audience",
      audienceHint: "Worked out when it started",
      started: "Started",
      notYet: "Not yet",
      speed: "Speed",
      speedValue: (rate) => `${rate}/s`,
      speedHint: "Per bot, after its replies",
      bots: "Bots",
      allRunning: "All running",
      notRunning: (n) => `${n} not running`,
    },
    byBot: "By bot",
    head: { bot: "Bot", people: "People", sent: "Sent", progress: "Progress" },
    message: "The message",
    advertisersAd: (link) => <>The advertiser’s ad, exactly as on {link("its order’s page")}.</>,
    silent: "Silent · ",
    protect: "Protected · ",
    created: (when) => `Created ${when}`,
    cancelTitle: "Cancel this broadcast?",
    cancelDescription: (n) =>
      `${plural(n, "person", "people", "en")} haven’t had it yet and won’t. What already went out stays. This can’t be undone; you can duplicate it later.`,
    keepGoing: "Keep going",
    cancelIt: "Cancel it",
    notFound: "Not found",
    all: "All broadcasts",
  },
  fa: {
    underMinute: "کمتر از یک دقیقه",
    aboutMin: (n) => `حدود ${n} دقیقه`,
    aboutHours: (n) => `حدود ${n} ساعت`,
    done: { pause: "متوقف شد", resume: "دوباره در جریان است", cancel: "لغو شد" },
    broadcasts: "ارسال همگانی",
    order: (n) => `سفارش #${n}`,
    adShop: "ارسال همگانی فروشگاه تبلیغات: تبلیغ تبلیغ‌دهنده، برای همهٔ کسانی که ربات‌های این تعرفه را استارت کرده‌اند.",
    to: (segment, bots, everyone) => `برای ${everyone ? segment : `کسانی که ${segment}`}، از طریق ${bots}.`,
    pause: "توقف",
    resume: "ادامه",
    cancel: "لغو",
    duplicate: "تکثیر",
    delete: "حذف",
    resumeOnceFixed: "وقتی درست شد، ادامه‌اش دهید.",
    heading: { sending: "در حال ارسال", paused: "متوقف", cancelled: "لغوشده", done: "تمام‌شده" },
    reached: (n) => `از ${count(n, "fa")} نفر رسید`,
    left: (eta, rate) => `${eta} مانده، ${digits("fa", rate)} پیام در ثانیه برای هر ربات`,
    finished: (when) => `پایان ${when}`,
    pausedAt: (when) => `توقف ${when}`,
    legend: { sent: "ارسال‌شده", blocked: "ربات را مسدود کرده", failed: "ناموفق یا ردشده", queued: "در صف", waiting: "باقی‌مانده", cancelled: "لغوشده" },
    stats: {
      audience: "مخاطبان",
      audienceHint: "هنگام شروع حساب شد",
      started: "شروع",
      notYet: "هنوز نه",
      speed: "سرعت",
      speedValue: (rate) => digits("fa", rate),
      speedHint: "پیام در ثانیه برای هر ربات، بعد از پاسخ‌هایش",
      bots: "ربات‌ها",
      allRunning: "همه در حال اجرا",
      notRunning: (n) => `${count(n, "fa")} در حال اجرا نیست`,
    },
    byBot: "به تفکیک ربات",
    head: { bot: "ربات", people: "افراد", sent: "ارسال‌شده", progress: "پیشرفت" },
    message: "پیام",
    advertisersAd: (link) => <>تبلیغ تبلیغ‌دهنده، دقیقاً مثل {link("صفحهٔ سفارشش")}.</>,
    silent: "بی‌صدا · ",
    protect: "محافظت‌شده · ",
    created: (when) => `ساخته‌شده ${when}`,
    cancelTitle: "این ارسال لغو شود؟",
    cancelDescription: (n) => `${count(n, "fa")} نفر هنوز آن را نگرفته‌اند و دیگر نمی‌گیرند. آنچه فرستاده شده می‌ماند. این کار برگشت‌پذیر نیست؛ بعداً می‌توانید آن را تکثیر کنید.`,
    keepGoing: "ادامه بده",
    cancelIt: "لغوش کن",
    notFound: "پیدا نشد",
    all: "همهٔ ارسال‌ها",
  },
};

const handle = (username: string, lang: Lang) => (lang === "fa" ? ltr(`@${username}`) : `@${username}`);

/** "about 3 min", "under a minute": what's left at the broadcast's pace. */
function timeLeft(people: number, perSecond: number, lang: Lang) {
  const t = COPY[lang];
  if (people <= 0 || perSecond <= 0) return null;
  const seconds = people / perSecond;
  if (seconds < 60) return t.underMinute;
  const minutes = Math.round(seconds / 60);
  return minutes < 90 ? t.aboutMin(digits(lang, minutes)) : t.aboutHours(digits(lang, Math.round(minutes / 60)));
}

function Progress({ detail }: { detail: BroadcastDetail }) {
  const lang = useLang();
  const t = COPY[lang];
  const router = useRouter();
  const { data: me } = useMe();
  const { data: list } = useBots();
  const b = detail.broadcast;
  const p = detail.progress;
  const timeZone = me?.workspace.timeZone ?? "UTC";
  const canManage = !!me?.user.can.manage;
  const [cancelling, setCancelling] = React.useState(false);
  const act = useBroadcastMutation((action: Action) => broadcastAction(b.id, action));
  const remove = useBroadcastMutation(() => deleteBroadcast(b.id));
  const running = b.bots.filter((x) => x.running).length;
  const left = p.waiting + p.queued;
  const eta = b.status === "sending" ? timeLeft(left, b.rate * Math.max(1, running), lang) : null;
  const pct = b.audience ? Math.round(((b.sent + b.failed + b.blocked + b.skipped) / b.audience) * 100) : 100;
  const previewBot = list?.bots.find((x) => x.id === b.bots[0]?.id);
  const mediaSrc = detail.media && !b.orderNumber ? `/api/broadcasts/${b.id}/media` : null;

  const run = (action: Action) =>
    act.mutate(action, {
      onSuccess: (next) => {
        if (action === "duplicate") router.push(`/broadcasts/${next.broadcast.id}`);
        else toast.success(t.done[action]);
        setCancelling(false);
      },
      onError: (e) => toast.error(errorMessage(e)),
    });

  const orderLink = (text: string) =>
    b.orderId ? (
      <Link href={`/ad-shop/orders/${b.orderId}`} className="text-blue-text hover:underline">
        {text}
      </Link>
    ) : (
      text
    );

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <Link href="/broadcasts" className="inline-flex items-center gap-1.5 hover:text-foreground">
              <ArrowLeft className="size-3.5" /> {t.broadcasts}
            </Link>
            <span className="text-border-strong">/</span>
            <Badge tone={statusTones[b.status]} dot={b.status === "sending"} pulse={b.status === "sending"}>
              {broadcastStatusLabel(b.status, lang)}
            </Badge>
            {b.orderId && (
              <Link href={`/ad-shop/orders/${b.orderId}`} className="inline-flex items-center gap-1.5 hover:text-foreground">
                <Store className="size-3.5" /> {t.order(digits(lang, b.orderNumber ?? 0))}
              </Link>
            )}
          </>
        }
        title={b.name}
        description={
          b.orderNumber ? t.adShop : t.to(segmentLine(b.segment, {}, lang), b.bots.map((x) => handle(x.username, lang)).join(lang === "fa" ? "، " : ", "), isEveryone(b.segment))
        }
        actions={
          canManage ? (
            <>
              {b.status === "sending" && (
                <Button variant="secondary" loading={act.isPending && act.variables === "pause"} onClick={() => run("pause")}>
                  <Pause /> {t.pause}
                </Button>
              )}
              {b.status === "paused" && (
                <Button variant="blue" loading={act.isPending && act.variables === "resume"} onClick={() => run("resume")}>
                  <Play /> {t.resume}
                </Button>
              )}
              {(b.status === "sending" || b.status === "paused") && (
                <Button variant="danger-ghost" onClick={() => setCancelling(true)}>
                  <Ban /> {t.cancel}
                </Button>
              )}
              {!b.orderNumber && (
                <Button variant="secondary" loading={act.isPending && act.variables === "duplicate"} onClick={() => run("duplicate")}>
                  <Copy /> {t.duplicate}
                </Button>
              )}
              {!b.orderNumber && (b.status === "done" || b.status === "cancelled") && (
                <Button
                  size="icon"
                  variant="danger-ghost"
                  aria-label={t.delete}
                  loading={remove.isPending}
                  onClick={() =>
                    remove.mutate(undefined, {
                      onSuccess: () => router.push("/broadcasts"),
                      onError: (e) => toast.error(errorMessage(e)),
                    })
                  }
                >
                  <Trash2 />
                </Button>
              )}
            </>
          ) : undefined
        }
      />

      {b.problem && (
        <PageSection className="pb-0">
          <div className="flex items-start gap-3 rounded-xl border border-amber/30 bg-amber-soft px-5 py-3.5 text-[13.5px] text-amber-text">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span>
              <span className="font-medium">
                <bdi>{b.problem}</bdi>
              </span>{" "}
              {b.status === "paused" ? t.resumeOnceFixed : ""}
            </span>
          </div>
        </PageSection>
      )}

      <PageSection className="pb-0">
        <div className="relative border border-border">
          <Corners />
          <div className="grid gap-5 px-6 py-7 sm:px-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="font-mono text-xs tracking-wide text-subtle uppercase">
                  {b.status === "sending" ? t.heading.sending : b.status === "paused" ? t.heading.paused : b.status === "cancelled" ? t.heading.cancelled : t.heading.done}
                </div>
                <div className="mt-2 flex items-baseline gap-3">
                  <span className="font-display tabular text-[clamp(44px,6vw,64px)] leading-none font-medium">{count(b.sent, lang)}</span>
                  <span className="text-[15px] text-muted-foreground">{t.reached(b.audience)}</span>
                </div>
              </div>
              <div className="text-end text-[13px] text-muted-foreground">
                <div className="font-display tabular text-[26px] text-foreground">{digits(lang, `${pct}%`)}</div>
                {eta
                  ? t.left(eta, b.rate)
                  : b.finishedAt
                    ? t.finished(dateTime(b.finishedAt, timeZone, lang))
                    : b.pausedAt
                      ? t.pausedAt(dateTime(b.pausedAt, timeZone, lang))
                      : ""}
              </div>
            </div>
            <ProgressBar row={b} className="h-2.5" />
            <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-[12.5px] text-muted-foreground">
              {[
                { label: t.legend.sent, value: p.sent, tone: "bg-green" },
                { label: t.legend.blocked, value: p.blocked, tone: "bg-amber" },
                { label: t.legend.failed, value: p.failed + p.skipped, tone: "bg-rose" },
                { label: t.legend.queued, value: p.queued, tone: "bg-blue" },
                { label: t.legend.waiting, value: p.waiting, tone: "bg-border-strong" },
                ...(p.cancelled ? [{ label: t.legend.cancelled, value: p.cancelled, tone: "bg-muted-strong" }] : []),
              ].map((x) => (
                <span key={x.label} className="inline-flex items-center gap-2">
                  <span className={cn("size-2 rounded-full", x.tone)} />
                  {x.label} <span className="font-mono text-foreground tabular">{count(x.value, lang)}</span>
                </span>
              ))}
            </div>
          </div>
        </div>
      </PageSection>

      <PageSection>
        <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_400px]">
          <div className="grid gap-8">
            <div className="relative grid grid-cols-2 border border-border xl:grid-cols-4">
              <Corners />
              {[
                { label: t.stats.audience, value: count(b.audience, lang), hint: t.stats.audienceHint, tone: "neutral" as const },
                {
                  label: t.stats.started,
                  value: b.startedAt ? clock(timeZone, new Date(b.startedAt), lang) : "–",
                  hint: b.startedAt ? longDate(timeZone, new Date(b.startedAt), lang) : t.stats.notYet,
                  tone: "blue" as const,
                },
                { label: t.stats.speed, value: t.stats.speedValue(b.rate), hint: t.stats.speedHint, tone: "green" as const },
                {
                  label: t.stats.bots,
                  value: digits(lang, b.bots.length),
                  hint: running === b.bots.length ? t.stats.allRunning : t.stats.notRunning(b.bots.length - running),
                  tone: running === b.bots.length ? ("neutral" as const) : ("rose" as const),
                },
              ].map((stat, i) => (
                <Reveal key={stat.label} delay={i * 0.05} className={cn("min-w-0 border-border px-5 py-6 sm:px-7", ["border-e border-b xl:border-b-0", "border-b xl:border-e xl:border-b-0", "border-e", ""][i])}>
                  <Stat label={stat.label} value={stat.value} hint={stat.hint} tone={stat.tone} />
                </Reveal>
              ))}
            </div>

            {detail.perBot.length > 0 && (
              <div className="relative border border-border">
                <Corners />
                <div className="px-6 pt-6 pb-3 font-mono text-xs tracking-wide text-subtle uppercase sm:px-7">{t.byBot}</div>
                <Table>
                  <THead>
                    <TH>{t.head.bot}</TH>
                    <TH align="right">{t.head.people}</TH>
                    <TH align="right">{t.head.sent}</TH>
                    <TH className="w-[35%]">{t.head.progress}</TH>
                  </THead>
                  <tbody>
                    {detail.perBot.map((x) => (
                      <TRow key={x.botId} href={`/bots/${x.botId}`}>
                        <TD className="font-medium">
                          <span dir="ltr">@{x.username}</span>
                        </TD>
                        <TD align="right" className="tabular">
                          {count(x.audience, lang)}
                        </TD>
                        <TD align="right" className="tabular">
                          {count(x.sent, lang)}
                        </TD>
                        <TD>
                          <span className="block h-1.5 overflow-hidden rounded-full bg-muted">
                            <span className="block h-full rounded-full bg-green transition-[width] duration-700" style={{ width: `${x.audience ? (x.sent / x.audience) * 100 : 0}%` }} />
                          </span>
                        </TD>
                      </TRow>
                    ))}
                  </tbody>
                </Table>
              </div>
            )}
          </div>

          <aside className="grid gap-3 xl:sticky xl:top-20">
            <div className="font-mono text-xs tracking-wide text-subtle uppercase">{t.message}</div>
            {previewBot && !b.orderNumber ? (
              <ChatPreview
                bot={previewBot}
                messages={[
                  {
                    key: "m",
                    from: "bot",
                    media: mediaSrc ? (
                      detail.media?.kind === "video" ? (
                        <video src={mediaSrc} muted playsInline loop autoPlay />
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element -- served by our API with the session cookie
                        <img src={mediaSrc} alt="" />
                      )
                    ) : undefined,
                    html: b.text ?? undefined,
                    values: { first_name: sampleName(b.text) },
                    buttons: detail.buttons.map((x, i) => ({ key: String(i), text: x.text, url: true })),
                  },
                ]}
              />
            ) : (
              <div className="rounded-2xl border border-border bg-card p-5 text-[13.5px] leading-relaxed text-muted-foreground">{t.advertisersAd(orderLink)}</div>
            )}
            <p className="text-[12px] text-muted-foreground">
              {detail.media ? `${mediaLabel(detail.media.kind, lang)} · ` : ""}
              {detail.silent ? t.silent : ""}
              {detail.protect ? t.protect : ""}
              {t.created(dateTime(b.createdAt, timeZone, lang))}
            </p>
          </aside>
        </div>
      </PageSection>

      <Dialog open={cancelling} onOpenChange={setCancelling}>
        <DialogContent title={t.cancelTitle} description={t.cancelDescription(left)}>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setCancelling(false)}>
              {t.keepGoing}
            </Button>
            <Button variant="danger" loading={act.isPending && act.variables === "cancel"} onClick={() => run("cancel")}>
              <Ban /> {t.cancelIt}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/**
 * A broadcast's page: the composer while it's a draft or scheduled, its progress once it has started. A new one keeps
 * the same composer when it's first saved and gets its id, so nothing in it (an upload under way) is lost.
 */
export function BroadcastPage({ id }: { id: string | null }) {
  const t = COPY[useLang()];
  const [current, setCurrent] = React.useState(id);
  const { data, error } = useBroadcast(current);
  const created = (next: string) => {
    setCurrent(next);
    window.history.replaceState(null, "", `/broadcasts/${next}`);
  };
  const editable = !data || ((data.broadcast.status === "draft" || data.broadcast.status === "scheduled") && !data.broadcast.orderNumber);
  if (id === null && editable) return <BroadcastEditor detail={data} onCreated={created} />;
  if (!data && !error)
    return (
      <PageSection>
        <Skeleton className="mb-6 h-24 w-2/3" />
        <Skeleton className="h-96" />
      </PageSection>
    );
  if (!data)
    return (
      <PageSection>
        <div className="relative border border-border">
          <Corners />
          <EmptyState
            icon={<Send />}
            title={t.notFound}
            description={errorMessage(error)}
            action={
              <Button asChild variant="secondary">
                <Link href="/broadcasts">
                  <ArrowLeft /> {t.all}
                </Link>
              </Button>
            }
          />
        </div>
      </PageSection>
    );
  return editable ? <BroadcastEditor detail={data} onCreated={created} /> : <Progress detail={data} />;
}
