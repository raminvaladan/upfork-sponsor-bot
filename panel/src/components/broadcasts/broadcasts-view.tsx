"use client";

import { AlertTriangle, CalendarClock, Image as ImageIcon, Plus, Send, Store } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { useLang } from "@/components/i18n/lang-provider";
import { PageHeader, PageSection } from "@/components/shell/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/data";
import { Corners } from "@/components/ui/marks";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TD, TH, THead, TRow } from "@/components/ui/table";
import { useBotScope } from "@/lib/bot-scope";
import { broadcastStatusLabel, handled, segmentLine, statusTones, useBroadcasts, type BroadcastRow, type BroadcastTab } from "@/lib/broadcasts";
import { count } from "@/lib/format";
import { digits, type Copy } from "@/lib/i18n";
import { useMe } from "@/lib/session";
import { dateTime } from "@/lib/time";
import { cn } from "@/lib/utils";

const COPY: Copy<{
  since: (when: string) => string;
  edited: (when: string) => string;
  empties: Record<BroadcastTab, string>;
  goingOut: (n: number) => string;
  nothingGoing: string;
  title: string;
  description: string;
  newBroadcast: string;
  show: string;
  tabs: Record<BroadcastTab, string>;
  none: string;
  nothingHere: string;
  head: { broadcast: string; status: string; bots: string; reach: string; when: string };
  adOrder: (n: string) => string;
  sentOf: (audience: string) => string;
  notSent: string;
  countedLater: string;
}> = {
  en: {
    since: (when) => `Since ${when}`,
    edited: (when) => `Edited ${when}`,
    empties: {
      all: "Write once, and every bot you pick sends it to its people, a few a second, always after its replies to people using it.",
      active: "Nothing is going out right now.",
      scheduled: "Nothing waits for a later time.",
      drafts: "No drafts. Start one and come back to it any time.",
      done: "Broadcasts that went out, or were cancelled, show here with their numbers.",
    },
    goingOut: (n) => `${n} going out now`,
    nothingGoing: "Nothing going out",
    title: "Broadcasts",
    description:
      "Message everyone who started your bots, or just some of them: with their name, a picture or video and link buttons. Pause, resume or cancel while it goes; ad shop broadcasts show here too.",
    newBroadcast: "New broadcast",
    show: "Show",
    tabs: { all: "All", active: "Going out", scheduled: "Scheduled", drafts: "Drafts", done: "Sent" },
    none: "No broadcasts yet",
    nothingHere: "Nothing here",
    head: { broadcast: "Broadcast", status: "Status", bots: "Bots", reach: "Reach", when: "When" },
    adOrder: (n) => `Ad shop · order #${n}`,
    sentOf: (audience) => ` of ${audience} sent`,
    notSent: "Not sent yet",
    countedLater: "Counted when it starts",
  },
  fa: {
    since: (when) => `از ${when}`,
    edited: (when) => `ویرایش ${when}`,
    empties: {
      all: "یک بار بنویسید، و هر رباتی که انتخاب کنید آن را برای افرادش می‌فرستد، چند پیام در ثانیه، همیشه بعد از پاسخ به کسانی که با آن کار می‌کنند.",
      active: "الان چیزی در حال ارسال نیست.",
      scheduled: "چیزی برای زمان بعدی منتظر نیست.",
      drafts: "پیش‌نویسی نیست. یکی شروع کنید و هر وقت خواستید برگردید سراغش.",
      done: "ارسال‌هایی که فرستاده یا لغو شدند اینجا با اعدادشان دیده می‌شوند.",
    },
    goingOut: (n) => `${count(n, "fa")} ارسال در جریان`,
    nothingGoing: "چیزی در حال ارسال نیست",
    title: "ارسال همگانی",
    description:
      "به همهٔ کسانی که ربات‌هایتان را استارت کرده‌اند، یا فقط بعضی از آن‌ها، پیام بدهید: با نامشان، یک تصویر یا ویدیو و دکمه‌های لینک. در حین ارسال متوقف کنید، ادامه دهید یا لغو کنید؛ ارسال‌های همگانی فروشگاه تبلیغات هم اینجا دیده می‌شوند.",
    newBroadcast: "ارسال همگانی جدید",
    show: "نمایش",
    tabs: { all: "همه", active: "در حال ارسال", scheduled: "زمان‌بندی‌شده", drafts: "پیش‌نویس‌ها", done: "ارسال‌شده" },
    none: "هنوز ارسال همگانی‌ای نیست",
    nothingHere: "اینجا چیزی نیست",
    head: { broadcast: "ارسال", status: "وضعیت", bots: "ربات‌ها", reach: "دسترسی", when: "زمان" },
    adOrder: (n) => `فروشگاه تبلیغات · سفارش #${n}`,
    sentOf: (audience) => ` از ${audience} ارسال شد`,
    notSent: "هنوز ارسال نشده",
    countedLater: "با شروع ارسال شمرده می‌شود",
  },
};

/** Sent, failed or blocked, and still to go, as one bar: green for sent, the rest in their colours, then what's left. */
export function ProgressBar({ row, className }: { row: Pick<BroadcastRow, "audience" | "sent" | "failed" | "blocked" | "skipped" | "status">; className?: string }) {
  const total = Math.max(1, row.audience);
  const parts = [
    { value: row.sent, tone: "bg-green" },
    { value: row.blocked, tone: "bg-amber" },
    { value: row.failed + row.skipped, tone: "bg-rose" },
  ];
  return (
    <div className={cn("relative h-1.5 overflow-hidden rounded-full bg-muted", className)} role="progressbar" aria-valuemin={0} aria-valuemax={row.audience} aria-valuenow={handled(row)}>
      <div className="flex h-full">
        {parts.map((p, i) =>
          p.value > 0 ? (
            <span key={i} className={cn("h-full transition-[width] duration-700 ease-out", p.tone)} style={{ width: `${(p.value / total) * 100}%` }} />
          ) : null,
        )}
      </div>
      {row.status === "sending" && (
        <span className="absolute inset-y-0 inset-e-0 w-1/3 animate-pulse bg-gradient-to-l from-blue/20 to-transparent rtl:bg-gradient-to-r" />
      )}
    </div>
  );
}

function When({ row, timeZone }: { row: BroadcastRow; timeZone: string }) {
  const lang = useLang();
  const t = COPY[lang];
  if (row.status === "scheduled" && row.scheduledAt)
    return (
      <span className="inline-flex items-center gap-1.5 text-blue-text">
        <CalendarClock className="size-3.5" /> {dateTime(row.scheduledAt, timeZone, lang)}
      </span>
    );
  if (row.finishedAt) return <>{dateTime(row.finishedAt, timeZone, lang)}</>;
  if (row.startedAt) return <>{t.since(dateTime(row.startedAt, timeZone, lang))}</>;
  return <>{t.edited(dateTime(row.updatedAt, timeZone, lang))}</>;
}

export function BroadcastsView() {
  const lang = useLang();
  const t = COPY[lang];
  const { data: me } = useMe();
  const { botId } = useBotScope();
  const [tab, setTab] = React.useState<BroadcastTab>("all");
  const { data, isLoading, isPlaceholderData } = useBroadcasts(tab, botId);
  const { data: all } = useBroadcasts("active", botId);
  const canManage = !!me?.user.can.manage;
  const timeZone = me?.workspace.timeZone ?? "UTC";
  const sending = all?.filter((b) => b.status === "sending").length ?? 0;

  return (
    <>
      <PageHeader
        eyebrow={
          all ? (
            <Badge tone={sending ? "green" : "outline"} dot={!!sending} pulse={!!sending}>
              {sending ? t.goingOut(sending) : t.nothingGoing}
            </Badge>
          ) : undefined
        }
        title={t.title}
        description={t.description}
        actions={
          canManage ? (
            <Button asChild>
              <Link href="/broadcasts/new">
                <Plus /> {t.newBroadcast}
              </Link>
            </Button>
          ) : undefined
        }
      />
      <PageSection>
        <div className="mb-5 max-w-full overflow-x-auto">
          <Segmented<BroadcastTab>
            label={t.show}
            value={tab}
            onChange={setTab}
            options={(["all", "active", "scheduled", "drafts", "done"] as const).map((value) => ({ value, label: t.tabs[value] }))}
          />
        </div>
        <div className={cn("relative border border-border transition-opacity", isPlaceholderData && "opacity-60")}>
          <Corners />
          {isLoading || !data ? (
            <div className="grid gap-px">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-16 rounded-none" />
              ))}
            </div>
          ) : data.length === 0 ? (
            <EmptyState
              icon={<Send />}
              title={tab === "all" ? t.none : t.nothingHere}
              description={t.empties[tab]}
              action={
                canManage && tab === "all" ? (
                  <Button asChild>
                    <Link href="/broadcasts/new">
                      <Plus /> {t.newBroadcast}
                    </Link>
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <Table>
              <THead>
                <TH>{t.head.broadcast}</TH>
                <TH className="hidden md:table-cell">{t.head.status}</TH>
                <TH className="hidden lg:table-cell">{t.head.bots}</TH>
                <TH className="w-[28%]">{t.head.reach}</TH>
                <TH className="hidden xl:table-cell">{t.head.when}</TH>
              </THead>
              <tbody>
                {data.map((b) => (
                  <TRow key={b.id} href={`/broadcasts/${b.id}`}>
                    <TD className="max-w-[320px]">
                      <span className="flex items-center gap-2">
                        {b.orderNumber ? <Store className="size-3.5 shrink-0 text-violet-text" /> : null}
                        <span className="truncate font-medium">
                          <bdi>{b.name}</bdi>
                        </span>
                        {b.mediaKind && <ImageIcon className="size-3.5 shrink-0 text-subtle" />}
                      </span>
                      <span className="mt-0.5 block truncate text-[12px] text-muted-foreground">
                        {b.orderNumber ? t.adOrder(digits(lang, b.orderNumber)) : segmentLine(b.segment, {}, lang)}
                      </span>
                    </TD>
                    <TD className="hidden md:table-cell">
                      <span className="grid justify-items-start gap-1">
                        <Badge tone={statusTones[b.status]} dot={b.status === "sending"} pulse={b.status === "sending"}>
                          {broadcastStatusLabel(b.status, lang)}
                        </Badge>
                        {b.problem && (
                          <span className="inline-flex max-w-[26ch] items-center gap-1 truncate text-[11.5px] text-amber-text">
                            <AlertTriangle className="size-3 shrink-0" /> <bdi>{b.problem}</bdi>
                          </span>
                        )}
                      </span>
                    </TD>
                    <TD className="hidden text-[12.5px] text-muted-foreground lg:table-cell">
                      {b.bots.length ? <span dir="ltr">{b.bots.map((bot) => `@${bot.username}`).join(", ")}</span> : "—"}
                    </TD>
                    <TD>
                      {b.startedAt ? (
                        <span className="grid gap-1.5">
                          <span className="text-[12.5px]">
                            <span className="font-display tabular text-[16px]">{count(b.sent, lang)}</span>
                            <span className="text-muted-foreground">{t.sentOf(count(b.audience, lang))}</span>
                          </span>
                          <ProgressBar row={b} />
                        </span>
                      ) : (
                        <span className="text-[12.5px] text-muted-foreground">{b.status === "draft" ? t.notSent : t.countedLater}</span>
                      )}
                    </TD>
                    <TD className="hidden text-[12.5px] whitespace-nowrap text-muted-foreground xl:table-cell">
                      <When row={b} timeZone={timeZone} />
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
