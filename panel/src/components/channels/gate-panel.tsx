"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, MessageSquareText } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";
import { ChatPreview, type PreviewMessage } from "@/components/bots/chat-preview";
import { useLang } from "@/components/i18n/lang-provider";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/toggle";
import { api, errorMessage } from "@/lib/api";
import type { BotSummary } from "@/lib/bots";
import { inGateNow, orderLabel, useGateMutation, useGateSettings, useTexts, type ChannelRow, type GateOrder, type GateSettings, type RegateMode } from "@/lib/channels";
import { digits, ltr, type Copy, type Lang } from "@/lib/i18n";
import { renderPlain, samplesFor } from "@/lib/telegram-html";
import { cn } from "@/lib/utils";

function SettingRow({ title, hint, children }: { title: string; hint: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="grid gap-3 px-6 py-5 sm:px-7">
      <div>
        <div className="text-[14px] font-medium">{title}</div>
        <div className="mt-0.5 text-[12.5px] leading-relaxed text-muted-foreground">{hint}</div>
      </div>
      {children}
    </div>
  );
}

/** "Within 6 hours" (تا 6 ساعت). */
const within = (hours: number, lang: Lang) =>
  lang === "fa" ? (hours === 1 ? "تا یک ساعت" : `تا ${digits("fa", hours)} ساعت`) : hours === 1 ? "Within an hour" : `Within ${hours} hours`;

const hourOptions = (lang: Lang) => [1, 3, 6, 12, 24, 47].map((h) => ({ value: String(h), label: within(h, lang) }));

const COPY: Copy<{
  gate: string;
  gateOn: string;
  gateOff: string;
  perVisit: string;
  perVisitHint: string;
  all: string;
  whichOnes: string;
  leaves: string;
  leavesHint: string;
  nothing: string;
  remind: string;
  removeFiles: string;
  show: string;
  scenes: { gate: string; early: string; regate: string };
  editTexts: string;
  footer: {
    off: string;
    sample: string;
    regateOff: string;
    pick: (order: "spread" | "random") => string;
    sends: (username: string) => string;
  };
}> = {
  en: {
    gate: "The gate",
    gateOn: "Visitors join the channels before anything is sent. People already in them never see it.",
    gateOff: "Off: links hand out content straight away, to anyone.",
    perVisit: "Channels per visit",
    perVisitHint: "How many of the channels each visitor must join. Pinned ones come on top.",
    all: "All",
    whichOnes: "Which ones",
    leaves: "When someone leaves",
    leavesHint: "Someone who took content and leaves a gate channel soon after. Files can be removed for up to 47 hours, Telegram’s limit.",
    nothing: "Nothing",
    remind: "Remind",
    removeFiles: "Remove files",
    show: "Show",
    scenes: { gate: "Gate", early: "Too early", regate: "Left" },
    editTexts: "Edit texts",
    footer: {
      off: "The gate is off: links deliver at once.",
      sample: "Sample channels: add yours to see them here.",
      regateOff: "Switch “When someone leaves” on to send this.",
      pick: (order) => `One visitor’s pick: others get other channels (${order}).`,
      sends: (username) => `What @${username} sends someone who isn’t in the channels yet.`,
    },
  },
  fa: {
    gate: "قفل عضویت",
    gateOn: "بازدیدکننده‌ها پیش از ارسال هر چیزی عضو کانال‌ها می‌شوند. کسانی که از قبل عضوند هرگز آن را نمی‌بینند.",
    gateOff: "خاموش: لینک‌ها محتوا را فوراً به هر کسی تحویل می‌دهند.",
    perVisit: "کانال در هر بازدید",
    perVisitHint: "هر بازدیدکننده باید عضو چند کانال شود. کانال‌های سنجاق‌شده اول می‌آیند.",
    all: "همه",
    whichOnes: "کدام‌ها",
    leaves: "وقتی کسی بیرون می‌رود",
    leavesHint: "کسی که محتوا گرفته و کمی بعد از کانال قفل عضویت بیرون می‌رود. فایل‌ها تا 47 ساعت پاک‌شدنی‌اند، که سقف تلگرام است.",
    nothing: "هیچ",
    remind: "یادآوری",
    removeFiles: "پاک کردن فایل‌ها",
    show: "نمایش",
    scenes: { gate: "قفل", early: "خیلی زود", regate: "بیرون رفت" },
    editTexts: "ویرایش متن‌ها",
    footer: {
      off: "قفل عضویت خاموش است: لینک‌ها فوراً تحویل می‌دهند.",
      sample: "کانال‌های نمونه: کانال‌های خودتان را اضافه کنید تا اینجا ببینید.",
      regateOff: "«وقتی کسی بیرون می‌رود» را روشن کنید تا این فرستاده شود.",
      pick: (order) => `انتخاب یک بازدیدکننده: بقیه کانال‌های دیگری می‌گیرند (${order === "spread" ? "پخش" : "تصادفی"}).`,
      sends: (username) => `آنچه ${ltr(`@${username}`)} برای کسی می‌فرستد که هنوز عضو کانال‌ها نیست.`,
    },
  },
};

/** The bot's gate settings, saved as they change. */
export function GateSettingsCard({ bot, canManage }: { bot: BotSummary; canManage: boolean }) {
  const client = useQueryClient();
  const { data: settings } = useGateSettings(bot.id);
  const save = useGateMutation<GateSettings, GateSettings>((next) => api<GateSettings>(`/bots/${bot.id}/gate`, { method: "PUT", body: next }));
  const lang = useLang();
  const t = COPY[lang];

  if (!settings)
    return (
      <div className="grid gap-4 p-7">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-9 w-72" />
        <Skeleton className="h-9 w-64" />
      </div>
    );

  const change = (patch: Partial<GateSettings>) => {
    const next = { ...settings, ...patch };
    client.setQueryData(["bots", bot.id, "gate"], next);
    save.mutate(next, {
      onSuccess: (saved) => client.setQueryData(["bots", bot.id, "gate"], saved),
      onError: (e) => {
        client.setQueryData(["bots", bot.id, "gate"], settings);
        toast.error(errorMessage(e));
      },
    });
  };

  const perVisit = settings.perVisit === null ? "all" : String(settings.perVisit);
  return (
    <div className="divide-y divide-border">
      <div className="flex items-start justify-between gap-4 px-6 py-5 sm:px-7">
        <div>
          <div className="text-[14px] font-medium">{t.gate}</div>
          <div className="mt-0.5 text-[12.5px] leading-relaxed text-muted-foreground">{settings.gateOn ? t.gateOn : t.gateOff}</div>
        </div>
        <Switch checked={settings.gateOn} disabled={!canManage} onCheckedChange={(gateOn) => change({ gateOn })} aria-label={t.gate} />
      </div>
      <div className={cn("divide-y divide-border transition-opacity", !settings.gateOn && "pointer-events-none opacity-50")}>
        <SettingRow title={t.perVisit} hint={t.perVisitHint}>
          <Segmented
            label={t.perVisit}
            size="sm"
            value={perVisit}
            onChange={(v) => canManage && change({ perVisit: v === "all" ? null : Number(v) })}
            options={[{ value: "all", label: t.all }, ...[1, 2, 3, 4, 5, 6].map((n) => ({ value: String(n), label: digits(lang, n) }))]}
          />
        </SettingRow>
        {settings.perVisit !== null && (
          <SettingRow title={t.whichOnes} hint={orderLabel(settings.order, lang).hint}>
            <Segmented<GateOrder>
              label={t.whichOnes}
              size="sm"
              value={settings.order}
              onChange={(order) => canManage && change({ order })}
              options={(["inOrder", "spread", "random"] as const).map((o) => ({ value: o, label: orderLabel(o, lang).label }))}
            />
          </SettingRow>
        )}
        <SettingRow title={t.leaves} hint={t.leavesHint}>
          <div className="flex flex-wrap items-center gap-3">
            <Segmented<RegateMode>
              label={t.leaves}
              size="sm"
              value={settings.regate}
              onChange={(regate) => canManage && change({ regate })}
              options={[
                { value: "off", label: t.nothing },
                { value: "remind", label: t.remind },
                { value: "remove", label: t.removeFiles },
              ]}
            />
            {settings.regate !== "off" && (
              <div className="w-[180px]">
                <Select
                  value={String(settings.regateHours)}
                  onValueChange={(v) => change({ regateHours: Number(v) })}
                  disabled={!canManage}
                  options={
                    hourOptions(lang).some((o) => o.value === String(settings.regateHours))
                      ? hourOptions(lang)
                      : [...hourOptions(lang), { value: String(settings.regateHours), label: within(settings.regateHours, lang) }]
                  }
                />
              </div>
            )}
          </div>
        </SettingRow>
      </div>
    </div>
  );
}

type Scene = "gate" | "early" | "regate";

/** What a visitor sees with these channels, settings and texts, updated as any of them change. */
export function GatePreview({ bot, channels }: { bot: BotSummary; channels: ChannelRow[] }) {
  const { data: settings } = useGateSettings(bot.id);
  const { data: texts } = useTexts(bot.id);
  const [scene, setScene] = React.useState<Scene>("gate");
  const t = COPY[useLang()];
  const text = (key: string) => texts?.find((row) => row.key === key)?.value ?? "";

  const botLang = bot.language;
  const ready = channels.filter(inGateNow);
  const sample = ready.length === 0;
  const pool = sample
    ? botLang === "fa"
      ? [{ id: "a", title: "باشگاه سینما", buttonText: null, pinned: false }, { id: "b", title: "دانستنی‌های فیلم", buttonText: null, pinned: false }]
      : [{ id: "a", title: "Cinema Club", buttonText: null, pinned: false }, { id: "b", title: "Film Facts", buttonText: null, pinned: false }]
    : ready;
  const pinned = pool.filter((c) => c.pinned);
  const rest = pool.filter((c) => !c.pinned);
  const shown = [...pinned, ...(settings?.perVisit ? rest.slice(0, settings.perVisit) : rest)];
  const label = (c: { title: string; buttonText: string | null }) =>
    renderPlain(c.buttonText || text("join_button"), { channel: c.title }, botLang);
  const values: Record<string, string> = { ...samplesFor(botLang), count: String(shown.length), bot: bot.username };

  const gateMessage: PreviewMessage = {
    key: "gate",
    from: "bot",
    html: text("gate"),
    values,
    buttons: [
      ...shown.map((c) => ({ key: c.id, text: label(c), url: true })),
      { key: "joined", text: renderPlain(text("joined_button"), undefined, botLang) },
    ],
  };
  const first = shown[0];
  const messages: PreviewMessage[] =
    scene === "regate"
      ? [
          { key: "start", from: "user", text: "/start" },
          { key: "file", from: "bot", text: "🎬 Interstellar.2014.1080p.mkv" },
          {
            key: "regate",
            from: "bot",
            html: text(settings?.regate === "remove" ? "regate_removed" : "regate"),
            values: { ...values, channel: first?.title ?? values.channel },
            buttons: first ? [{ key: first.id, text: label(first), url: true }] : [],
          },
        ]
      : [{ key: "start", from: "user", text: "/start" }, gateMessage];
  const popup =
    scene === "early" && shown.length > 0
      ? renderPlain(text("not_joined"), { missing: shown.slice(-1).map((c) => c.title).join(botLang === "fa" ? "، " : ", "), count: "1" }, botLang)
      : null;

  if (!texts || !settings) return <Skeleton className="h-[420px] rounded-2xl" />;

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented<Scene>
          label={t.show}
          size="sm"
          value={scene}
          onChange={setScene}
          options={[
            { value: "gate", label: t.scenes.gate },
            { value: "early", label: t.scenes.early },
            { value: "regate", label: t.scenes.regate },
          ]}
        />
        <Button asChild variant="ghost" size="sm">
          <Link href={`/bots/${bot.id}/messages`}>
            <MessageSquareText /> {t.editTexts} <ArrowRight />
          </Link>
        </Button>
      </div>
      <ChatPreview
        bot={bot}
        botLang={botLang}
        messages={messages}
        popup={popup}
        className={cn(!settings.gateOn && "opacity-60")}
        footer={
          <div className="border-t border-border px-4 py-2.5 text-[12px] text-muted-foreground">
            {!settings.gateOn
              ? t.footer.off
              : sample
                ? t.footer.sample
                : scene === "regate" && settings.regate === "off"
                  ? t.footer.regateOff
                  : settings.perVisit && settings.order !== "inOrder" && rest.length > settings.perVisit
                    ? t.footer.pick(settings.order === "spread" ? "spread" : "random")
                    : t.footer.sends(bot.username)}
          </div>
        }
      />
    </div>
  );
}
