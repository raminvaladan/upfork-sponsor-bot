"use client";

import { ArrowLeft, Check, CalendarClock, FlaskConical, Film, ImagePlus, Link2, Plus, Save, Send, Trash2, Users, X } from "lucide-react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import * as React from "react";
import { toast } from "sonner";
import { BotAvatar } from "@/components/bots/bot-avatar";
import { ChatPreview } from "@/components/bots/chat-preview";
import { useLang } from "@/components/i18n/lang-provider";
import { PageHeader, PageSection } from "@/components/shell/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DateTimePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { HtmlEditor, htmlProblem } from "@/components/ui/html-editor";
import { Input } from "@/components/ui/input";
import { Corners } from "@/components/ui/marks";
import { Segmented } from "@/components/ui/segmented";
import { Combobox, Select } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/toggle";
import { ApiError, errorMessage } from "@/lib/api";
import { useBots } from "@/lib/bots";
import {
  broadcastAction,
  broadcastsKey,
  createBroadcast,
  isEveryone,
  mediaLabel,
  removeMedia,
  sampleName,
  segmentLine,
  sendBroadcast,
  testBroadcast,
  updateBroadcast,
  uploadMedia,
  useAudience,
  useBroadcastMutation,
  type BroadcastButton,
  type BroadcastDetail,
  type BroadcastInput,
  type Segment,
} from "@/lib/broadcasts";
import { useContentPage } from "@/lib/content";
import { count, plural } from "@/lib/format";
import { digits, ltr, type Copy, type Lang } from "@/lib/i18n";
import { useMe } from "@/lib/session";
import { dateTime } from "@/lib/time";
import { displayName, useUsers } from "@/lib/users";
import { cn } from "@/lib/utils";

const COPY: Copy<{
  speeds: [string, string][];
  days: string;
  daysLabel: (label: string) => string;
  noTag: string;
  remove: (what: string) => string;
  test: {
    title: string;
    description: string;
    through: string;
    to: string;
    toHint: string;
    search: string;
    pick: string;
    noMatch: string;
    sent: string;
    send: string;
  };
  cancel: string;
  buttonProblem: string;
  saved: string;
  checkFields: string;
  scheduledFor: (when: string) => string;
  goingOut: string;
  broadcasts: string;
  draft: string;
  new: string;
  unsaved: string;
  newTitle: string;
  description: string;
  unschedule: string;
  saveDraft: string;
  s1: { title: string; description: string; name: string; namePlaceholder: string; bots: string; people: (n: number) => string; notRunning: string };
  s2: {
    title: string;
    description: string;
    now: (n: number) => string;
    who: string;
    everyone: string;
    some: string;
    joined: [string, string];
    active: [string, string];
    away: [string, string];
    sources: string;
    sourcesHint: string;
    sourcesPlaceholder: string;
    content: string;
    contentHint: string;
    aPiece: string;
    addContent: string;
    searchTitles: string;
    speaking: string;
    speakingHint: string;
    premium: string;
    eachOnce: string;
  };
  s3: {
    title: string;
    withMedia: string;
    withoutMedia: string;
    message: string;
    placeholder: string;
    media: string;
    replace: string;
    removeMedia: string;
    drop: string;
  };
  s4: { title: string; description: string; add: string; none: string; text: string; textLabel: (n: string) => string; linkLabel: (n: string) => string; remove: string };
  s5: { title: string; speed: string; speedHint: string; silent: string; silentHint: string; protect: string; protectHint: string };
  sendTest: string;
  later: string;
  schedule: string;
  sendNow: string;
  preview: string;
  previewEmpty: string;
  button: string;
  goesTo: (name: string, segment: string, people: string | null) => React.ReactNode;
  confirm: { title: string; description: (n: number, rate: number) => string; notYet: string; sendTo: (n: number) => string };
}> = {
  en: {
    speeds: [
      ["5", "Gentle · 5 a second"],
      ["10", "Steady · 10 a second"],
      ["20", "Normal · 20 a second"],
      ["25", "Fastest · 25 a second"],
    ],
    days: "days",
    daysLabel: (label) => `${label}: days`,
    noTag: "no tag",
    remove: (what) => `Remove ${what}`,
    test: {
      title: "Send a test",
      description: "To one person, straight away, with their name. It doesn’t count towards the broadcast. Start the bot from your own Telegram to test on yourself.",
      through: "Through",
      to: "To",
      toHint: "Search by name, @username or Telegram id.",
      search: "Search people",
      pick: "Pick a person",
      noMatch: "Nobody matches.",
      sent: "Test sent",
      send: "Send the test",
    },
    cancel: "Cancel",
    buttonProblem: "Every button needs its text and a link starting with https://, http:// or tg://.",
    saved: "Saved",
    checkFields: "Check the highlighted parts.",
    scheduledFor: (when) => `Scheduled for ${when}`,
    goingOut: "It’s going out",
    broadcasts: "Broadcasts",
    draft: "Draft",
    new: "New",
    unsaved: "Unsaved changes",
    newTitle: "New broadcast",
    description: "Pick the bots and who should get it, write it, test it on yourself, then send it now or later.",
    unschedule: "Unschedule",
    saveDraft: "Save draft",
    s1: {
      title: "Name and bots",
      description: "The name is only for you. Each person hears it once, through the first of these bots they use.",
      name: "Name",
      namePlaceholder: "What it’s about, for your list",
      bots: "Bots",
      people: (n) => `${count(n, "en")} people`,
      notRunning: "Not running",
    },
    s2: {
      title: "Who gets it",
      description: "Never anyone who blocked the bot or whom you banned.",
      now: (n) => `${n === 1 ? "person" : "people"} now`,
      who: "Who",
      everyone: "Everyone",
      some: "Some of them",
      joined: ["New in the last", "days"],
      active: ["Active in the last", "days"],
      away: ["Away for at least", "days"],
      sources: "Came from these source tags",
      sourcesHint: "The tag after a content link’s code (t.me/bot?start=code-tag). “no tag” takes everyone else.",
      sourcesPlaceholder: "Type a tag and press Enter",
      content: "Took this content",
      contentHint: "Pick one bot to choose from its content.",
      aPiece: "A piece of content",
      addContent: "Add a piece of content",
      searchTitles: "Search titles",
      speaking: "Speaking",
      speakingHint: "Telegram’s language code for their app.",
      premium: "Only Telegram Premium users",
      eachOnce: " · each person once",
    },
    s3: {
      title: "The message",
      withMedia: "With a picture or video the text is its caption: 1,024 characters.",
      withoutMedia: "Up to 4,096 characters. {first_name} becomes each person’s first name.",
      message: "Message",
      placeholder: "Hi {first_name}! …",
      media: "Picture, video or GIF",
      replace: "Replace",
      removeMedia: "Remove the picture or video",
      drop: "Drop a picture (10 MB), an MP4 or a GIF (20 MB), or click to choose",
    },
    s4: {
      title: "Buttons",
      description: "Link buttons under the message, one per row.",
      add: "Add a button",
      none: "No buttons: just the message.",
      text: "Button text",
      textLabel: (n) => `Button ${n} text`,
      linkLabel: (n) => `Button ${n} link`,
      remove: "Remove the button",
    },
    s5: {
      title: "How it goes out",
      speed: "Speed",
      speedHint: "Per bot. Replies to people using the bot always go first; Telegram allows about 30 messages a second.",
      silent: "Arrive without a sound",
      silentHint: "Good for late hours.",
      protect: "Protect it",
      protectHint: "No forwarding or saving the picture or video.",
    },
    sendTest: "Send a test",
    later: "Later: pick a time",
    schedule: "Schedule",
    sendNow: "Send now",
    preview: "Preview",
    previewEmpty: "<i>Your message shows here.</i>",
    button: "Button",
    goesTo: (name, segment, people) => (
      <>
        {"{first_name}"} shows as “{name}” here. Goes to: {segment.toLowerCase()}
        {people ? `, ${people} right now` : ""}.
      </>
    ),
    confirm: {
      title: "Send it now?",
      description: (n, rate) => `It starts going out at once to ${plural(n, "person", "people", "en")}, ${rate} a second per bot. You can pause or cancel it while it goes.`,
      notYet: "Not yet",
      sendTo: (n) => `Send to ${count(n, "en")}`,
    },
  },
  fa: {
    speeds: [
      ["5", "آرام · ۵ در ثانیه"],
      ["10", "یکنواخت · ۱۰ در ثانیه"],
      ["20", "معمولی · ۲۰ در ثانیه"],
      ["25", "سریع‌ترین · ۲۵ در ثانیه"],
    ],
    days: "روز",
    daysLabel: (label) => `${label}: روز`,
    noTag: "بدون برچسب",
    remove: (what) => `حذف ${what}`,
    test: {
      title: "ارسال آزمایشی",
      description: "به یک نفر، همین حالا، با نامش. جزو ارسال شمرده نمی‌شود. برای آزمایش روی خودتان، ربات را از تلگرام خودتان استارت کنید.",
      through: "از طریق",
      to: "به",
      toHint: "با نام، نام کاربری یا شناسهٔ تلگرام جستجو کنید.",
      search: "جستجوی افراد",
      pick: "یک نفر را انتخاب کنید",
      noMatch: "کسی پیدا نشد.",
      sent: "پیام آزمایشی فرستاده شد",
      send: "ارسال آزمایشی",
    },
    cancel: "انصراف",
    buttonProblem: `هر دکمه به متن و لینکی نیاز دارد که با ${ltr("https://")}، ${ltr("http://")} یا ${ltr("tg://")} شروع شود.`,
    saved: "ذخیره شد",
    checkFields: "بخش‌های مشخص‌شده را بررسی کنید.",
    scheduledFor: (when) => `زمان‌بندی‌شده برای ${when}`,
    goingOut: "در حال ارسال است",
    broadcasts: "ارسال همگانی",
    draft: "پیش‌نویس",
    new: "جدید",
    unsaved: "تغییرهای ذخیره‌نشده",
    newTitle: "ارسال همگانی جدید",
    description: "ربات‌ها و گیرنده‌ها را انتخاب کنید، پیام را بنویسید، روی خودتان امتحانش کنید، و بعد همین حالا یا بعداً بفرستید.",
    unschedule: "لغو زمان‌بندی",
    saveDraft: "ذخیرهٔ پیش‌نویس",
    s1: {
      title: "نام و ربات‌ها",
      description: "نام فقط برای خود شماست. هر نفر پیام را یک بار می‌گیرد، از اولین رباتی که از میان این‌ها استفاده می‌کند.",
      name: "نام",
      namePlaceholder: "دربارهٔ چیست، برای فهرست خودتان",
      bots: "ربات‌ها",
      people: (n) => `${count(n, "fa")} نفر`,
      notRunning: "در حال اجرا نیست",
    },
    s2: {
      title: "گیرنده‌ها",
      description: "هیچ‌وقت به کسی که ربات را مسدود کرده یا شما محرومش کرده‌اید.",
      now: () => "نفر، همین حالا",
      who: "چه کسانی",
      everyone: "همه",
      some: "بعضی از آن‌ها",
      joined: ["آمده در", "روز گذشته"],
      active: ["فعال در", "روز گذشته"],
      away: ["نیامده دست‌کم", "روز"],
      sources: "با این برچسب‌های منبع آمده‌اند",
      sourcesHint: `برچسبِ بعد از کد لینک محتوا (${ltr("t.me/bot?start=code-tag")}). «بدون برچسب» بقیه را می‌گیرد.`,
      sourcesPlaceholder: "یک برچسب بنویسید و Enter بزنید",
      content: "این محتوا را گرفته‌اند",
      contentHint: "برای انتخاب از محتوای یک ربات، فقط یک ربات را انتخاب کنید.",
      aPiece: "یک محتوا",
      addContent: "افزودن محتوا",
      searchTitles: "جستجوی عنوان‌ها",
      speaking: "زبان",
      speakingHint: "کد زبان اپ تلگرامشان.",
      premium: "فقط کاربران تلگرام پریمیوم",
      eachOnce: " · هر نفر یک بار",
    },
    s3: {
      title: "پیام",
      withMedia: "با تصویر یا ویدیو، متن زیرنویس آن است: ۱٬۰۲۴ کاراکتر.",
      withoutMedia: "تا ۴٬۰۹۶ کاراکتر. {first_name} به نام کوچک هر نفر تبدیل می‌شود.",
      message: "پیام",
      placeholder: "سلام {first_name}! …",
      media: "تصویر، ویدیو یا GIF",
      replace: "جایگزینی",
      removeMedia: "حذف تصویر یا ویدیو",
      drop: "یک تصویر (۱۰ مگابایت)، یک MP4 یا GIF (۲۰ مگابایت) را اینجا رها کنید، یا برای انتخاب کلیک کنید",
    },
    s4: {
      title: "دکمه‌ها",
      description: "دکمه‌های لینک زیر پیام، هر کدام در یک ردیف.",
      add: "افزودن دکمه",
      none: "بدون دکمه: فقط پیام.",
      text: "متن دکمه",
      textLabel: (n) => `متن دکمهٔ ${n}`,
      linkLabel: (n) => `لینک دکمهٔ ${n}`,
      remove: "حذف دکمه",
    },
    s5: {
      title: "نحوهٔ ارسال",
      speed: "سرعت",
      speedHint: "برای هر ربات. پاسخ به کسانی که با ربات کار می‌کنند همیشه جلوتر است؛ تلگرام حدود ۳۰ پیام در ثانیه اجازه می‌دهد.",
      silent: "بی‌صدا برسد",
      silentHint: "برای ساعت‌های دیروقت خوب است.",
      protect: "محافظتش کن",
      protectHint: "بدون امکان فوروارد یا ذخیرهٔ تصویر و ویدیو.",
    },
    sendTest: "ارسال آزمایشی",
    later: "بعداً: یک زمان انتخاب کنید",
    schedule: "زمان‌بندی",
    sendNow: "ارسال همین حالا",
    preview: "پیش‌نمایش",
    previewEmpty: "<i>پیام شما اینجا نشان داده می‌شود.</i>",
    button: "دکمه",
    goesTo: (name, segment, people) => (
      <>
        {"{first_name}"} اینجا «{name}» نشان داده می‌شود. گیرنده‌ها: {segment}
        {people ? `، ${people} همین حالا` : ""}.
      </>
    ),
    confirm: {
      title: "همین حالا فرستاده شود؟",
      description: (n, rate) =>
        `بلافاصله برای ${count(n, "fa")} نفر فرستاده می‌شود، ${digits("fa", rate)} پیام در ثانیه برای هر ربات. در حین ارسال می‌توانید متوقف یا لغوش کنید.`,
      notYet: "هنوز نه",
      sendTo: (n) => `ارسال به ${count(n, "fa")} نفر`,
    },
  },
};

const handle = (username: string, lang: Lang) => (lang === "fa" ? ltr(`@${username}`) : `@${username}`);

function emptyInput(botIds: string[]): BroadcastInput {
  return { name: "", bots: botIds, segment: {}, text: "", buttons: [], protect: false, silent: false, rate: 20 };
}

function inputOf(detail: BroadcastDetail): BroadcastInput {
  const b = detail.broadcast;
  return {
    name: b.name,
    bots: b.bots.map((x) => x.id),
    segment: b.segment,
    text: b.text ?? "",
    buttons: detail.buttons,
    protect: detail.protect,
    silent: detail.silent,
    rate: b.rate,
  };
}

/** Waits a moment after the last change before asking the server again (the audience count). */
function useSettled<T>(value: T, ms = 400) {
  const [settled, setSettled] = React.useState(value);
  React.useEffect(() => {
    const id = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return settled;
}

function Section({ step, title, description, children, aside }: { step: number; title: string; description?: string; children: React.ReactNode; aside?: React.ReactNode }) {
  const lang = useLang();
  return (
    <section className="grid gap-4 border-b border-border px-6 py-7 last:border-b-0 sm:px-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <span className="font-mono text-[11px] text-subtle">{digits(lang, `0${step}`)}</span>
          <div>
            <h2 className="font-display text-[21px] leading-tight font-medium">{title}</h2>
            {description && <p className="mt-1 text-[13px] text-muted-foreground">{description}</p>}
          </div>
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** A number of days that can be switched on and off: "Active in the last [14] days". */
function DaysFilter({ label, unit, value, onChange, fallback }: { label: string; unit: string; value: number | null | undefined; onChange: (days: number | null) => void; fallback: number }) {
  const t = COPY[useLang()];
  const on = value != null;
  return (
    <div className={cn("flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3 transition-colors", on ? "border-blue/40 bg-blue-soft" : "border-border")}>
      <Switch checked={on} onCheckedChange={(checked) => onChange(checked ? fallback : null)} aria-label={label} />
      <span className="flex-1 text-[13.5px]">{label}</span>
      <div className="flex items-center gap-2">
        <Input
          type="number"
          min={1}
          max={3650}
          value={value ?? fallback}
          disabled={!on}
          onChange={(e) => onChange(Math.max(1, Math.min(3650, Number(e.target.value) || 1)))}
          className="h-8 w-20 text-end tabular"
          aria-label={t.daysLabel(label)}
        />
        <span className="text-[12.5px] text-muted-foreground">{unit}</span>
      </div>
    </div>
  );
}

/** Words typed and turned into chips: source tags, languages. */
function ChipsInput({ values, onChange, placeholder, suggestions = [], clean }: { values: string[]; onChange: (values: string[]) => void; placeholder: string; suggestions?: string[]; clean: (raw: string) => string }) {
  const lang = useLang();
  const t = COPY[lang];
  const [draft, setDraft] = React.useState("");
  const add = (raw: string) => {
    const value = clean(raw);
    if (!value || values.includes(value)) return;
    onChange([...values, value]);
    setDraft("");
  };
  return (
    <div className="grid gap-2">
      <div className="flex min-h-10 flex-wrap items-center gap-1.5 rounded-lg border border-border-strong bg-card px-2 py-1.5 focus-within:border-blue focus-within:ring-4 focus-within:ring-(--ring)">
        {values.map((v) => (
          <span key={v || "none"} className="inline-flex h-7 items-center gap-1 rounded-md bg-muted pe-1 ps-2 font-mono text-[12px]">
            {v || <span className="font-sans text-muted-foreground">{t.noTag}</span>}
            <button type="button" aria-label={t.remove(v || t.noTag)} onClick={() => onChange(values.filter((x) => x !== v))} className="focus-ring grid size-5 place-items-center rounded text-muted-foreground hover:text-foreground">
              <X className="size-3" />
            </button>
          </span>
        ))}
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if ((e.key === "Enter" || e.key === "," || e.key === " ") && draft.trim()) {
              e.preventDefault();
              add(draft);
            } else if (e.key === "Backspace" && !draft && values.length) onChange(values.slice(0, -1));
          }}
          onBlur={() => draft.trim() && add(draft)}
          placeholder={values.length ? "" : placeholder}
          className="h-7 min-w-[120px] flex-1 bg-transparent px-1 text-[13px] outline-none placeholder:text-subtle"
        />
      </div>
      {suggestions.filter((s) => !values.includes(s)).length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {suggestions
            .filter((s) => !values.includes(s))
            .map((s) => (
              <button
                key={s || "none"}
                type="button"
                onClick={() => onChange([...values, s])}
                className={cn(
                  "focus-ring h-6 rounded-md border border-dashed border-border-strong px-2 text-[11.5px] text-muted-foreground hover:border-blue hover:text-blue-text",
                  (s || lang === "en") && "font-mono",
                )}
              >
                + {s || t.noTag}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}

function TestDialog({ id, bots, open, onOpenChange }: { id: string; bots: { id: string; username: string }[]; open: boolean; onOpenChange: (open: boolean) => void }) {
  const lang = useLang();
  const t = COPY[lang];
  const [botId, setBotId] = React.useState(bots[0]?.id ?? "");
  const [search, setSearch] = React.useState("");
  const [userId, setUserId] = React.useState<string | undefined>();
  const settled = useSettled(search, 250);
  const { data } = useUsers({ bot: botId || null, q: settled, filter: "all", sort: "seen", page: 1 });
  const test = useBroadcastMutation(() => testBroadcast(id, botId, Number(userId)));
  const options = (data?.users ?? []).filter((u) => !u.blockedAt).map((u) => ({
    value: String(u.userId),
    label: displayName(u),
    hint: u.username ? handle(u.username, lang) : String(u.userId),
  }));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={t.test.title} description={t.test.description}>
        <div className="grid gap-4">
          {bots.length > 1 && (
            <Field label={t.test.through}>
              <Select
                value={botId}
                onValueChange={(v) => {
                  setBotId(v);
                  setUserId(undefined);
                }}
                options={bots.map((b) => ({ value: b.id, label: handle(b.username, lang) }))}
              />
            </Field>
          )}
          <Field label={t.test.to} hint={t.test.toHint} error={test.error instanceof ApiError ? test.error.fields.userId : undefined}>
            <div className="grid gap-2">
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t.test.search} />
              <Combobox value={userId} onValueChange={setUserId} options={options} placeholder={t.test.pick} emptyText={t.test.noMatch} />
            </div>
          </Field>
          <DialogFooter>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              {t.cancel}
            </Button>
            <Button
              variant="blue"
              disabled={!userId}
              loading={test.isPending}
              onClick={() =>
                test.mutate(undefined, {
                  onSuccess: () => {
                    toast.success(t.test.sent);
                    onOpenChange(false);
                  },
                  onError: (e) => {
                    if (!(e instanceof ApiError && e.fields.userId)) toast.error(errorMessage(e));
                  },
                })
              }
            >
              <FlaskConical /> {t.test.send}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** A file's size, rounded the way people say it: "340 KB", "4.2 MB". */
function fileSize(bytes: number, lang: Lang) {
  const text = bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return lang === "fa" ? digits(lang, text.replace("KB", "کیلوبایت").replace("MB", "مگابایت")) : text;
}

/**
 * Writing a broadcast: its bots, who gets it, the message (with a picture or video and buttons), how fast, and then
 * a test, a time, or now. The preview on the right is the message as people will see it.
 */
export function BroadcastEditor({ detail, onCreated }: { detail?: BroadcastDetail; onCreated?: (id: string) => void }) {
  const lang = useLang();
  const t = COPY[lang];
  const client = useQueryClient();
  const { data: me } = useMe();
  const { data: list } = useBots();
  const bots = list?.bots ?? [];
  const timeZone = me?.workspace.timeZone ?? "UTC";
  const canManage = !!me?.user.can.manage;

  const [input, setInput] = React.useState<BroadcastInput>(() => (detail ? inputOf(detail) : emptyInput([])));
  const [id, setId] = React.useState<string | null>(detail?.broadcast.id ?? null);
  const [media, setMedia] = React.useState(detail?.media ?? null);
  const [mediaVersion, setMediaVersion] = React.useState(0);
  const [dirty, setDirty] = React.useState(!detail);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState<null | "save" | "upload" | "send">(null);
  const [testing, setTesting] = React.useState(false);
  const [confirm, setConfirm] = React.useState(false);
  const [at, setAt] = React.useState<Date | null>(detail?.broadcast.scheduledAt ? new Date(detail.broadcast.scheduledAt) : null);
  const [who, setWho] = React.useState<"everyone" | "some">(() => (detail && !isEveryone(detail.broadcast.segment) ? "some" : "everyone"));
  const fileInput = React.useRef<HTMLInputElement>(null);

  // A new broadcast starts with every running bot, once they've loaded.
  const [seeded, setSeeded] = React.useState(!!detail);
  if (!seeded && list) {
    setSeeded(true);
    setInput((i) => ({ ...i, bots: bots.filter((b) => b.status === "active").map((b) => b.id) }));
  }

  const update = (patch: Partial<BroadcastInput>) => {
    setInput((i) => ({ ...i, ...patch }));
    setDirty(true);
  };
  const setSegment = (patch: Partial<Segment>) => update({ segment: { ...input.segment, ...patch } });
  const segment = who === "everyone" ? {} : input.segment;
  const settledBots = useSettled(input.bots);
  const settledSegment = useSettled(segment);
  const audience = useAudience(settledBots, settledSegment);
  const { data: contentPage } = useContentPage({ bot: input.bots.length === 1 ? input.bots[0] : null, q: "", category: null, state: "all", page: 1 });
  const contentTitles = Object.fromEntries((contentPage?.items ?? []).map((c) => [c.id, c.title]));

  const limit = media ? 1024 : 4096;
  const textProblem = htmlProblem(input.text ?? "", limit, ["first_name"], !!media);
  const buttonProblem = input.buttons.find((b) => !b.text.trim() || !/^(https?|tg):\/\//i.test(b.url.trim())) ? t.buttonProblem : null;
  const ready = !!input.name.trim() && input.bots.length > 0 && (!!input.text?.trim() || !!media) && !textProblem && !buttonProblem;

  /** Saves (creating it the first time) and returns its id, or null when the server said no. */
  const save = async (quiet = false): Promise<string | null> => {
    const body = { ...input, segment, text: input.text?.trim() ? input.text : null };
    try {
      const saved = id ? await updateBroadcast(id, body) : await createBroadcast(body);
      setErrors({});
      setDirty(false);
      if (!id) {
        setId(saved.broadcast.id);
        onCreated?.(saved.broadcast.id);
      }
      client.invalidateQueries({ queryKey: broadcastsKey });
      if (!quiet) toast.success(t.saved);
      return saved.broadcast.id;
    } catch (error) {
      if (error instanceof ApiError && Object.keys(error.fields).length) {
        setErrors(error.fields);
        toast.error(t.checkFields);
      } else toast.error(errorMessage(error));
      return null;
    }
  };

  const run = async (kind: "save" | "upload" | "send", work: () => Promise<void>) => {
    setBusy(kind);
    try {
      await work();
    } finally {
      setBusy(null);
    }
  };

  const pickFile = (file: File) =>
    run("upload", async () => {
      const saved = id && !dirty ? id : await save(true);
      if (!saved) return;
      try {
        const next = await uploadMedia(saved, file);
        setMedia(next.media);
        setMediaVersion((v) => v + 1);
        setErrors((e) => ({ ...e, file: "" }));
      } catch (error) {
        const message = error instanceof ApiError && error.fields.file ? error.fields.file : errorMessage(error);
        setErrors((e) => ({ ...e, file: message }));
      }
    });

  const send = (when: Date | null) =>
    run("send", async () => {
      const saved = dirty || !id ? await save(true) : id;
      if (!saved) return;
      try {
        const sent = await sendBroadcast(saved, when ? when.toISOString() : null);
        toast.success(sent.broadcast.status === "scheduled" ? t.scheduledFor(dateTime(sent.broadcast.scheduledAt!, timeZone, lang)) : t.goingOut);
        setConfirm(false);
        // The page follows the broadcast: a sending one shows its progress.
        await client.invalidateQueries({ queryKey: broadcastsKey });
      } catch (error) {
        toast.error(errorMessage(error));
      }
    });

  const previewBot = bots.find((b) => b.id === input.bots[0]) ?? bots[0];
  const mediaSrc = id && media ? `/api/broadcasts/${id}/media?v=${mediaVersion}` : null;
  const scheduled = detail?.broadcast.status === "scheduled";

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <Link href="/broadcasts" className="inline-flex items-center gap-1.5 hover:text-foreground">
              <ArrowLeft className="size-3.5" /> {t.broadcasts}
            </Link>
            <span className="text-border-strong">/</span>
            {scheduled ? (
              <Badge tone="blue" dot>
                {t.scheduledFor(dateTime(detail!.broadcast.scheduledAt!, timeZone, lang))}
              </Badge>
            ) : (
              <Badge tone="outline">{id ? t.draft : t.new}</Badge>
            )}
            {dirty && id && <span className="text-[12px] text-subtle">{t.unsaved}</span>}
          </>
        }
        title={input.name.trim() || t.newTitle}
        description={t.description}
        actions={
          canManage ? (
            <>
              {scheduled && (
                <Button
                  variant="secondary"
                  onClick={() =>
                    broadcastAction(id!, "unschedule").then(
                      () => {
                        setAt(null);
                        client.invalidateQueries({ queryKey: broadcastsKey });
                      },
                      (e) => toast.error(errorMessage(e)),
                    )
                  }
                >
                  <X /> {t.unschedule}
                </Button>
              )}
              <Button variant="secondary" loading={busy === "save"} disabled={!dirty} onClick={() => run("save", async () => void (await save()))}>
                <Save /> {t.saveDraft}
              </Button>
            </>
          ) : undefined
        }
      />

      <PageSection>
        <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_400px]">
          <div className="relative border border-border">
            <Corners />
            <Section step={1} title={t.s1.title} description={t.s1.description}>
              <Field label={t.s1.name} error={errors.name}>
                <Input value={input.name} onChange={(e) => update({ name: e.target.value })} placeholder={t.s1.namePlaceholder} maxLength={80} />
              </Field>
              <div className="grid gap-2">
                <span className="text-[13px] font-medium">{t.s1.bots}</span>
                <div className="flex flex-wrap gap-2">
                  {bots.map((bot) => {
                    const on = input.bots.includes(bot.id);
                    return (
                      <button
                        key={bot.id}
                        type="button"
                        onClick={() => update({ bots: on ? input.bots.filter((b) => b !== bot.id) : [...input.bots, bot.id] })}
                        className={cn(
                          "focus-ring flex items-center gap-2.5 rounded-xl border py-1.5 pe-3 ps-1.5 text-start transition-colors",
                          on ? "border-foreground bg-card shadow-soft" : "border-border text-muted-foreground hover:border-border-strong",
                        )}
                        aria-pressed={on}
                      >
                        <BotAvatar bot={bot} size={28} />
                        <span>
                          <span className="block text-[13px] font-medium text-foreground">
                            <span dir="ltr">@{bot.username}</span>
                          </span>
                          <span className="block text-[11.5px]">{bot.status === "active" ? t.s1.people(bot.users) : t.s1.notRunning}</span>
                        </span>
                        <span className={cn("ms-1 grid size-5 place-items-center rounded-full border", on ? "border-foreground bg-foreground text-background" : "border-border-strong")}>
                          {on && <Check className="size-3" strokeWidth={3} />}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {errors.bots && <p className="text-[12.5px] text-rose-text">{errors.bots}</p>}
              </div>
            </Section>

            <Section
              step={2}
              title={t.s2.title}
              description={t.s2.description}
              aside={
                <div className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2">
                  <Users className="size-4 text-muted-foreground" />
                  {audience.isFetching && !audience.data ? (
                    <Spinner className="size-4" />
                  ) : (
                    <span className="text-[13px]">
                      <span className="font-display tabular text-[18px] font-medium">{count(audience.data?.count ?? 0, lang)}</span>{" "}
                      <span className="text-muted-foreground">{t.s2.now(audience.data?.count ?? 0)}</span>
                    </span>
                  )}
                </div>
              }
            >
              <Segmented<"everyone" | "some">
                label={t.s2.who}
                value={who}
                onChange={(value) => {
                  setWho(value);
                  setDirty(true);
                }}
                options={[
                  { value: "everyone", label: t.s2.everyone },
                  { value: "some", label: t.s2.some },
                ]}
              />
              {who === "some" && (
                <div className="grid gap-2.5">
                  <DaysFilter label={t.s2.joined[0]} unit={t.s2.joined[1]} value={input.segment.joinedWithinDays} onChange={(v) => setSegment({ joinedWithinDays: v })} fallback={7} />
                  <DaysFilter label={t.s2.active[0]} unit={t.s2.active[1]} value={input.segment.activeWithinDays} onChange={(v) => setSegment({ activeWithinDays: v })} fallback={14} />
                  <DaysFilter label={t.s2.away[0]} unit={t.s2.away[1]} value={input.segment.inactiveForDays} onChange={(v) => setSegment({ inactiveForDays: v })} fallback={30} />
                  <Field label={t.s2.sources} hint={t.s2.sourcesHint}>
                    <ChipsInput
                      values={input.segment.sources ?? []}
                      onChange={(sources) => setSegment({ sources })}
                      placeholder={t.s2.sourcesPlaceholder}
                      suggestions={[""]}
                      clean={(raw) => raw.trim().replace(/[^A-Za-z0-9_]/g, "").slice(0, 32)}
                    />
                  </Field>
                  <Field label={t.s2.content} hint={input.bots.length === 1 ? undefined : t.s2.contentHint}>
                    <div className="grid gap-2">
                      <div className="flex flex-wrap gap-1.5">
                        {(input.segment.contentIds ?? []).map((c) => (
                          <span key={c} className="inline-flex h-7 items-center gap-1 rounded-md bg-muted pe-1 ps-2 text-[12.5px]">
                            <bdi>{contentTitles[c] ?? t.s2.aPiece}</bdi>
                            <button
                              type="button"
                              aria-label={t.remove(contentTitles[c] ?? t.s2.aPiece)}
                              onClick={() => setSegment({ contentIds: (input.segment.contentIds ?? []).filter((x) => x !== c) })}
                              className="focus-ring grid size-5 place-items-center rounded text-muted-foreground hover:text-foreground"
                            >
                              <X className="size-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                      <Combobox
                        value={undefined}
                        disabled={input.bots.length !== 1}
                        onValueChange={(c) => setSegment({ contentIds: [...new Set([...(input.segment.contentIds ?? []), c])] })}
                        options={(contentPage?.items ?? []).map((c) => ({ value: c.id, label: c.title, hint: c.code }))}
                        placeholder={t.s2.addContent}
                        searchPlaceholder={t.s2.searchTitles}
                      />
                    </div>
                  </Field>
                  <Field label={t.s2.speaking} hint={t.s2.speakingHint}>
                    <ChipsInput
                      values={input.segment.languages ?? []}
                      onChange={(languages) => setSegment({ languages })}
                      placeholder={lang === "fa" ? ltr("en, fa, ru…") : "en, fa, ru…"}
                      suggestions={["en", "fa", "ar", "ru", "tr"]}
                      clean={(raw) => raw.trim().toLowerCase().replace(/[^a-z]/g, "").slice(0, 3)}
                    />
                  </Field>
                  <label className="flex items-center justify-between gap-4 rounded-xl border border-border px-4 py-3">
                    <span className="text-[13.5px]">{t.s2.premium}</span>
                    <Switch checked={!!input.segment.premiumOnly} onCheckedChange={(premiumOnly) => setSegment({ premiumOnly })} />
                  </label>
                  {errors.segment && <p className="text-[12.5px] text-rose-text">{errors.segment}</p>}
                </div>
              )}
              {audience.data && input.bots.length > 1 && (
                <p className="text-[12.5px] text-muted-foreground">
                  {audience.data.perBot.map((p) => `${handle(bots.find((b) => b.id === p.botId)?.username ?? "", lang)}: ${count(p.count, lang)}`).join(" · ")}
                  {t.s2.eachOnce}
                </p>
              )}
            </Section>

            <Section step={3} title={t.s3.title} description={media ? t.s3.withMedia : t.s3.withoutMedia}>
              <HtmlEditor
                label={t.s3.message}
                value={input.text ?? ""}
                onChange={(text) => update({ text })}
                limit={limit}
                variables={["first_name"]}
                optional={!!media}
                error={errors.text}
                placeholder={t.s3.placeholder}
                rows={7}
              />
              <div className="grid gap-2">
                <span className="text-[13px] font-medium">{t.s3.media}</span>
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif,video/mp4"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) pickFile(file);
                    e.target.value = "";
                  }}
                />
                {media && mediaSrc ? (
                  <div className="flex items-center gap-4 rounded-xl border border-border p-3">
                    <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-lg bg-muted">
                      {media.kind === "video" ? (
                        <Film className="size-6 text-muted-foreground" />
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element -- served by our API with the session cookie
                        <img src={mediaSrc} alt="" className="size-full object-cover" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13.5px] font-medium">
                        <bdi>{media.fileName}</bdi>
                      </div>
                      <div className="text-[12px] text-muted-foreground">
                        {mediaLabel(media.kind, lang)} · {fileSize(media.bytes, lang)}
                      </div>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => fileInput.current?.click()} loading={busy === "upload"}>
                      {t.s3.replace}
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="danger-ghost"
                      aria-label={t.s3.removeMedia}
                      onClick={() =>
                        id &&
                        removeMedia(id).then(
                          () => setMedia(null),
                          (e) => toast.error(errorMessage(e)),
                        )
                      }
                    >
                      <Trash2 />
                    </Button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInput.current?.click()}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const file = e.dataTransfer.files?.[0];
                      if (file) pickFile(file);
                    }}
                    className="focus-ring flex items-center justify-center gap-3 rounded-xl border border-dashed border-border-strong px-4 py-6 text-[13px] text-muted-foreground transition-colors hover:border-blue hover:text-blue-text"
                  >
                    {busy === "upload" ? <Spinner className="size-4" /> : <ImagePlus className="size-5" />}
                    {t.s3.drop}
                  </button>
                )}
                {errors.file && <p className="text-[12.5px] text-rose-text">{errors.file}</p>}
              </div>
            </Section>

            <Section
              step={4}
              title={t.s4.title}
              description={t.s4.description}
              aside={
                input.buttons.length < 6 ? (
                  <Button size="sm" variant="secondary" onClick={() => update({ buttons: [...input.buttons, { text: "", url: "https://" }] })}>
                    <Plus /> {t.s4.add}
                  </Button>
                ) : undefined
              }
            >
              {input.buttons.length === 0 ? (
                <p className="text-[13px] text-muted-foreground">{t.s4.none}</p>
              ) : (
                <div className="grid gap-2">
                  {input.buttons.map((button, i) => {
                    const set = (patch: Partial<BroadcastButton>) => update({ buttons: input.buttons.map((b, j) => (j === i ? { ...b, ...patch } : b)) });
                    return (
                      <div key={i} className="grid grid-cols-[minmax(0,1fr)] gap-2 rounded-xl border border-border p-2 sm:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)_auto]">
                        <Input value={button.text} onChange={(e) => set({ text: e.target.value })} placeholder={t.s4.text} maxLength={64} aria-label={t.s4.textLabel(digits(lang, i + 1))} />
                        <Input
                          dir="ltr"
                          value={button.url}
                          onChange={(e) => set({ url: e.target.value })}
                          leading={<Link2 />}
                          placeholder="https://t.me/your_channel"
                          aria-label={t.s4.linkLabel(digits(lang, i + 1))}
                        />
                        <Button size="icon" variant="ghost" aria-label={t.s4.remove} onClick={() => update({ buttons: input.buttons.filter((_, j) => j !== i) })}>
                          <Trash2 />
                        </Button>
                      </div>
                    );
                  })}
                </div>
              )}
              {(errors.buttons || buttonProblem) && <p className="text-[12.5px] text-rose-text">{errors.buttons ?? buttonProblem}</p>}
            </Section>

            <Section step={5} title={t.s5.title}>
              <div className="grid gap-2.5">
                <Field label={t.s5.speed} hint={t.s5.speedHint}>
                  <Select value={String(input.rate)} onValueChange={(v) => update({ rate: Number(v) })} options={t.speeds.map(([value, label]) => ({ value, label }))} />
                </Field>
                <label className="flex items-center justify-between gap-4 rounded-xl border border-border px-4 py-3">
                  <span>
                    <span className="block text-[13.5px]">{t.s5.silent}</span>
                    <span className="block text-[12.5px] text-muted-foreground">{t.s5.silentHint}</span>
                  </span>
                  <Switch checked={input.silent} onCheckedChange={(silent) => update({ silent })} />
                </label>
                <label className="flex items-center justify-between gap-4 rounded-xl border border-border px-4 py-3">
                  <span>
                    <span className="block text-[13.5px]">{t.s5.protect}</span>
                    <span className="block text-[12.5px] text-muted-foreground">{t.s5.protectHint}</span>
                  </span>
                  <Switch checked={input.protect} onCheckedChange={(protect) => update({ protect })} />
                </label>
              </div>
            </Section>

            {canManage && (
              <div className="flex flex-wrap items-center gap-3 border-t border-border bg-muted px-6 py-5 sm:px-8">
                <Button
                  variant="secondary"
                  disabled={!ready}
                  onClick={() =>
                    run("save", async () => {
                      const saved = dirty || !id ? await save(true) : id;
                      if (saved) setTesting(true);
                    })
                  }
                >
                  <FlaskConical /> {t.sendTest}
                </Button>
                <div className="ms-auto flex flex-wrap items-center gap-2">
                  <div className="w-[230px]">
                    <DateTimePicker value={at} onChange={setAt} timeZone={timeZone} min={new Date()} placeholder={t.later} clearable />
                  </div>
                  {at ? (
                    <Button disabled={!ready} loading={busy === "send"} onClick={() => send(at)}>
                      <CalendarClock /> {t.schedule}
                    </Button>
                  ) : (
                    <Button variant="blue" disabled={!ready} onClick={() => setConfirm(true)}>
                      <Send /> {t.sendNow}
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>

          <aside className="grid gap-3 xl:sticky xl:top-20">
            <div className="font-mono text-xs tracking-wide text-subtle uppercase">{t.preview}</div>
            {previewBot ? (
              <ChatPreview
                bot={previewBot}
                messages={[
                  {
                    key: "broadcast",
                    from: "bot",
                    media: mediaSrc ? (
                      media?.kind === "video" ? (
                        <video src={mediaSrc} muted playsInline loop autoPlay />
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element -- served by our API with the session cookie
                        <img src={mediaSrc} alt="" />
                      )
                    ) : undefined,
                    html: input.text?.trim() ? input.text : media ? undefined : t.previewEmpty,
                    values: { first_name: sampleName(input.text) },
                    buttons: input.buttons.map((b, i) => ({ key: String(i), text: b.text || t.button, url: true })),
                  },
                ]}
              />
            ) : null}
            <p className="text-[12px] leading-relaxed text-muted-foreground">
              {t.goesTo(
                sampleName(input.text),
                segmentLine(segment, contentTitles, lang),
                audience.data ? (lang === "fa" ? `${count(audience.data.count, lang)} نفر` : plural(audience.data.count, "person", "people", "en")) : null,
              )}
            </p>
          </aside>
        </div>
      </PageSection>

      {id && <TestDialog id={id} bots={bots.filter((b) => input.bots.includes(b.id))} open={testing} onOpenChange={setTesting} />}
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent title={t.confirm.title} description={t.confirm.description(audience.data?.count ?? 0, input.rate)}>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirm(false)}>
              {t.confirm.notYet}
            </Button>
            <Button variant="blue" loading={busy === "send"} onClick={() => send(null)}>
              <Send /> {t.confirm.sendTo(audience.data?.count ?? 0)}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
