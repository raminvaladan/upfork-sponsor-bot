"use client";

import { ArrowLeft, Copy, ExternalLink, Lock, Megaphone, MoreHorizontal, Tag, Timer, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { useLang } from "@/components/i18n/lang-provider";
import { PageHeader, PageSection } from "@/components/shell/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/data";
import { Dialog, DialogClose, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { FieldRow } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Corners, IconTile } from "@/components/ui/marks";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { Segmented } from "@/components/ui/segmented";
import { Combobox, Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/toggle";
import { Tooltip } from "@/components/ui/tooltip";
import { api, ApiError, errorMessage } from "@/lib/api";
import { copyText } from "@/lib/clipboard";
import {
  bytes,
  clockDuration,
  itemsLabel,
  kindName,
  maxViewSeconds,
  shortDuration,
  useContentDetail,
  useContentMutation,
  useContentPage,
  type ContentDetail,
  type ContentRow,
  type ViewMode,
} from "@/lib/content";
import { count, relativeTime, shortDate } from "@/lib/format";
import { LOCALE, digits, type Copy as Words } from "@/lib/i18n";
import { useBots } from "@/lib/bots";
import { watchHint, watchLabel } from "@/lib/channel-posts";
import { useMe } from "@/lib/session";
import { cn } from "@/lib/utils";
import { StateBadge } from "./content-view";
import { KindIcon, kindTones } from "./kind-icon";

const presets = [5 * 60, 15 * 60, 30 * 60, 3600, 6 * 3600, 24 * 3600];

const COPY: Words<{
  copied: { link: string; tagged: string; post: string };
  never: string;
  expiry: { never: string; day1: string; day3: string; week: string; days30: string };
  keep: (date: string) => string;
  settingsTitle: string;
  settingsText: string;
  title: string;
  titleHint: string;
  category: string;
  categoryHint: string;
  noCategory: string;
  typeCategory: string;
  createCategory: string;
  viewing: string;
  viewingHint: string;
  stays: string;
  disappears: string;
  other: string;
  hours: string;
  minutes: string;
  h: string;
  min: string;
  protection: string;
  protectionHint: string;
  protectionLabel: string;
  gate: string;
  gateHint: string;
  gateLabel: string;
  link: string;
  linkHint: string;
  linkLabel: string;
  ends: string;
  endsHint: string;
  unsaved: string;
  saved: string;
  savedToast: string;
  save: string;
  perChannel: string;
  channelName: string;
  perChannelText: string;
  post: string;
  copyText: string;
  postIt: string;
  postNote: string;
  delivered: string;
  inAll: (today: string) => string;
  perDay: string;
  onDay: (n: string, day: string) => string;
  timedOpen: (n: number) => string;
  noTag: string;
  inside: string;
  insideText: string;
  album: string;
  gone: string;
  goneText: string;
  allContent: string;
  content: string;
  protected: string;
  noGate: string;
  uploaded: (by: string | null, when: string) => string;
  copyLink: string;
  tryIt: string;
  tryItHint: string;
  more: string;
  deleteContent: string;
  deleteTitle: string;
  deleteText: string;
  keepIt: string;
  deleted: string;
  delete: string;
}> = {
  en: {
    copied: { link: "Link", tagged: "Tagged link", post: "Post text" },
    never: "Never",
    expiry: { never: "Never", day1: "In 1 day", day3: "In 3 days", week: "In a week", days30: "In 30 days" },
    keep: (date) => `Keep: ${date}`,
    settingsTitle: "How it’s handed out",
    settingsText: "Changes apply to everyone who opens the link from now on.",
    title: "Title",
    titleHint: "Shown in the panel and on the post the bot makes for your channel.",
    category: "Category",
    categoryHint: "Group content to filter the library, and later the statistics.",
    noCategory: "No category",
    typeCategory: "Type a category…",
    createCategory: "Type a name to create one.",
    viewing: "Viewing",
    viewingHint: "Timed views are deleted from the visitor's chat when the time is up. Telegram allows this for up to 48 hours.",
    stays: "Stays",
    disappears: "Disappears",
    other: "Other…",
    hours: "Hours",
    minutes: "Minutes",
    h: "h",
    min: "min",
    protection: "Protection",
    protectionHint: "Telegram hides Forward and Save for these files. Screenshots are up to the phone.",
    protectionLabel: "Stop forwarding and saving",
    gate: "Gate",
    gateHint: "Off for teasers and free samples: anyone who opens the link gets it, without joining.",
    gateLabel: "Visitors join the channels first",
    link: "Link",
    linkHint: "Switched off, the link answers that it isn't active any more.",
    linkLabel: "The link is live",
    ends: "Ends",
    endsHint: "After this the link stops working by itself.",
    unsaved: "You have unsaved changes.",
    saved: "Everything is saved.",
    savedToast: "Saved",
    save: "Save changes",
    perChannel: "A link per channel",
    channelName: "The channel's name",
    perChannelText: "Add a tag and use that link in one channel: the numbers below then show which channel brings people.",
    post: "Post for your channel",
    copyText: "Copy text",
    postIt: "Post it",
    postNote: "The bot sent this post to the uploader right after the upload: forwarding it keeps the Watch button.",
    delivered: "Delivered",
    inAll: (today) => `in all · ${today} today`,
    perDay: "Deliveries per day, last 14 days",
    onDay: (n, day) => `${n} on ${day}`,
    timedOpen: (n) => `${count(n, "en")} timed ${n === 1 ? "view is" : "views are"} still open`,
    noTag: "No tag",
    inside: "What’s inside",
    insideText: "Sent in this order. Albums go out as albums.",
    album: "Album",
    gone: "This content is gone",
    goneText: "It was deleted. Its link answers that it isn't active any more.",
    allContent: "All content",
    content: "Content",
    protected: "Protected",
    noGate: "No gate",
    uploaded: (by, when) => `uploaded ${by ? `by ${by} ` : ""}${when}`,
    copyLink: "Copy link",
    tryIt: "Try it",
    tryItHint: "Opens the bot with this link, as a visitor would",
    more: "More actions",
    deleteContent: "Delete content",
    deleteTitle: "Delete this content?",
    deleteText:
      "Its link stops working at once and answers that it isn't active any more. Files already delivered stay in people's chats, unless their timed view ends them.",
    keepIt: "Keep it",
    deleted: "Deleted",
    delete: "Delete",
  },
  fa: {
    copied: { link: "لینک", tagged: "لینک برچسب‌دار", post: "متن پست" },
    never: "هرگز",
    expiry: { never: "هرگز", day1: "یک روز دیگر", day3: "سه روز دیگر", week: "یک هفتهٔ دیگر", days30: "30 روز دیگر" },
    keep: (date) => `بدون تغییر: ${date}`,
    settingsTitle: "چطور تحویل داده می‌شود",
    settingsText: "تغییرات از این به بعد برای همهٔ کسانی که لینک را باز می‌کنند اعمال می‌شود.",
    title: "عنوان",
    titleHint: "در پنل و روی پستی که ربات برای کانال شما می‌سازد نمایش داده می‌شود.",
    category: "دسته",
    categoryHint: "محتوا را دسته‌بندی کنید تا کتابخانه، و بعداً آمار، فیلتر شود.",
    noCategory: "بدون دسته",
    typeCategory: "نام دسته را بنویسید…",
    createCategory: "یک نام بنویسید تا ساخته شود.",
    viewing: "مشاهده",
    viewingHint: "مشاهده‌های زمان‌دار با تمام شدن وقت از چت بازدیدکننده پاک می‌شوند. تلگرام این کار را تا 48 ساعت اجازه می‌دهد.",
    stays: "می‌ماند",
    disappears: "پاک می‌شود",
    other: "دیگر…",
    hours: "ساعت",
    minutes: "دقیقه",
    h: "ساعت",
    min: "دقیقه",
    protection: "محافظت",
    protectionHint: "تلگرام دکمه‌های فوروارد و ذخیره را برای این فایل‌ها پنهان می‌کند. اسکرین‌شات دست گوشی است.",
    protectionLabel: "جلوگیری از فوروارد و ذخیره",
    gate: "قفل عضویت",
    gateHint: "برای تیزرها و نمونه‌های رایگان خاموشش کنید: هر کس لینک را باز کند بدون عضویت آن را می‌گیرد.",
    gateLabel: "بازدیدکننده‌ها اول در کانال‌ها عضو می‌شوند",
    link: "لینک",
    linkHint: "وقتی خاموش باشد، لینک جواب می‌دهد که دیگر فعال نیست.",
    linkLabel: "لینک فعال است",
    ends: "پایان",
    endsHint: "بعد از این، لینک خودش از کار می‌افتد.",
    unsaved: "تغییرات ذخیره‌نشده دارید.",
    saved: "همه‌چیز ذخیره شده است.",
    savedToast: "ذخیره شد",
    save: "ذخیرهٔ تغییرات",
    perChannel: "یک لینک برای هر کانال",
    channelName: "نام کانال",
    perChannelText: "یک برچسب اضافه کنید و آن لینک را در یک کانال به کار ببرید: آمار پایین نشان می‌دهد کدام کانال آدم می‌آورد.",
    post: "پست برای کانال شما",
    copyText: "کپی متن",
    postIt: "انتشار",
    postNote: "ربات این پست را درست بعد از آپلود برای آپلودکننده فرستاده است: فوروارد کردنش دکمهٔ Watch را نگه می‌دارد.",
    delivered: "تحویل‌شده",
    inAll: (today) => `در کل · ${today} امروز`,
    perDay: "تحویل در هر روز، 14 روز اخیر",
    onDay: (n, day) => `${n} در ${day}`,
    timedOpen: (n) => `${count(n, "fa")} مشاهدهٔ زمان‌دار هنوز باز است`,
    noTag: "بدون برچسب",
    inside: "داخلش چیست",
    insideText: "به همین ترتیب فرستاده می‌شود. آلبوم‌ها به صورت آلبوم می‌روند.",
    album: "آلبوم",
    gone: "این محتوا دیگر نیست",
    goneText: "حذف شده است. لینکش جواب می‌دهد که دیگر فعال نیست.",
    allContent: "همهٔ محتوا",
    content: "محتوا",
    protected: "محافظت‌شده",
    noGate: "بدون قفل",
    uploaded: (by, when) => `آپلودشده ${by ? `توسط ${by} ` : ""}${when}`,
    copyLink: "کپی لینک",
    tryIt: "امتحان",
    tryItHint: "ربات را با این لینک باز می‌کند، همان‌طور که بازدیدکننده می‌بیند",
    more: "کارهای بیشتر",
    deleteContent: "حذف محتوا",
    deleteTitle: "این محتوا حذف شود؟",
    deleteText:
      "لینکش فوراً از کار می‌افتد و جواب می‌دهد که دیگر فعال نیست. فایل‌هایی که قبلاً تحویل شده در چت افراد می‌مانند، مگر مشاهدهٔ زمان‌دارشان تمام شود.",
    keepIt: "نگه دار",
    deleted: "حذف شد",
    delete: "حذف",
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

function Settings({ content, canManage, timeZone }: { content: ContentRow; canManage: boolean; timeZone: string }) {
  const [title, setTitle] = React.useState(content.title);
  const [category, setCategory] = React.useState(content.category ?? "");
  const [mode, setMode] = React.useState<ViewMode>(content.viewMode);
  const [seconds, setSeconds] = React.useState<number>(content.viewSeconds ?? 30 * 60);
  const [custom, setCustom] = React.useState(false);
  const [protect, setProtect] = React.useState(content.protect);
  const [gated, setGated] = React.useState(content.gated);
  const [active, setActive] = React.useState(content.active);
  const [expiry, setExpiry] = React.useState("keep");
  const lang = useLang();
  const t = COPY[lang];
  const { data: page } = useContentPage({ bot: content.botId, q: "", category: null, state: "all", page: 1 });

  const save = useContentMutation<void>(() => {
    const body: Record<string, unknown> = { title, category, viewMode: mode, viewSeconds: mode === "timed" ? seconds : null, protect, gated, active };
    if (expiry === "never") body.clearExpiry = true;
    else if (expiry !== "keep") body.expiresAt = new Date(Date.now() + Number(expiry) * 86_400_000).toISOString();
    return api<ContentRow>(`/content/${content.id}`, { method: "PUT", body });
  });
  const errors = save.error instanceof ApiError ? save.error.fields : {};

  const dirty =
    title.trim() !== content.title ||
    (category.trim() || null) !== content.category ||
    mode !== content.viewMode ||
    (mode === "timed" && seconds !== content.viewSeconds) ||
    protect !== content.protect ||
    gated !== content.gated ||
    active !== content.active ||
    expiry !== "keep";

  const categoryOptions = [...new Set([...(page?.categories ?? []), ...(category ? [category] : [])])].map((c) => ({ value: c, label: c }));
  const keepLabel = content.expiresAt ? t.keep(shortDate(content.expiresAt, timeZone, lang)) : t.never;
  const expiryChoices = [
    { value: "keep", label: keepLabel },
    { value: "never", label: t.expiry.never },
    { value: "1", label: t.expiry.day1 },
    { value: "3", label: t.expiry.day3 },
    { value: "7", label: t.expiry.week },
    { value: "30", label: t.expiry.days30 },
  ];
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.round((seconds % 3600) / 60);

  return (
    <section className="relative border border-border">
      <Corners />
      <div className="border-b border-border px-6 py-5 sm:px-8">
        <h2 className="font-display text-[24px] font-medium">{t.settingsTitle}</h2>
        <p className="mt-1 text-[13.5px] text-muted-foreground">{t.settingsText}</p>
      </div>
      <fieldset disabled={!canManage} className="min-w-0 divide-y divide-border">
        <FieldRow label={t.title} description={t.titleHint} error={errors.title}>
          <Input dir="auto" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
        </FieldRow>
        <FieldRow label={t.category} description={t.categoryHint} error={errors.category}>
          <Combobox
            value={category || undefined}
            onValueChange={setCategory}
            onCreate={setCategory}
            options={categoryOptions}
            placeholder={t.noCategory}
            searchPlaceholder={t.typeCategory}
            emptyText={t.createCategory}
            disabled={!canManage}
          />
        </FieldRow>
        <FieldRow
          label={t.viewing}
          description={t.viewingHint}
          error={errors.viewSeconds}
        >
          <Segmented<ViewMode>
            label={t.viewing}
            value={mode}
            onChange={setMode}
            options={[
              { value: "stays", label: t.stays },
              { value: "timed", label: t.disappears, icon: <Timer /> },
            ]}
          />
          {mode === "timed" && (
            <div className="mt-2 grid gap-3">
              <div className="flex flex-wrap gap-1.5">
                {presets.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => {
                      setSeconds(p);
                      setCustom(false);
                    }}
                    className={cn(
                      "focus-ring h-8 rounded-full border px-3 text-[12.5px] transition-colors",
                      !custom && seconds === p ? "border-foreground bg-foreground text-background" : "border-border hover:bg-muted",
                    )}
                  >
                    {shortDuration(p, lang)}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setCustom(true)}
                  className={cn(
                    "focus-ring h-8 rounded-full border px-3 text-[12.5px] transition-colors",
                    custom || !presets.includes(seconds) ? "border-foreground bg-foreground text-background" : "border-border hover:bg-muted",
                  )}
                >
                  {t.other}
                </button>
              </div>
              {(custom || !presets.includes(seconds)) && (
                <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
                  <Input
                    type="number"
                    min={0}
                    max={47}
                    value={hours}
                    onChange={(e) => setSeconds(Math.min(maxViewSeconds, Math.max(0, Number(e.target.value)) * 3600 + minutes * 60))}
                    className="w-20"
                    aria-label={t.hours}
                  />
                  {t.h}
                  <Input
                    type="number"
                    min={0}
                    max={59}
                    value={minutes}
                    onChange={(e) => setSeconds(Math.min(maxViewSeconds, hours * 3600 + Math.min(59, Math.max(0, Number(e.target.value))) * 60))}
                    className="w-20"
                    aria-label={t.minutes}
                  />
                  {t.min}
                </div>
              )}
            </div>
          )}
        </FieldRow>
        <FieldRow label={t.protection} description={t.protectionHint}>
          <label className="flex items-center gap-3 text-[13.5px]">
            <Switch checked={protect} onCheckedChange={setProtect} /> {t.protectionLabel}
          </label>
        </FieldRow>
        <FieldRow label={t.gate} description={t.gateHint}>
          <label className="flex items-center gap-3 text-[13.5px]">
            <Switch checked={gated} onCheckedChange={setGated} /> {t.gateLabel}
          </label>
        </FieldRow>
        <FieldRow label={t.link} description={t.linkHint}>
          <label className="flex items-center gap-3 text-[13.5px]">
            <Switch checked={active} onCheckedChange={setActive} /> {t.linkLabel}
          </label>
        </FieldRow>
        <FieldRow label={t.ends} description={t.endsHint}>
          <Select value={expiry} onValueChange={setExpiry} options={expiryChoices} />
        </FieldRow>
      </fieldset>
      {canManage && (
        <div className="flex items-center justify-between gap-4 border-t border-border bg-muted/40 px-6 py-3.5 sm:px-8">
          <span className="text-[12.5px] text-muted-foreground">{dirty ? t.unsaved : t.saved}</span>
          <Button
            size="sm"
            disabled={!dirty}
            loading={save.isPending}
            onClick={() =>
              save.mutate(undefined, {
                onSuccess: () => {
                  setExpiry("keep");
                  toast.success(t.savedToast);
                },
                onError: (e) => !(e instanceof ApiError && e.code === "invalid") && toast.error(errorMessage(e)),
              })
            }
          >
            {t.save}
          </Button>
        </div>
      )}
    </section>
  );
}

function LinkCell({ content }: { content: ContentRow }) {
  const [tag, setTag] = React.useState("");
  const clean = tag.replace(/[^A-Za-z0-9_]/g, "").slice(0, 32);
  const tagged = clean ? `${content.link}-${clean}` : null;
  const t = COPY[useLang()];
  return (
    <Cell title={t.link}>
      <button
        type="button"
        dir="ltr"
        onClick={() => copyText(content.link, t.copied.link)}
        className="focus-ring group flex w-full items-start gap-3 rounded-xl border border-border bg-muted/40 px-4 py-3 text-start transition-colors hover:bg-muted"
      >
        <span className="min-w-0 flex-1 font-mono text-[13px] break-all">{content.link}</span>
        <Copy className="mt-0.5 size-4 shrink-0 text-muted-foreground group-hover:text-foreground" />
      </button>
      <div className="mt-5 grid gap-2">
        <label htmlFor="source-tag" className="flex items-center gap-2 text-[13px] font-medium">
          <Tag className="size-3.5 text-muted-foreground" /> {t.perChannel}
        </label>
        <Input id="source-tag" dir="ltr" value={tag} onChange={(e) => setTag(e.target.value)} placeholder={t.channelName} />
        <p className="text-[12.5px] leading-relaxed text-muted-foreground">{t.perChannelText}</p>
        {tagged && (
          <button
            type="button"
            dir="ltr"
            onClick={() => copyText(tagged, t.copied.tagged)}
            className="focus-ring flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-start font-mono text-[12px] break-all hover:bg-muted"
          >
            <span className="min-w-0 flex-1">{tagged}</span>
            <Copy className="size-3.5 shrink-0 text-muted-foreground" />
          </button>
        )}
      </div>
    </Cell>
  );
}

function PostCell({ content }: { content: ContentRow }) {
  // The post is the bot's words, in its language (as it sends it to the uploader).
  const botLang = useBots().data?.bots.find((b) => b.id === content.botId)?.language ?? "en";
  const text = `${content.title}\n\n${watchLabel(botLang)}: ${content.link}`;
  const t = COPY[useLang()];
  return (
    <Cell
      title={t.post}
      aside={
        <span className="flex gap-1.5">
          <Button size="sm" variant="secondary" className="h-7 px-2.5 text-xs" onClick={() => copyText(text, t.copied.post)}>
            <Copy /> {t.copyText}
          </Button>
          <Button asChild size="sm" className="h-7 px-2.5 text-xs">
            <Link href={`/channel-posts?new=1&content=${content.id}&bot=${content.botId}`}>
              <Megaphone /> {t.postIt}
            </Link>
          </Button>
        </span>
      }
    >
      {/* The post as the bot made it: its words are the bot's, so it reads left to right. */}
      <div dir="ltr" className="rounded-2xl bg-[radial-gradient(var(--border)_1px,transparent_1px)] [background-size:14px_14px] p-3">
        <div className="max-w-[320px] overflow-hidden rounded-2xl rounded-es-md border border-border bg-card shadow-soft">
          <div className="px-3.5 pt-3 pb-2.5">
            <div dir="auto" className="text-[14px] font-semibold">
              {content.title}
            </div>
            <div dir="auto" className="mt-1 text-[13px] text-muted-foreground">
              {watchHint(content.botUsername, botLang)}
            </div>
          </div>
          <div dir="auto" className="border-t border-border px-3 py-2 text-center text-[13px] font-medium text-blue-text">{watchLabel(botLang)}</div>
        </div>
      </div>
      <p className="mt-3 text-[12.5px] leading-relaxed text-muted-foreground">{t.postNote}</p>
    </Cell>
  );
}

function NumbersCell({ detail }: { detail: ContentDetail }) {
  const max = Math.max(1, ...detail.deliveriesByDay.map((d) => d.count));
  const lang = useLang();
  const t = COPY[lang];
  return (
    <Cell title={t.delivered}>
      <div className="flex items-end gap-6">
        <div>
          <div className="font-display tabular text-[44px] leading-none font-medium">{count(detail.content.deliveries, lang)}</div>
          <div className="mt-1.5 text-[12.5px] text-muted-foreground">{t.inAll(count(detail.deliveriesToday, lang))}</div>
        </div>
        {/* Days run left to right, like the panel's other charts. */}
        <div dir="ltr" className="flex h-12 flex-1 items-end gap-[3px]" aria-label={t.perDay}>
          {detail.deliveriesByDay.map((d) => (
            <Tooltip
              key={d.day}
              content={t.onDay(
                count(d.count, lang),
                new Date(`${d.day}T00:00:00Z`).toLocaleDateString(LOCALE[lang], { month: "short", day: "numeric", timeZone: "UTC" }),
              )}
            >
              <span
                className={cn("flex-1 rounded-sm", d.count ? "bg-blue" : "bg-border")}
                style={{ height: `${Math.max(8, (d.count / max) * 100)}%` }}
              />
            </Tooltip>
          ))}
        </div>
      </div>
      {detail.timedPending > 0 && (
        <p className="mt-4 flex items-center gap-2 text-[12.5px] text-amber-text">
          <Timer className="size-3.5" /> {t.timedOpen(detail.timedPending)}
        </p>
      )}
      {detail.sources.length > 0 && (
        <ul className="mt-5 divide-y divide-border border-t border-border">
          {detail.sources.map((s) => (
            <li key={s.source} className="flex items-center justify-between py-2 text-[13px]">
              <span className={cn("font-mono text-[12px]", !s.source && "font-sans text-muted-foreground")}>{s.source || t.noTag}</span>
              <span className="tabular">{count(s.count, lang)}</span>
            </li>
          ))}
        </ul>
      )}
    </Cell>
  );
}

function Items({ detail }: { detail: ContentDetail }) {
  const lang = useLang();
  const t = COPY[lang];
  return (
    <section className="relative border border-border">
      <Corners />
      <div className="border-b border-border px-6 py-5 sm:px-8">
        <h2 className="font-display text-[24px] font-medium">{t.inside}</h2>
        <p className="mt-1 text-[13.5px] text-muted-foreground">{t.insideText}</p>
      </div>
      <ol className="divide-y divide-border">
        {detail.items.map((item) => (
          <li key={item.position} className="flex items-center gap-4 px-6 py-3.5 sm:px-8">
            <span className="w-5 text-end font-mono text-[12px] text-subtle">{digits(lang, item.position + 1)}</span>
            <IconTile tone={kindTones[item.kind] ?? "neutral"} className="size-8 [&_svg]:size-4">
              <KindIcon kind={item.kind} />
            </IconTile>
            <div className="min-w-0 flex-1">
              <div dir="auto" className="truncate text-start text-[14px]">
                {item.fileName ?? (item.text ? item.text.split("\n")[0] : kindName(item.kind, lang))}
              </div>
              {item.fileName && item.text && (
                <div dir="auto" className="truncate text-start text-[12.5px] text-muted-foreground">
                  {item.text.split("\n")[0]}
                </div>
              )}
            </div>
            {item.inAlbum && <Badge tone="violet">{t.album}</Badge>}
            <span className="hidden w-16 text-end font-mono text-[12px] text-muted-foreground sm:block">
              {item.duration ? clockDuration(item.duration, lang) : ""}
            </span>
            <span className="w-20 text-end font-mono text-[12px] text-muted-foreground">{item.fileSize ? bytes(item.fileSize, lang) : ""}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function ContentDetailView({ id }: { id: string }) {
  const router = useRouter();
  const { data: detail, isLoading, error } = useContentDetail(id);
  const { data: me } = useMe();
  const canManage = !!me?.user.can.operate;
  const [removing, setRemoving] = React.useState(false);
  const remove = useContentMutation<void, void>(() => api<void>(`/content/${id}`, { method: "DELETE" }));
  const lang = useLang();
  const t = COPY[lang];

  React.useEffect(() => {
    if (detail) document.title = `${detail.content.title} · Sponsor Bot`;
  }, [detail]);

  if (error instanceof ApiError && error.status === 404)
    return (
      <PageSection className="py-24">
        <EmptyState
          icon={<Trash2 />}
          title={t.gone}
          description={t.goneText}
          action={
            <Button asChild variant="secondary">
              <Link href="/content">
                <ArrowLeft /> {t.allContent}
              </Link>
            </Button>
          }
        />
      </PageSection>
    );

  if (isLoading || !detail || !me)
    return (
      <div className="grid gap-4 px-6 pt-12 sm:px-8 lg:px-10">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-11 w-96" />
        <Skeleton className="h-4 w-80" />
      </div>
    );

  const c = detail.content;

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <Link href="/content" className="focus-ring inline-flex items-center gap-1.5 rounded hover:text-foreground">
              <ArrowLeft className="size-3.5" /> {t.content}
            </Link>
            <span className="text-border-strong">/</span>
            <StateBadge row={c} lang={lang} />
            {c.viewMode === "timed" && c.viewSeconds ? (
              <Badge tone="amber">
                <Timer /> {shortDuration(c.viewSeconds, lang)}
              </Badge>
            ) : null}
            {c.protect && (
              <Badge tone="outline">
                <Lock /> {t.protected}
              </Badge>
            )}
            {!c.gated && <Badge tone="violet">{t.noGate}</Badge>}
          </>
        }
        title={
          <span className="flex items-center gap-4">
            <IconTile tone={kindTones[c.kind] ?? "neutral"} className="size-12 [&_svg]:size-6">
              <KindIcon kind={c.kind} />
            </IconTile>
            <span className="min-w-0">{c.title}</span>
          </span>
        }
        description={
          <>
            <span dir="ltr" className="font-mono text-[14px] text-foreground">
              @{c.botUsername}
            </span>
            <span className="mx-2 text-border-strong">·</span>
            {itemsLabel(c.kind, c.itemCount, lang)}
            {c.totalBytes > 0 && `${lang === "fa" ? "، " : ", "}${bytes(c.totalBytes, lang)}`}
            <span className="mx-2 text-border-strong">·</span>
            {t.uploaded(detail.uploadedByName, relativeTime(c.createdAt, undefined, lang))}
          </>
        }
        actions={
          <>
            <Button variant="secondary" onClick={() => copyText(c.link, t.copied.link)}>
              <Copy /> {t.copyLink}
            </Button>
            <Tooltip content={t.tryItHint}>
              <Button asChild variant="secondary">
                <a href={c.link} target="_blank" rel="noreferrer">
                  <ExternalLink /> {t.tryIt}
                </a>
              </Button>
            </Tooltip>
            {canManage && (
              <Menu>
                <MenuTrigger asChild>
                  <Button variant="secondary" size="icon" aria-label={t.more}>
                    <MoreHorizontal />
                  </Button>
                </MenuTrigger>
                <MenuContent align="end">
                  <MenuItem tone="danger" onSelect={() => setRemoving(true)}>
                    <Trash2 /> {t.deleteContent}
                  </MenuItem>
                </MenuContent>
              </Menu>
            )}
          </>
        }
      />

      <PageSection>
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <div className="grid min-w-0 content-start gap-8">
            <Settings key={`${c.id}-${c.title}-${c.viewMode}-${c.viewSeconds}-${c.protect}-${c.gated}-${c.active}-${c.category}-${c.expiresAt}`} content={c} canManage={canManage} timeZone={me.workspace.timeZone} />
            <Items detail={detail} />
          </div>
          <div className="relative min-w-0 self-start border border-border">
            <Corners />
            <div className="divide-y divide-border">
              <LinkCell content={c} />
              <PostCell content={c} />
              <NumbersCell detail={detail} />
            </div>
          </div>
        </div>
      </PageSection>

      <Dialog open={removing} onOpenChange={setRemoving}>
        <DialogContent
          title={t.deleteTitle}
          description={t.deleteText}
        >
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="ghost">{t.keepIt}</Button>
            </DialogClose>
            <Button
              variant="danger"
              loading={remove.isPending}
              onClick={() =>
                remove.mutate(undefined, {
                  onSuccess: () => {
                    toast.success(t.deleted);
                    router.replace("/content");
                  },
                  onError: (e) => toast.error(errorMessage(e)),
                })
              }
            >
              <Trash2 /> {t.delete}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
