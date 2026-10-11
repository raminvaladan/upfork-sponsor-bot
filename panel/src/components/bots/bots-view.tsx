"use client";

import { ArrowUpRight, Bot as BotIcon, Plus, Radio, Webhook } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import * as React from "react";
import { BotAvatar } from "@/components/bots/bot-avatar";
import { ConnectBotDialog } from "@/components/bots/connect-dialog";
import { useLang } from "@/components/i18n/lang-provider";
import { PageHeader, PageSection } from "@/components/shell/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/data";
import { Corners } from "@/components/ui/marks";
import { Reveal } from "@/components/ui/reveal";
import { Skeleton } from "@/components/ui/skeleton";
import { modeLabel, statusLabel, statusTones, useBots, type BotSummary } from "@/lib/bots";
import { count, plural, relativeTime } from "@/lib/format";
import { ltr, type Copy } from "@/lib/i18n";
import { useMe } from "@/lib/session";
import { cn } from "@/lib/utils";

const COPY: Copy<{
  people: string;
  newToday: string;
  blocked: string;
  lastUpdate: (when: string) => string;
  summary: (bots: number, people: number) => string;
  title: string;
  description: string;
  connect: string;
  noBots: string;
  noBotsText: string;
  connectFirst: string;
  another: string;
  anotherText: string;
}> = {
  en: {
    people: "People",
    newToday: "New today",
    blocked: "Blocked",
    lastUpdate: (when) => `Last update ${when}`,
    summary: (bots, people) => `${plural(bots, "bot", undefined, "en")} · ${plural(people, "person", "people", "en")}`,
    title: "Bots",
    description: "Every bot this panel runs. Each keeps its own people, content and sponsors, and all of them report here.",
    connect: "Connect a bot",
    noBots: "No bots yet",
    noBotsText:
      "Create a bot with @BotFather in Telegram, then paste its token here. It takes about a minute, and you can connect as many bots as you like.",
    connectFirst: "Connect your first bot",
    another: "Connect another bot",
    anotherText: "Run a films bot, a music bot and more from one panel.",
  },
  fa: {
    people: "افراد",
    newToday: "جدید امروز",
    blocked: "مسدود",
    lastUpdate: (when) => `آخرین به‌روزرسانی ${when}`,
    summary: (bots, people) => `${count(bots, "fa")} ربات · ${count(people, "fa")} نفر`,
    title: "ربات‌ها",
    description: "همهٔ ربات‌هایی که این پنل اداره می‌کند. هر کدام افراد، محتوا و اسپانسرهای خودش را دارد و همه اینجا گزارش می‌دهند.",
    connect: "اتصال ربات",
    noBots: "هنوز رباتی نیست",
    noBotsText: `در تلگرام با ${ltr("@BotFather")} یک ربات بسازید و توکنش را اینجا بچسبانید. حدود یک دقیقه طول می‌کشد و هر چند ربات که بخواهید می‌توانید وصل کنید.`,
    connectFirst: "اتصال اولین ربات",
    another: "اتصال رباتی دیگر",
    anotherText: "ربات فیلم، ربات موسیقی و بیشتر را از یک پنل اداره کنید.",
  },
};

function BotCard({ bot, index }: { bot: BotSummary; index: number }) {
  const lang = useLang();
  const t = COPY[lang];
  return (
    <Reveal delay={index * 0.05} className="h-full">
      <Link
        href={`/bots/${bot.id}`}
        className="focus-ring group relative flex h-full flex-col bg-background p-6 transition-colors hover:bg-muted/40 sm:p-7"
      >
        <div className="flex items-start gap-4">
          <BotAvatar bot={bot} size={48} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[16px] font-medium">{bot.name}</div>
            <div dir="ltr" className="truncate text-start font-mono text-[12.5px] text-muted-foreground rtl:text-end">
              @{bot.username}
            </div>
          </div>
          <Badge tone={statusTones[bot.status]} pulse={bot.status === "active"} dot={bot.status !== "active"}>
            {statusLabel(bot.status, lang)}
          </Badge>
        </div>

        <div className="mt-7 grid grid-cols-3 gap-4">
          {[
            { key: "people", label: t.people, value: bot.users },
            { key: "new", label: t.newToday, value: bot.newToday },
            { key: "blocked", label: t.blocked, value: bot.blocked },
          ].map((stat) => (
            <div key={stat.key} className="relative ps-3">
              <span aria-hidden className="absolute top-0.5 bottom-0.5 inset-s-0 w-px bg-border-strong" />
              <div className="text-[12px] text-muted-foreground">{stat.label}</div>
              <div className="font-display tabular mt-1 text-[28px] font-medium">{count(stat.value, lang)}</div>
            </div>
          ))}
        </div>

        <div className="mt-auto flex items-center gap-3 border-t border-border pt-4 text-[12.5px] text-muted-foreground [margin-top:max(1.75rem,auto)]">
          <span className="flex items-center gap-1.5">
            {bot.mode === "webhook" ? <Webhook className="size-3.5" /> : <Radio className="size-3.5" />}
            {modeLabel(bot.mode, lang)}
          </span>
          <span className="text-border-strong">·</span>
          <span>{t.lastUpdate(relativeTime(bot.lastUpdateAt, undefined, lang))}</span>
          <ArrowUpRight className="ms-auto size-4 text-subtle transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-foreground rtl:group-hover:-translate-x-0.5" />
        </div>
      </Link>
    </Reveal>
  );
}

// The "connect another" tile stretches over whatever the last row leaves free, so the grid never shows a hole.
const mdSpan = ["", "md:col-span-2"] as const;
const xlSpan = { 0: "xl:col-span-1", 1: "xl:col-span-3", 2: "xl:col-span-2" } as const;

function addTileSpan(bots: number) {
  const cells = bots + 1;
  return cn(mdSpan[cells % 2], bots > 2 && xlSpan[(cells % 3) as 0 | 1 | 2]);
}

function BotsPageInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { data, isLoading } = useBots();
  const { data: me } = useMe();
  const t = COPY[useLang()];
  const canManage = !!me?.user.can.everything;
  const [open, setOpen] = React.useState(false);

  // /bots?connect=1 (the Overview's "Connect a bot") opens the dialog straight away.
  const wantsConnect = params.get("connect") === "1";
  const [handled, setHandled] = React.useState(false);
  if (wantsConnect && !handled && canManage) {
    setHandled(true);
    setOpen(true);
  }
  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next && wantsConnect) router.replace("/bots");
  };

  const bots = data?.bots ?? [];
  const totals = bots.reduce((sum, b) => sum + b.users, 0);

  return (
    <>
      <PageHeader
        eyebrow={bots.length > 0 ? <Badge tone="outline">{t.summary(bots.length, totals)}</Badge> : undefined}
        title={t.title}
        description={t.description}
        actions={
          canManage && (
            <Button onClick={() => setOpen(true)}>
              <Plus /> {t.connect}
            </Button>
          )
        }
      />
      <PageSection>
        {isLoading ? (
          <div className="grid gap-px border border-border bg-border md:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="grid gap-5 bg-background p-7">
                <div className="flex gap-4">
                  <Skeleton className="size-12 rounded-xl" />
                  <div className="grid flex-1 gap-2">
                    <Skeleton className="h-4 w-2/3" />
                    <Skeleton className="h-3 w-1/2" />
                  </div>
                </div>
                <Skeleton className="h-14" />
              </div>
            ))}
          </div>
        ) : bots.length === 0 ? (
          <div className="relative border border-border">
            <Corners />
            <EmptyState
              icon={<BotIcon />}
              title={t.noBots}
              description={t.noBotsText}
              action={
                canManage && (
                  <Button onClick={() => setOpen(true)}>
                    <Plus /> {t.connectFirst}
                  </Button>
                )
              }
            />
          </div>
        ) : (
          <div className="relative">
            <Corners />
            <div
              className={cn(
                "grid gap-px border border-border bg-border",
                bots.length > 1 && "md:grid-cols-2",
                bots.length > 2 && "xl:grid-cols-3",
              )}
            >
              {bots.map((bot, i) => (
                <BotCard key={bot.id} bot={bot} index={i} />
              ))}
              {canManage && (
                <button
                  type="button"
                  onClick={() => setOpen(true)}
                  className={cn(
                    "focus-ring group grid min-h-[220px] place-items-center bg-background p-7 text-center transition-colors hover:bg-muted/40",
                    addTileSpan(bots.length),
                  )}
                >
                  <span className="grid justify-items-center gap-3">
                    <span className="grid size-11 place-items-center rounded-xl border border-dashed border-border-strong text-muted-foreground transition-colors group-hover:border-foreground group-hover:text-foreground">
                      <Plus className="size-5" />
                    </span>
                    <span className="text-[14px] font-medium">{t.another}</span>
                    <span className="max-w-[28ch] text-[12.5px] text-muted-foreground">{t.anotherText}</span>
                  </span>
                </button>
              )}
            </div>
          </div>
        )}
      </PageSection>
      <ConnectBotDialog open={open} onOpenChange={onOpenChange} />
    </>
  );
}

export function BotsView() {
  return (
    <React.Suspense>
      <BotsPageInner />
    </React.Suspense>
  );
}
