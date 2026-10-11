"use client";

import { ImagePlus, Pin, Send, Trash2 } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { ChatPreview } from "@/components/bots/chat-preview";
import { useLang } from "@/components/i18n/lang-provider";
import { Button } from "@/components/ui/button";
import { DateTimePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { HtmlEditor, htmlProblem } from "@/components/ui/html-editor";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Combobox, Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/toggle";
import { ApiError, errorMessage } from "@/lib/api";
import { useBots } from "@/lib/bots";
import {
  createPost,
  defaultPostText,
  watchLabel,
  tagFor,
  updatePost,
  usePostMutation,
  usePostTargets,
  type ChannelPost,
  type PostInput,
} from "@/lib/channel-posts";
import { useContentPage } from "@/lib/content";
import { count } from "@/lib/format";
import { ltr, type Copy } from "@/lib/i18n";
import { useMe } from "@/lib/session";
import { cn } from "@/lib/utils";

const COPY: Copy<{
  changeTitle: string;
  newTitle: string;
  description: string;
  scheduled: string;
  onItsWay: string;
  bot: string;
  content: string;
  contentHint: string;
  pickContent: string;
  searchTitles: string;
  noContent: string;
  channel: string;
  addChannelFirst: string;
  pickChannel: string;
  private: string;
  cantPost: string;
  post: string;
  button: string;
  source: string;
  sourceHint: string;
  cover: string;
  tooBig: string;
  removeCover: string;
  addCover: string;
  pin: string;
  cantPin: string;
  pinHint: string;
  silent: string;
  when: string;
  now: string;
  later: string;
  pickTime: string;
  preview: string;
  yourChannel: string;
  channelLine: (members: number | null) => string;
  previewEmpty: string;
  pinnedOnceUp: string;
  cancel: string;
  save: string;
  postNow: string;
  schedule: string;
}> = {
  en: {
    changeTitle: "Change the post",
    newTitle: "Post to a channel",
    description: "A post in one of your channels with a Watch button that opens the content in your bot. Its link carries a source tag, so Statistics show what the post brought.",
    scheduled: "Scheduled",
    onItsWay: "On its way to the channel",
    bot: "Bot",
    content: "Content",
    contentHint: "What the Watch button opens.",
    pickContent: "Pick a content",
    searchTitles: "Search titles",
    noContent: "No content that’s on.",
    channel: "Channel",
    addChannelFirst: "Add your channel on the Channels page first, with the bot as an admin.",
    pickChannel: "Pick a channel",
    private: "private",
    cantPost: "can't post",
    post: "Post",
    button: "Button",
    source: "Source tag",
    sourceHint: "Letters, digits and _.",
    cover: "Cover picture",
    tooBig: "Keep the picture under 10 MB.",
    removeCover: "Remove the cover",
    addCover: "Add a poster or still (optional)",
    pin: "Pin it",
    cantPin: "The bot can’t pin there.",
    pinHint: "Quietly, at the top of the channel.",
    silent: "Post without a sound",
    when: "When",
    now: "Now",
    later: "Later",
    pickTime: "Pick a time",
    preview: "Preview",
    yourChannel: "Your channel",
    channelLine: (members) => (members ? `channel · ${count(members, "en")} members` : "channel"),
    previewEmpty: "<i>The post shows here.</i>",
    pinnedOnceUp: "Pinned once it’s up.",
    cancel: "Cancel",
    save: "Save",
    postNow: "Post now",
    schedule: "Schedule",
  },
  fa: {
    changeTitle: "تغییر پست",
    newTitle: "پست در کانال",
    description: "پستی در یکی از کانال‌هایتان با دکمهٔ Watch که محتوا را در ربات شما باز می‌کند. لینکش یک برچسب منبع دارد، تا آمار نشان دهد پست چه آورد.",
    scheduled: "زمان‌بندی شد",
    onItsWay: "در راه کانال است",
    bot: "ربات",
    content: "محتوا",
    contentHint: "آنچه دکمهٔ Watch باز می‌کند.",
    pickContent: "یک محتوا انتخاب کنید",
    searchTitles: "جستجوی عنوان‌ها",
    noContent: "محتوای فعالی نیست.",
    channel: "کانال",
    addChannelFirst: "اول کانالتان را در صفحهٔ کانال‌ها اضافه کنید، با ربات به‌عنوان ادمین.",
    pickChannel: "یک کانال انتخاب کنید",
    private: "خصوصی",
    cantPost: "نمی‌تواند پست بگذارد",
    post: "پست",
    button: "دکمه",
    source: "برچسب منبع",
    sourceHint: "حروف لاتین، عدد و _.",
    cover: "تصویر کاور",
    tooBig: "تصویر باید کمتر از 10 مگابایت باشد.",
    removeCover: "حذف کاور",
    addCover: "افزودن پوستر یا تصویر (اختیاری)",
    pin: "سنجاقش کن",
    cantPin: "ربات آنجا نمی‌تواند سنجاق کند.",
    pinHint: "بی‌صدا، بالای کانال.",
    silent: "بی‌صدا منتشر شود",
    when: "زمان",
    now: "همین حالا",
    later: "بعداً",
    pickTime: "یک زمان انتخاب کنید",
    preview: "پیش‌نمایش",
    yourChannel: "کانال شما",
    channelLine: (members) => (members ? `کانال · ${count(members, "fa")} عضو` : "کانال"),
    previewEmpty: "<i>پست اینجا نشان داده می‌شود.</i>",
    pinnedOnceUp: "بعد از انتشار سنجاق می‌شود.",
    cancel: "انصراف",
    save: "ذخیره",
    postNow: "انتشار همین حالا",
    schedule: "زمان‌بندی",
  },
};

/**
 * Writing a channel post: which content its Watch button opens, which channel, the words (and a cover picture), the
 * source tag the link carries, and now or later. Editing a scheduled post changes all but the cover.
 */
export function PostDialog({
  open,
  onOpenChange,
  post,
  start,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  post?: ChannelPost;
  /** A content to start from (the content page's "Post to a channel"). */
  start?: { botId: string; contentId: string };
}) {
  const lang = useLang();
  const t = COPY[lang];
  const { data: me } = useMe();
  const { data: list } = useBots();
  const bots = list?.bots ?? [];
  const timeZone = me?.workspace.timeZone ?? "UTC";
  const handle = (username: string) => (lang === "fa" ? ltr(`@${username}`) : `@${username}`);

  const [botId, setBotId] = React.useState(post?.botId ?? start?.botId ?? bots[0]?.id ?? "");
  const [contentId, setContentId] = React.useState<string | undefined>(post?.contentId ?? start?.contentId);
  const [channelId, setChannelId] = React.useState<string | undefined>(post?.channelId);
  const [text, setText] = React.useState(post?.text ?? "");
  const [textTouched, setTextTouched] = React.useState(!!post);
  const [buttonText, setButtonText] = React.useState(post?.buttonText ?? watchLabel());
  const [buttonTouched, setButtonTouched] = React.useState(!!post);
  const [source, setSource] = React.useState(post?.source ?? "");
  const [sourceTouched, setSourceTouched] = React.useState(!!post);
  const [pin, setPin] = React.useState(post?.pin ?? false);
  const [silent, setSilent] = React.useState(post?.silent ?? false);
  const [when, setWhen] = React.useState<"now" | "later">(post ? "later" : "now");
  const [at, setAt] = React.useState<Date | null>(post ? new Date(post.postAt) : null);
  const [cover, setCover] = React.useState<File | null>(null);
  const [coverUrl, setCoverUrl] = React.useState<string | null>(post?.hasCover ? `/api/channel-posts/${post.id}/cover` : null);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const fileInput = React.useRef<HTMLInputElement>(null);

  if (!botId && bots[0]) setBotId(bots[0].id);
  const { data: contentPage } = useContentPage({ bot: botId || null, q: "", category: null, state: "on", page: 1 });
  const { data: targets } = usePostTargets(botId || null);
  const bot = bots.find((b) => b.id === botId);
  const content = contentPage?.items.find((c) => c.id === contentId);
  const channel = targets?.find((t) => t.id === channelId);

  // Defaults follow the picks until they're edited by hand, in the bot's language.
  if (!textTouched && content && bot && text !== defaultPostText(content.title, bot.username, bot.language))
    setText(defaultPostText(content.title, bot.username, bot.language));
  if (!buttonTouched && bot && buttonText !== watchLabel(bot.language)) setButtonText(watchLabel(bot.language));
  if (!sourceTouched && channel && source !== tagFor(channel.username, channel.title)) setSource(tagFor(channel.username, channel.title));

  // The picked file's preview address, let go when it's replaced and when the dialog closes.
  const localUrl = React.useRef<string | null>(null);
  const pickCover = (file: File | null) => {
    if (localUrl.current) URL.revokeObjectURL(localUrl.current);
    localUrl.current = file ? URL.createObjectURL(file) : null;
    setCover(file);
    setCoverUrl(localUrl.current);
  };
  React.useEffect(() => () => {
    if (localUrl.current) URL.revokeObjectURL(localUrl.current);
  }, []);

  const hasCover = !!cover || !!post?.hasCover;
  const limit = hasCover ? 1024 : 4096;
  const problem = htmlProblem(text, limit, []);
  const save = usePostMutation(async () => {
    const input: PostInput = {
      contentId: contentId!,
      channelId: channelId!,
      text,
      buttonText,
      source: source.trim() || null,
      pin,
      silent,
      postAt: when === "later" && at ? at.toISOString() : null,
    };
    return post ? updatePost(post.id, input) : createPost(input, cover);
  });
  const ready = !!contentId && !!channel?.canPost && !!text.trim() && !problem && !!buttonText.trim() && (when === "now" || !!at);
  const watch = content && bot ? `t.me/${bot.username}?start=${content.code}${source.trim() ? `-${source.trim()}` : ""}` : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        wide
        className="max-w-5xl"
        title={post ? t.changeTitle : t.newTitle}
        description={t.description}
      >
        <form
          className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_340px]"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(undefined, {
              onSuccess: (saved) => {
                toast.success(saved.status === "scheduled" && when === "later" ? t.scheduled : t.onItsWay);
                onOpenChange(false);
              },
              onError: (error) => {
                if (error instanceof ApiError && Object.keys(error.fields).length) setErrors(error.fields);
                else toast.error(errorMessage(error));
              },
            });
          }}
        >
          {/* Scrolls as a block: a height-capped grid would squash its rows (the editor) to nothing. */}
          <div className="max-h-[62vh] overflow-y-auto pe-1">
          <div className="grid gap-4">
            {bots.length > 1 && !post && (
              <Field label={t.bot}>
                <Select
                  value={botId}
                  onValueChange={(v) => {
                    setBotId(v);
                    setContentId(undefined);
                    setChannelId(undefined);
                  }}
                  options={bots.map((b) => ({ value: b.id, label: handle(b.username) }))}
                />
              </Field>
            )}
            <Field label={t.content} hint={t.contentHint} error={errors.contentId}>
              <Combobox
                value={contentId}
                onValueChange={setContentId}
                options={(contentPage?.items ?? []).map((c) => ({ value: c.id, label: c.title, hint: c.code }))}
                placeholder={t.pickContent}
                searchPlaceholder={t.searchTitles}
                emptyText={t.noContent}
              />
            </Field>
            <Field
              label={t.channel}
              error={errors.channelId}
              hint={channel?.problem ? <bdi>{channel.problem}</bdi> : targets && targets.length === 0 ? t.addChannelFirst : undefined}
            >
              <Select
                value={channelId}
                onValueChange={setChannelId}
                placeholder={t.pickChannel}
                options={(targets ?? []).map((target) => ({
                  value: target.id,
                  label: target.title,
                  hint: target.canPost ? (target.username ? handle(target.username) : t.private) : t.cantPost,
                }))}
              />
            </Field>
            <HtmlEditor label={t.post} value={text} onChange={(v) => { setText(v); setTextTouched(true); }} limit={limit} error={errors.text} rows={5} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t.button} error={errors.buttonText}>
                <Input
                  dir="auto"
                  value={buttonText}
                  onChange={(e) => {
                    setButtonText(e.target.value);
                    setButtonTouched(true);
                  }}
                  maxLength={64}
                />
              </Field>
              <Field label={t.source} hint={watch ? (lang === "fa" ? ltr(watch) : watch) : t.sourceHint} error={errors.source}>
                <Input
                  dir="ltr"
                  value={source}
                  onChange={(e) => {
                    setSource(e.target.value.replace(/[^A-Za-z0-9_]/g, "").slice(0, 32));
                    setSourceTouched(true);
                  }}
                  className="font-mono"
                />
              </Field>
            </div>
            {!post && (
              <div className="grid gap-2">
                <span className="text-[13px] font-medium">{t.cover}</span>
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    if (file && file.size > 10 * 1024 * 1024) toast.error(t.tooBig);
                    else pickCover(file);
                    e.target.value = "";
                  }}
                />
                {cover ? (
                  <div className="flex items-center gap-3 rounded-xl border border-border p-2.5">
                    <span className="min-w-0 flex-1 truncate text-[13px]">
                      <bdi>{cover.name}</bdi>
                    </span>
                    <Button size="icon-sm" variant="ghost" aria-label={t.removeCover} onClick={() => pickCover(null)}>
                      <Trash2 />
                    </Button>
                  </div>
                ) : (
                  <button type="button" onClick={() => fileInput.current?.click()} className="focus-ring flex items-center justify-center gap-2 rounded-xl border border-dashed border-border-strong px-4 py-4 text-[13px] text-muted-foreground hover:border-blue hover:text-blue-text">
                    <ImagePlus className="size-4" /> {t.addCover}
                  </button>
                )}
                {errors.cover && <p className="text-[12.5px] text-rose-text">{errors.cover}</p>}
              </div>
            )}
            <div className="grid gap-2.5">
              <label className={cn("flex items-center justify-between gap-4 rounded-xl border border-border px-4 py-3", channel && !channel.canPin && "opacity-60")}>
                <span>
                  <span className="block text-[13.5px]">{t.pin}</span>
                  <span className="block text-[12.5px] text-muted-foreground">{channel && !channel.canPin ? t.cantPin : t.pinHint}</span>
                </span>
                <Switch checked={pin} onCheckedChange={setPin} disabled={!!channel && !channel.canPin} />
              </label>
              <label className="flex items-center justify-between gap-4 rounded-xl border border-border px-4 py-3">
                <span className="text-[13.5px]">{t.silent}</span>
                <Switch checked={silent} onCheckedChange={setSilent} />
              </label>
            </div>
            <div className="grid gap-2">
              <Segmented<"now" | "later">
                label={t.when}
                value={when}
                onChange={setWhen}
                options={[
                  { value: "now", label: t.now },
                  { value: "later", label: t.later },
                ]}
              />
              {when === "later" && <DateTimePicker value={at} onChange={setAt} timeZone={timeZone} min={new Date()} placeholder={t.pickTime} />}
              {errors.postAt && <p className="text-[12.5px] text-rose-text">{errors.postAt}</p>}
            </div>
          </div>
          </div>

          <aside className="grid content-start gap-3">
            <div className="font-mono text-xs tracking-wide text-subtle uppercase">{t.preview}</div>
            <ChatPreview
              bot={{ id: channel?.id ?? "channel", name: channel?.title ?? t.yourChannel, username: channel?.username ?? "your_channel", hasPhoto: false }}
              subtitle={t.channelLine(channel?.memberCount ?? null)}
              messages={[
                {
                  key: "post",
                  from: "bot",
                  // eslint-disable-next-line @next/next/no-img-element -- a local preview or our API's cover
                  media: coverUrl ? <img src={coverUrl} alt="" /> : undefined,
                  html: text.trim() ? text : t.previewEmpty,
                  values: {},
                  buttons: [{ key: "watch", text: buttonText || watchLabel(bot?.language), url: true }],
                },
              ]}
            />
            {pin && (
              <p className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground">
                <Pin className="size-3.5" /> {t.pinnedOnceUp}
              </p>
            )}
          </aside>

          <DialogFooter className="lg:col-span-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t.cancel}
            </Button>
            <Button type="submit" variant="blue" disabled={!ready} loading={save.isPending}>
              <Send /> {post ? t.save : when === "now" ? t.postNow : t.schedule}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
