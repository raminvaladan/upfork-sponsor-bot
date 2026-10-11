"use client";

import { AtSign, Check } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { BotAvatar } from "@/components/bots/bot-avatar";
import { ChannelAvatar } from "@/components/channels/channel-avatar";
import { useLang } from "@/components/i18n/lang-provider";
import { Button } from "@/components/ui/button";
import { DateTimePicker } from "@/components/ui/date-picker";
import { Dialog, DialogClose, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/toggle";
import { coinName, useShopCoin } from "@/lib/ad-shop";
import { api, ApiError, errorMessage } from "@/lib/api";
import type { BotSummary } from "@/lib/bots";
import { campaignStatusLabel, currencies, priorityLabel, useCampaignMutation, type CampaignInput, type CampaignPriority, type CampaignRow } from "@/lib/campaigns";
import type { ChannelRow } from "@/lib/channels";
import { count } from "@/lib/format";
import { ltr, type Copy } from "@/lib/i18n";
import { cn } from "@/lib/utils";

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-3 border-t border-border pt-5 first:border-t-0 first:pt-0">
      <div>
        <h3 className="font-mono text-[11px] tracking-wide text-subtle uppercase">{title}</h3>
        {hint && <p className="mt-1 text-[12.5px] text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

const numberOrNull = (text: string) => (text.trim() === "" ? null : Number(text.replace(/,/g, "")));

const COPY: Copy<{
  saved: string;
  is: (name: string, status: string) => string;
  pausedNote: string;
  countsJoins: (target: string | null) => string;
  changeTitle: string;
  againTitle: string;
  newTitle: string;
  changeText: (title: string, username: string | null) => string;
  newText: string;
  again: (name: string) => string;
  channelSection: string;
  channelHint: string;
  channel: string;
  inGateOf: string;
  campaign: string;
  name: string;
  nameHint: string;
  namePlaceholder: string;
  goal: string;
  goalHint: string;
  target: string;
  none: string;
  joins: string;
  ends: string;
  noEnd: string;
  netTitle: string;
  netText: string;
  when: string;
  started: string;
  starts: string;
  now: string;
  later: string;
  terms: string;
  price: string;
  notRecorded: string;
  currency: string;
  toman: string;
  dailyCap: string;
  noLimit: string;
  priority: string;
  priorityHint: string;
  shownFor: string;
  allContent: string;
  someContent: string;
  cancel: string;
  save: string;
  schedule: string;
  start: string;
}> = {
  en: {
    saved: "Campaign saved",
    is: (name, status) => `${name} is ${status}`,
    pausedNote: "A bot isn’t an admin of the channel yet: it starts as soon as it is.",
    countsJoins: (target) => `Its own invite link counts every join${target ? ` towards ${target}` : ""}.`,
    changeTitle: "Change the campaign",
    againTitle: "Run it again",
    newTitle: "New campaign",
    changeText: (title, username) => `${title}${username ? ` · @${username}` : ""}. The channel and bots stay as they are.`,
    newText:
      "A sponsor’s channel in your gate, from a start to a join target or an end date. It gets its own invite link per bot, so every join is credited.",
    again: (name) => `${name} (again)`,
    channelSection: "Sponsor’s channel",
    channelHint: "The bot must be an admin there with “Invite users via link”; it’s checked when you save.",
    channel: "Channel",
    inGateOf: "In the gate of",
    campaign: "Campaign",
    name: "Name",
    nameHint: "For you and the sponsor’s report, e.g. the sponsor and the month.",
    namePlaceholder: "Sponsor · October",
    goal: "Goal",
    goalHint: "A join target, an end date, or both: it ends at whichever comes first.",
    target: "Join target",
    none: "None",
    joins: "joins",
    ends: "Ends",
    noEnd: "No end date",
    netTitle: "Count only people who stay",
    netText: "Leaves come off the count, so the target means members, not clicks.",
    when: "When",
    started: "It has started; the end and the target can still change.",
    starts: "Starts",
    now: "Start now",
    later: "Start later",
    terms: "Terms",
    price: "Price",
    notRecorded: "Not recorded",
    currency: "Currency",
    toman: "Toman",
    dailyCap: "Joins a day, at most",
    noLimit: "No limit",
    priority: "Priority",
    priorityHint: "When the gate shows only some channels per visit, higher priority is shown first and more often.",
    shownFor: "Shown for",
    allContent: "All content. Pick categories to show it only there.",
    someContent: "Only content in the picked categories.",
    cancel: "Cancel",
    save: "Save",
    schedule: "Schedule it",
    start: "Start the campaign",
  },
  fa: {
    saved: "کمپین ذخیره شد",
    is: (name, status) => `${name} ${status}`,
    pausedNote: "رباتی هنوز ادمین کانال نیست: به محض اینکه بشود، شروع می‌شود.",
    countsJoins: (target) => `لینک دعوت خودش هر عضویت را${target ? ` تا رسیدن به ${target}` : ""} می‌شمارد.`,
    changeTitle: "تغییر کمپین",
    againTitle: "اجرای دوباره",
    newTitle: "کمپین تازه",
    changeText: (title, username) => `${title}${username ? ` · ${ltr(`@${username}`)}` : ""}. کانال و ربات‌ها همان‌طور که هستند می‌مانند.`,
    newText:
      "کانال یک اسپانسر در قفل عضویت شما، از یک شروع تا هدف عضویت یا تاریخ پایان. برای هر ربات لینک دعوت خودش را می‌گیرد، پس هر عضویت به حساب می‌آید.",
    again: (name) => `${name} (دوباره)`,
    channelSection: "کانال اسپانسر",
    channelHint: "ربات باید آنجا با «Invite users via link» ادمین باشد؛ هنگام ذخیره بررسی می‌شود.",
    channel: "کانال",
    inGateOf: "در قفل عضویت",
    campaign: "کمپین",
    name: "نام",
    nameHint: "برای شما و گزارش اسپانسر، مثلاً نام اسپانسر و ماه.",
    namePlaceholder: "اسپانسر · اکتبر",
    goal: "هدف",
    goalHint: "هدف عضویت، تاریخ پایان، یا هر دو: با هر کدام که زودتر برسد تمام می‌شود.",
    target: "هدف عضویت",
    none: "ندارد",
    joins: "عضو",
    ends: "پایان",
    noEnd: "بدون تاریخ پایان",
    netTitle: "فقط کسانی که می‌مانند شمرده شوند",
    netText: "ترک‌ها از شمارش کم می‌شوند، پس هدف یعنی عضو، نه کلیک.",
    when: "زمان",
    started: "شروع شده است؛ پایان و هدف هنوز قابل تغییرند.",
    starts: "شروع",
    now: "همین حالا",
    later: "بعداً",
    terms: "شرایط",
    price: "قیمت",
    notRecorded: "ثبت نشده",
    currency: "واحد پول",
    toman: "تومان",
    dailyCap: "حداکثر عضویت در روز",
    noLimit: "بدون محدودیت",
    priority: "اولویت",
    priorityHint: "وقتی قفل عضویت در هر بازدید فقط بعضی کانال‌ها را نشان می‌دهد، اولویت بالاتر زودتر و بیشتر نشان داده می‌شود.",
    shownFor: "نمایش برای",
    allContent: "همهٔ محتوا. دسته‌هایی را انتخاب کنید تا فقط آنجا نشان داده شود.",
    someContent: "فقط محتوای دسته‌های انتخاب‌شده.",
    cancel: "انصراف",
    save: "ذخیره",
    schedule: "زمان‌بندی",
    start: "شروع کمپین",
  },
};

/**
 * New, changed or duplicated campaign. A new one names the sponsor's channel and the bots it runs in; after that only
 * the terms change (and the start, while it hasn't started).
 */
export function CampaignDialog({
  open,
  onOpenChange,
  editing,
  template,
  bots,
  defaultBotId,
  channels,
  categories,
  timeZone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Change this campaign. */
  editing?: CampaignRow | null;
  /** Start a new one from this one's terms. */
  template?: CampaignRow | null;
  bots: BotSummary[];
  defaultBotId: string | null;
  channels: ChannelRow[];
  categories: string[];
  timeZone: string;
}) {
  const router = useRouter();
  const source = editing ?? template ?? null;
  const runnable = bots.filter((b) => b.status === "active");
  const [loaded, setLoaded] = React.useState<string | null>(null);
  const [name, setName] = React.useState("");
  const [query, setQuery] = React.useState("");
  const [chatId, setChatId] = React.useState<number | null>(null);
  const [botIds, setBotIds] = React.useState<string[]>([]);
  const [later, setLater] = React.useState(false);
  const [startsAt, setStartsAt] = React.useState<Date | null>(null);
  const [endsAt, setEndsAt] = React.useState<Date | null>(null);
  const [target, setTarget] = React.useState("");
  const [countNet, setCountNet] = React.useState(false);
  const [dailyCap, setDailyCap] = React.useState("");
  const [price, setPrice] = React.useState("");
  const [currency, setCurrency] = React.useState("USDT");
  // A new campaign is priced in the coin the shop takes.
  const shopCoin = useShopCoin();
  const [priority, setPriority] = React.useState<CampaignPriority>("normal");
  const [picked, setPicked] = React.useState<string[]>([]);
  const lang = useLang();
  const t = COPY[lang];

  // Fresh values every time the dialog opens.
  const key = open ? `${editing ? "edit" : "new"}:${source?.id ?? "blank"}` : null;
  if (key !== loaded) {
    setLoaded(key);
    if (key) {
      setName(editing ? editing.name : template ? t.again(template.name) : "");
      setQuery(template?.chatUsername ? `@${template.chatUsername}` : "");
      setChatId(template?.chatId ?? null);
      setBotIds(template ? template.bots.map((b) => b.botId) : defaultBotId ? [defaultBotId] : runnable.map((b) => b.id));
      const scheduled = editing?.status === "scheduled";
      setLater(scheduled);
      setStartsAt(scheduled ? new Date(editing.startsAt) : null);
      setEndsAt(editing?.endsAt ? new Date(editing.endsAt) : null);
      setTarget(source?.target ? String(source.target) : "");
      setCountNet(source?.countNet ?? false);
      setDailyCap(source?.dailyCap ? String(source.dailyCap) : "");
      setPrice(source?.price ? String(source.price) : "");
      setCurrency(source?.currency ?? coinName(shopCoin));
      setPriority(source?.priority ?? "normal");
      setPicked(source?.categories ?? []);
    }
  }

  const save = useCampaignMutation<CampaignInput, CampaignRow>((body) =>
    editing
      ? api<CampaignRow>(`/campaigns/${editing.id}`, { method: "PUT", body })
      : api<CampaignRow>("/campaigns", { method: "POST", body }),
  );
  const fields = save.error instanceof ApiError ? save.error.fields : {};
  const generalError = save.error && Object.keys(fields).length === 0 ? errorMessage(save.error) : null;

  // Channels already in a bot's gate, offered as one-click picks (without those busy with an open campaign).
  const suggestions = [...new Map(
    channels
      .filter((c) => !c.campaign || c.campaign.status === "finished")
      .map((c) => [c.chatId, c] as const),
  ).values()].slice(0, 8);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const numbers = { target: numberOrNull(target), dailyCap: numberOrNull(dailyCap), price: numberOrNull(price) };
    const body: CampaignInput = {
      name: name.trim(),
      countNet,
      currency,
      priority,
      categories: picked,
      ...(numbers.target === null ? (editing ? { clearTarget: true } : {}) : { target: numbers.target }),
      ...(numbers.dailyCap === null ? (editing ? { clearDailyCap: true } : {}) : { dailyCap: numbers.dailyCap }),
      ...(numbers.price === null ? (editing ? { clearPrice: true } : {}) : { price: numbers.price }),
      ...(endsAt ? { endsAt: endsAt.toISOString() } : editing ? { clearEnd: true } : {}),
      ...(later && startsAt && (!editing || editing.status === "scheduled") ? { startsAt: startsAt.toISOString() } : {}),
    };
    if (!editing) {
      body.bots = botIds;
      if (chatId !== null) body.chatId = chatId;
      else body.query = query.trim();
    }
    save.mutate(body, {
      onSuccess: (row) => {
        toast.success(editing ? t.saved : t.is(row.name, campaignStatusLabel(row.status, lang).toLowerCase()), {
          description: editing ? undefined : row.status === "paused" ? t.pausedNote : t.countsJoins(row.target ? count(row.target, lang) : null),
        });
        onOpenChange(false);
        if (!editing) router.push(`/campaigns/${row.id}`);
      },
    });
  };

  const started = editing && editing.status !== "scheduled";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        wide
        title={editing ? t.changeTitle : template ? t.againTitle : t.newTitle}
        description={editing ? t.changeText(editing.chatTitle, editing.chatUsername) : t.newText}
      >
        <form id="campaign-form" noValidate onSubmit={submit} className="-mx-6 grid max-h-[62vh] gap-5 overflow-y-auto px-6 pb-1">
          {!editing && (
            <Section title={t.channelSection} hint={t.channelHint}>
              <Field label={t.channel} error={fields.query}>
                <Input
                  dir="ltr"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setChatId(null);
                  }}
                  placeholder="@sponsor or t.me/…"
                  leading={<AtSign />}
                  autoFocus={!template}
                  autoComplete="off"
                />
              </Field>
              {suggestions.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {suggestions.map((c) => (
                    <button
                      key={c.chatId}
                      type="button"
                      onClick={() => {
                        setChatId(c.chatId);
                        setQuery(c.username ? `@${c.username}` : c.title);
                        if (!name.trim()) setName(c.title);
                      }}
                      className={cn(
                        "focus-ring inline-flex h-8 items-center gap-1.5 rounded-full border pe-3 ps-1 text-[12.5px] transition-colors",
                        chatId === c.chatId ? "border-foreground bg-foreground text-background" : "border-border bg-card hover:border-border-strong",
                      )}
                    >
                      <ChannelAvatar channel={c} size={24} />
                      <span className="max-w-[150px] truncate">{c.title}</span>
                    </button>
                  ))}
                </div>
              )}
              {runnable.length > 1 && (
                <Field label={t.inGateOf} error={fields.bots}>
                  <div className="flex flex-wrap gap-2">
                    {runnable.map((bot) => {
                      const on = botIds.includes(bot.id);
                      return (
                        <button
                          key={bot.id}
                          type="button"
                          aria-pressed={on}
                          onClick={() => setBotIds((s) => (on ? (s.length > 1 ? s.filter((x) => x !== bot.id) : s) : [...s, bot.id]))}
                          className={cn(
                            "focus-ring inline-flex h-9 items-center gap-2 rounded-full border pe-3 ps-1 text-[13px] transition-colors",
                            on ? "border-foreground bg-foreground text-background" : "border-border bg-card text-muted-foreground hover:text-foreground",
                          )}
                        >
                          <BotAvatar bot={bot} size={26} className="rounded-full" />
                          <span dir="ltr" className="font-mono text-[12px]">
                            @{bot.username}
                          </span>
                          {on && <Check className="size-3.5" strokeWidth={3} />}
                        </button>
                      );
                    })}
                  </div>
                </Field>
              )}
            </Section>
          )}

          <Section title={t.campaign}>
            <Field label={t.name} error={fields.name} hint={t.nameHint}>
              <Input dir="auto" value={name} onChange={(e) => setName(e.target.value)} placeholder={t.namePlaceholder} maxLength={80} />
            </Field>
          </Section>

          <Section title={t.goal} hint={t.goalHint}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t.target} error={fields.target}>
                <Input
                  value={target}
                  onChange={(e) => setTarget(e.target.value.replace(/[^\d]/g, ""))}
                  inputMode="numeric"
                  placeholder={t.none}
                  trailing={<span className="pe-2 text-[12px] text-muted-foreground">{t.joins}</span>}
                />
              </Field>
              <Field label={t.ends} error={fields.endsAt}>
                <DateTimePicker value={endsAt} onChange={setEndsAt} timeZone={timeZone} min={startsAt ?? new Date()} placeholder={t.noEnd} clearable />
              </Field>
            </div>
            <label className="flex items-start gap-3 rounded-xl border border-border px-3.5 py-3 text-[13.5px]">
              <Switch checked={countNet} onCheckedChange={setCountNet} className="mt-0.5" />
              <span>
                <span className="font-medium">{t.netTitle}</span>
                <span className="block text-[12.5px] text-muted-foreground">{t.netText}</span>
              </span>
            </label>
          </Section>

          <Section title={t.when}>
            {started ? (
              <p className="text-[13px] text-muted-foreground">{t.started}</p>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <Segmented
                  label={t.starts}
                  value={later ? "later" : "now"}
                  onChange={(v) => {
                    setLater(v === "later");
                    if (v === "later" && !startsAt) setStartsAt(new Date(Math.ceil(Date.now() / 3_600_000) * 3_600_000));
                  }}
                  options={[
                    { value: "now", label: t.now },
                    { value: "later", label: t.later },
                  ]}
                />
                {later && (
                  <div className="w-[230px]">
                    <DateTimePicker value={startsAt} onChange={setStartsAt} timeZone={timeZone} min={new Date()} />
                  </div>
                )}
              </div>
            )}
          </Section>

          <Section title={t.terms}>
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_120px_minmax(0,1fr)]">
              <Field label={t.price} error={fields.price}>
                <Input value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" placeholder={t.notRecorded} />
              </Field>
              <Field label={t.currency}>
                <Select value={currency} onValueChange={setCurrency} options={currencies.map((c) => ({ value: c, label: c === "IRT" ? t.toman : c }))} />
              </Field>
              <Field label={t.dailyCap} error={fields.dailyCap}>
                <Input value={dailyCap} onChange={(e) => setDailyCap(e.target.value.replace(/[^\d]/g, ""))} inputMode="numeric" placeholder={t.noLimit} />
              </Field>
            </div>
            <Field label={t.priority} hint={t.priorityHint}>
              <Segmented<CampaignPriority>
                label={t.priority}
                value={priority}
                onChange={setPriority}
                options={(["low", "normal", "high"] as const).map((p) => ({ value: p, label: priorityLabel(p, lang) }))}
              />
            </Field>
          </Section>

          {categories.length > 0 && (
            <Section title={t.shownFor} hint={picked.length === 0 ? t.allContent : t.someContent}>
              <div className="flex flex-wrap gap-1.5">
                {categories.map((category) => {
                  const on = picked.includes(category);
                  return (
                    <button
                      key={category}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setPicked((s) => (on ? s.filter((x) => x !== category) : [...s, category]))}
                      className={cn(
                        "focus-ring inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12.5px] transition-colors",
                        on ? "border-foreground bg-foreground text-background" : "border-border bg-card text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {on && <Check className="size-3" strokeWidth={3} />}
                      {category}
                    </button>
                  );
                })}
              </div>
            </Section>
          )}
          {generalError && <p className="text-[13px] text-rose-text">{generalError}</p>}
        </form>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">{t.cancel}</Button>
          </DialogClose>
          <Button type="submit" form="campaign-form" loading={save.isPending} disabled={!editing && !query.trim() && chatId === null}>
            {editing ? t.save : later ? t.schedule : t.start}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
