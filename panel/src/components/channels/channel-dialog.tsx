"use client";

import { ArrowRight, Check, Copy, ExternalLink, Lock, Pin, RefreshCw, Target, Trash2, X } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";
import { useLang } from "@/components/i18n/lang-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/toggle";
import { Tooltip } from "@/components/ui/tooltip";
import { api, ApiError, errorMessage } from "@/lib/api";
import { channelState, healthAdvice, healthLabel, useChannel, useGateMutation, type ChannelRow } from "@/lib/channels";
import { copyText } from "@/lib/clipboard";
import { count, relativeTime } from "@/lib/format";
import { LOCALE, digits, ltr, type Copy as Words } from "@/lib/i18n";
import { renderPlain } from "@/lib/telegram-html";
import { cn } from "@/lib/utils";
import { ChannelAvatar } from "./channel-avatar";


const COPY: Words<{
  joinedOn: (n: string, day: string) => string;
  channel: string;
  private: string;
  members: (n: string) => string;
  type: (type: string) => string;
  telegram: (detail: string) => string;
  joinedThrough: string;
  in7: string;
  breakdown: (today: string, total: string) => string;
  conversion: (percent: string, asked: string) => string;
  last14: string;
  botThere: (username: string) => string;
  rights: { admin: [string, string]; invite: [string, string]; post: [string, string]; delete: [string, string] };
  checked: (when: string) => string;
  joinLink: string;
  joinLinkHint: { campaign: string; invite: string; public: string };
  copy: string;
  copied: string;
  button: string;
  buttonHint: string;
  sponsor: (name: string) => string;
  sponsorState: { running: string; finished: string; other: string };
  keepInGate: string;
  keptTitle: string;
  keptText: string;
  campaign: string;
  mustJoin: string;
  alwaysShow: string;
  requestsTip: string;
  requestsOn: string;
  requestsOff: string;
  requestsText: string;
  requestsCount: string;
  removeAsk: (username: string) => string;
  keep: string;
  remove: string;
  removed: (title: string) => string;
  removedText: string;
  openTelegram: string;
  allGood: string;
  inGate: (title: string) => string;
  checkAgain: string;
  saved: string;
  save: string;
}> = {
  en: {
    joinedOn: (n, day) => `${n} on ${day}`,
    channel: "Channel",
    private: "Private",
    members: (n) => `${n} members`,
    type: (type) => type,
    telegram: (detail) => `Telegram: ${detail}`,
    joinedThrough: "Joined through the gate",
    in7: "in 7 days",
    breakdown: (today, total) => `${today} today · ${total} in all`,
    conversion: (percent, asked) => ` · ${percent} of ${asked} asked`,
    last14: "Last 14 days",
    botThere: (username) => `@${username} there`,
    rights: {
      admin: ["Admin", "Needed to see who joined."],
      invite: ["Invite users", "For its own invite link, which counts joins."],
      post: ["Post messages", "For ads in this channel later."],
      delete: ["Delete messages", "For ads that end on time."],
    },
    checked: (when) => `Checked ${when}`,
    joinLink: "Join link",
    joinLinkHint: {
      campaign: "Empty: the campaign’s own link, which credits its joins.",
      invite: "Empty: the bot’s own invite link, which counts its joins.",
      public: "Empty: the public link.",
    },
    copy: "Copy",
    copied: "Join link",
    button: "Button",
    buttonHint: "Empty: the bot’s Join text. {channel} is the channel’s name.",
    sponsor: (name) => `A sponsor’s channel: “${name}”`,
    sponsorState: {
      running: "In the gate while its campaign runs, with the campaign’s own invite link.",
      finished: "Its campaign is over, so nobody is asked to join it.",
      other: "In the gate only while its campaign runs.",
    },
    keepInGate: "Keep it in the gate",
    keptTitle: "It’s one of your own channels now",
    keptText: "In the gate for good.",
    campaign: "Campaign",
    mustJoin: "Visitors must join it",
    alwaysShow: "Always show",
    requestsTip:
      "For channels that take join requests: the bot's links ask to join, and asking counts, so people get their file without waiting to be accepted.",
    requestsOn: "Join requests count now",
    requestsOff: "Only real joins count now",
    requestsText: "The bot’s links were made again to match.",
    requestsCount: "Join requests count",
    removeAsk: (username) => `Remove it from @${username}’s gate?`,
    keep: "Keep",
    remove: "Remove",
    removed: (title) => `${title} was removed`,
    removedText: "Its invite link was revoked too.",
    openTelegram: "Open in Telegram",
    allGood: "All good",
    inGate: (title) => `${title} is in the gate.`,
    checkAgain: "Check again",
    saved: "Saved",
    save: "Save",
  },
  fa: {
    joinedOn: (n, day) => `${n} در ${day}`,
    channel: "کانال",
    private: "خصوصی",
    members: (n) => `${n} عضو`,
    type: (type) => (type === "channel" ? "کانال" : type === "supergroup" || type === "group" ? "گروه" : type),
    telegram: (detail) => `تلگرام: ${detail}`,
    joinedThrough: "عضو از راه قفل عضویت",
    in7: "در ۷ روز",
    breakdown: (today, total) => `${today} امروز · ${total} در کل`,
    conversion: (percent, asked) => ` · ${percent} از ${asked} درخواست`,
    last14: "۱۴ روز اخیر",
    botThere: (username) => `${ltr(`@${username}`)} آنجا`,
    rights: {
      admin: ["ادمین", "برای دیدن اینکه چه کسی عضو شده لازم است."],
      invite: ["دعوت کاربران", "برای لینک دعوت خودش، که عضویت‌ها را می‌شمارد."],
      post: ["ارسال پست", "برای تبلیغ در این کانال در آینده."],
      delete: ["حذف پیام", "برای تبلیغ‌هایی که سر وقت تمام می‌شوند."],
    },
    checked: (when) => `بررسی‌شده ${when}`,
    joinLink: "لینک عضویت",
    joinLinkHint: {
      campaign: "خالی: لینک خود کمپین، که عضویت‌هایش را به حساب کمپین می‌گذارد.",
      invite: "خالی: لینک دعوت خود ربات، که عضویت‌ها را می‌شمارد.",
      public: "خالی: لینک عمومی.",
    },
    copy: "کپی",
    copied: "لینک عضویت",
    button: "دکمه",
    buttonHint: `خالی: متن دکمهٔ عضویت ربات. ${ltr("{channel}")} نام کانال است.`,
    sponsor: (name) => `کانال یک اسپانسر: «${name}»`,
    sponsorState: {
      running: "تا وقتی کمپینش اجرا می‌شود در قفل عضویت است، با لینک دعوت خود کمپین.",
      finished: "کمپینش تمام شده، پس از کسی خواسته نمی‌شود عضوش شود.",
      other: "فقط تا وقتی کمپینش اجرا می‌شود در قفل عضویت است.",
    },
    keepInGate: "در قفل عضویت بماند",
    keptTitle: "حالا یکی از کانال‌های خودتان است",
    keptText: "برای همیشه در قفل عضویت.",
    campaign: "کمپین",
    mustJoin: "بازدیدکننده‌ها باید عضو شوند",
    alwaysShow: "همیشه نشان بده",
    requestsTip:
      "برای کانال‌هایی که درخواست عضویت می‌گیرند: لینک‌های ربات درخواست عضویت می‌دهند و همین درخواست حساب می‌شود، پس افراد بدون منتظر ماندن برای پذیرش فایلشان را می‌گیرند.",
    requestsOn: "حالا درخواست عضویت حساب می‌شود",
    requestsOff: "حالا فقط عضویت واقعی حساب می‌شود",
    requestsText: "لینک‌های ربات متناسب با آن دوباره ساخته شد.",
    requestsCount: "درخواست عضویت حساب شود",
    removeAsk: (username) => `از قفل عضویت ${ltr(`@${username}`)} حذف شود؟`,
    keep: "نگه دار",
    remove: "حذف",
    removed: (title) => `${title} حذف شد`,
    removedText: "لینک دعوتش هم باطل شد.",
    openTelegram: "باز کردن در تلگرام",
    allGood: "همه‌چیز درست است",
    inGate: (title) => `${title} در قفل عضویت است.`,
    checkAgain: "بررسی دوباره",
    saved: "ذخیره شد",
    save: "ذخیره",
  },
};

function Right({ ok, label, hint }: { ok: boolean; label: string; hint: string }) {
  return (
    <li className="flex items-start gap-3 py-2.5">
      <span className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full", ok ? "bg-green-soft text-green-text" : "bg-muted text-subtle")}>
        {ok ? <Check className="size-3" strokeWidth={3} /> : <X className="size-3" strokeWidth={3} />}
      </span>
      <div>
        <div className="text-[13.5px] font-medium">{label}</div>
        <div className="text-[12.5px] text-muted-foreground">{hint}</div>
      </div>
    </li>
  );
}

/** Joins through the gate per day: fourteen thin bars, the day's number on hover. */
function JoinBars({ days }: { days: { day: string; count: number }[] }) {
  const max = Math.max(1, ...days.map((d) => d.count));
  const lang = useLang();
  return (
    // Days run left to right, like the panel's other charts.
    <div dir="ltr" className="flex h-16 items-end gap-1">
      {days.map((d) => (
        <Tooltip
          key={d.day}
          content={COPY[lang].joinedOn(
            count(d.count, lang),
            new Date(d.day + "T00:00:00Z").toLocaleDateString(LOCALE[lang], { month: "short", day: "numeric", timeZone: "UTC" }),
          )}
        >
          <span className="flex h-full flex-1 items-end">
            <span
              className={cn("w-full rounded-sm transition-[height] duration-500", d.count > 0 ? "bg-blue" : "bg-border")}
              style={{ height: `${Math.max(6, (d.count / max) * 100)}%` }}
            />
          </span>
        </Tooltip>
      ))}
    </div>
  );
}

/** One channel up close: how it's doing, the bot's rights, its join link and button, check and remove. */
export function ChannelDialog({
  channelId,
  onOpenChange,
  canManage,
  defaultButton,
}: {
  channelId: string | null;
  onOpenChange: (open: boolean) => void;
  canManage: boolean;
  /** The bot's own "Join {channel}" text, shown when the channel has none of its own. */
  defaultButton: string;
}) {
  const { data } = useChannel(channelId);
  const channel = data?.channel;
  const [buttonText, setButtonText] = React.useState("");
  const [joinUrl, setJoinUrl] = React.useState("");
  const [loadedFor, setLoadedFor] = React.useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = React.useState(false);
  const lang = useLang();
  const t = COPY[lang];

  if (channel && loadedFor !== channel.id) {
    setLoadedFor(channel.id);
    setButtonText(channel.buttonText ?? "");
    setJoinUrl(channel.customJoinUrl ?? "");
    setConfirmRemove(false);
  }

  const save = useGateMutation<Record<string, unknown>, ChannelRow>((body) => api<ChannelRow>(`/channels/${channelId}`, { method: "PUT", body }));
  const check = useGateMutation<void, ChannelRow>(() => api<ChannelRow>(`/channels/${channelId}/check`, { method: "POST" }));
  const remove = useGateMutation<void, void>(() => api<void>(`/channels/${channelId}`, { method: "DELETE" }));
  const fieldError = (name: string) => (save.error instanceof ApiError ? save.error.fields[name] : undefined);
  const dirty = !!channel && (buttonText.trim() !== (channel.buttonText ?? "") || joinUrl.trim() !== (channel.customJoinUrl ?? ""));
  const conversion = channel && channel.shownWeek > 0 ? Math.round((channel.joinsWeek / channel.shownWeek) * 100) : null;
  const advice = channel ? healthAdvice(channel, lang) : null;
  const state = channel ? channelState(channel, lang) : null;

  return (
    <Dialog
      open={!!channelId}
      onOpenChange={(open) => {
        onOpenChange(open);
        if (!open) {
          setLoadedFor(null);
          save.reset();
        }
      }}
    >
      <DialogContent
        wide
        title={
          channel ? (
            <span className="flex items-center gap-3">
              <ChannelAvatar channel={channel} size={36} />
              <span className="min-w-0 truncate">{channel.title}</span>
            </span>
          ) : (
            t.channel
          )
        }
        description={
          channel ? (
            <span className="flex flex-wrap items-center gap-2">
              {channel.username ? (
                <span dir="ltr" className="font-mono">
                  @{channel.username}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1">
                  <Lock className="size-3" /> {t.private}
                </span>
              )}
              <span className="text-border-strong">·</span>
              {channel.memberCount !== null ? t.members(count(channel.memberCount, lang)) : t.type(channel.type)}
              <span className="text-border-strong">·</span>
              <span dir="ltr" className="font-mono">
                @{channel.botUsername}
              </span>
              {state && (
                <Badge tone={state.tone} dot>
                  {state.label}
                </Badge>
              )}
            </span>
          ) : undefined
        }
      >
        {!channel ? (
          <div className="grid gap-3">
            <Skeleton className="h-20" />
            <Skeleton className="h-40" />
          </div>
        ) : (
          <div className="grid gap-6">
            {advice && (
              <div className={cn("rounded-xl border px-4 py-3 text-[13px] leading-relaxed", channel.health === "noJoinLink" ? "border-amber/25 bg-amber-soft text-amber-text" : "border-rose/25 bg-rose-soft text-rose-text")}>
                {advice}
                {channel.healthDetail && <div className="mt-1 font-mono text-[11.5px] opacity-80">{t.telegram(channel.healthDetail)}</div>}
              </div>
            )}

            <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
              <div>
                <div className="font-mono text-[11px] tracking-wide text-subtle uppercase">{t.joinedThrough}</div>
                <div className="mt-2 flex items-baseline gap-3">
                  <span className="font-display tabular text-[40px] leading-none font-medium">{count(channel.joinsWeek, lang)}</span>
                  <span className="text-[13px] text-muted-foreground">{t.in7}</span>
                </div>
                <div className="mt-2 text-[12.5px] text-muted-foreground">
                  {t.breakdown(count(channel.joinsToday, lang), count(channel.joinsTotal, lang))}
                  {conversion !== null && t.conversion(digits(lang, `${conversion}%`), count(channel.shownWeek, lang))}
                </div>
              </div>
              <div>
                <div className="mb-2 font-mono text-[11px] tracking-wide text-subtle uppercase">{t.last14}</div>
                {data && <JoinBars days={data.joinsByDay} />}
              </div>
            </div>

            <div className="grid gap-x-8 sm:grid-cols-2">
              <div>
                <div className="font-mono text-[11px] tracking-wide text-subtle uppercase">{t.botThere(channel.botUsername)}</div>
                <ul className="mt-1 divide-y divide-border">
                  <Right ok={channel.botStatus === "administrator" || channel.botStatus === "creator"} label={t.rights.admin[0]} hint={t.rights.admin[1]} />
                  <Right ok={channel.canInviteUsers} label={t.rights.invite[0]} hint={t.rights.invite[1]} />
                  {channel.type === "channel" && <Right ok={channel.canPostMessages} label={t.rights.post[0]} hint={t.rights.post[1]} />}
                  <Right ok={channel.canDeleteMessages} label={t.rights.delete[0]} hint={t.rights.delete[1]} />
                </ul>
                <div className="mt-2 text-[11.5px] text-subtle">{t.checked(relativeTime(channel.checkedAt, undefined, lang))}</div>
              </div>
              <div className="grid content-start gap-4">
                <Field
                  label={t.joinLink}
                  error={fieldError("customJoinUrl")}
                  hint={
                    channel.campaign && channel.campaign.status !== "finished"
                      ? t.joinLinkHint.campaign
                      : channel.inviteLink
                        ? t.joinLinkHint.invite
                        : t.joinLinkHint.public
                  }
                  aside={
                    channel.joinUrl && (
                      <button type="button" onClick={() => copyText(channel.joinUrl!, t.copied)} className="focus-ring inline-flex items-center gap-1 rounded text-[12px] text-muted-foreground hover:text-foreground">
                        <Copy className="size-3" /> {t.copy}
                      </button>
                    )
                  }
                >
                  <Input dir="ltr" value={joinUrl} onChange={(e) => setJoinUrl(e.target.value)} placeholder={(channel.customJoinUrl ? null : channel.joinUrl) ?? channel.inviteLink ?? (channel.username ? `https://t.me/${channel.username}` : "https://t.me/+…")} disabled={!canManage} />
                </Field>
                <Field label={t.button} error={fieldError("buttonText")} hint={t.buttonHint}>
                  <Input dir="auto" value={buttonText} onChange={(e) => setButtonText(e.target.value)} placeholder={renderPlain(defaultButton, { channel: channel.title })} disabled={!canManage} maxLength={64} />
                </Field>
              </div>
            </div>

            {channel.campaign && (
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-muted/30 px-4 py-3">
                <Target className="size-4 text-muted-foreground" />
                <div className="min-w-0 flex-1 text-[13px]">
                  <div className="font-medium">{t.sponsor(channel.campaign.name)}</div>
                  <div className="text-muted-foreground">
                    {channel.campaign.status === "running"
                      ? t.sponsorState.running
                      : channel.campaign.status === "finished"
                        ? t.sponsorState.finished
                        : t.sponsorState.other}
                  </div>
                </div>
                {canManage && channel.campaign.status === "finished" && (
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={save.isPending}
                    onClick={() =>
                      save.mutate({ detach: true }, { onSuccess: () => toast.success(t.keptTitle, { description: t.keptText }), onError: (e) => toast.error(errorMessage(e)) })
                    }
                  >
                    {t.keepInGate}
                  </Button>
                )}
                <Button asChild size="sm" variant="ghost">
                  <Link href={`/campaigns/${channel.campaign.id}`}>
                    {t.campaign} <ArrowRight />
                  </Link>
                </Button>
              </div>
            )}

            {canManage && (
              <div className="flex flex-wrap items-center gap-x-8 gap-y-3 rounded-xl border border-border px-4 py-3">
                <label className="flex items-center gap-3 text-[13.5px]">
                  <Switch checked={channel.inGate} onCheckedChange={(inGate) => save.mutate({ inGate }, { onError: (e) => toast.error(errorMessage(e)) })} />
                  {t.mustJoin}
                </label>
                <label className="flex items-center gap-3 text-[13.5px]">
                  <Switch checked={channel.pinned} onCheckedChange={(pinned) => save.mutate({ pinned }, { onError: (e) => toast.error(errorMessage(e)) })} />
                  <span className="inline-flex items-center gap-1.5">
                    <Pin className="size-3.5" /> {t.alwaysShow}
                  </span>
                </label>
                <Tooltip content={t.requestsTip}>
                  <label className="flex items-center gap-3 text-[13.5px]">
                    <Switch
                      checked={channel.countRequests}
                      disabled={save.isPending}
                      onCheckedChange={(countRequests) =>
                        save.mutate({ countRequests }, {
                          onSuccess: () => toast.success(countRequests ? t.requestsOn : t.requestsOff, { description: t.requestsText }),
                          onError: (e) => toast.error(errorMessage(e)),
                        })
                      }
                    />
                    {t.requestsCount}
                  </label>
                </Tooltip>
              </div>
            )}
          </div>
        )}

        {channel && canManage && (
          <DialogFooter className="justify-between">
            {confirmRemove ? (
              <div className="flex items-center gap-2">
                <span className="text-[13px] text-muted-foreground">{t.removeAsk(channel.botUsername)}</span>
                <Button size="sm" variant="ghost" onClick={() => setConfirmRemove(false)}>
                  {t.keep}
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  loading={remove.isPending}
                  onClick={() =>
                    remove.mutate(undefined, {
                      onSuccess: () => {
                        toast.success(t.removed(channel.title), { description: t.removedText });
                        onOpenChange(false);
                      },
                      onError: (e) => toast.error(errorMessage(e)),
                    })
                  }
                >
                  {t.remove}
                </Button>
              </div>
            ) : (
              <Button variant="ghost" className="text-rose-text" onClick={() => setConfirmRemove(true)}>
                <Trash2 /> {t.remove}
              </Button>
            )}
            <div className="flex gap-2">
              {channel.username && (
                <Tooltip content={t.openTelegram}>
                  <Button asChild variant="secondary" size="icon" aria-label={t.openTelegram}>
                    <a href={`https://t.me/${channel.username}`} target="_blank" rel="noreferrer">
                      <ExternalLink />
                    </a>
                  </Button>
                </Tooltip>
              )}
              <Button
                variant="secondary"
                loading={check.isPending}
                onClick={() =>
                  check.mutate(undefined, {
                    onSuccess: (row) =>
                      toast.success(row.health === "ready" ? t.allGood : healthLabel(row.health, lang), {
                        description: healthAdvice(row, lang) ?? t.inGate(row.title),
                      }),
                    onError: (e) => toast.error(errorMessage(e)),
                  })
                }
              >
                <RefreshCw /> {t.checkAgain}
              </Button>
              <Button
                disabled={!dirty}
                loading={save.isPending && dirty}
                onClick={() =>
                  save.mutate({ buttonText: buttonText.trim(), customJoinUrl: joinUrl.trim() }, { onSuccess: () => toast.success(t.saved) })
                }
              >
                {t.save}
              </Button>
            </div>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
