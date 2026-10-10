"use client";

import { ImagePlus, Pin, Send, Trash2 } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { ChatPreview } from "@/components/bots/chat-preview";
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
  tagFor,
  updatePost,
  usePostMutation,
  usePostTargets,
  type ChannelPost,
  type PostInput,
} from "@/lib/channel-posts";
import { useContentPage } from "@/lib/content";
import { count } from "@/lib/format";
import { useMe } from "@/lib/session";
import { cn } from "@/lib/utils";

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
  const { data: me } = useMe();
  const { data: list } = useBots();
  const bots = list?.bots ?? [];
  const timeZone = me?.workspace.timeZone ?? "UTC";

  const [botId, setBotId] = React.useState(post?.botId ?? start?.botId ?? bots[0]?.id ?? "");
  const [contentId, setContentId] = React.useState<string | undefined>(post?.contentId ?? start?.contentId);
  const [channelId, setChannelId] = React.useState<string | undefined>(post?.channelId);
  const [text, setText] = React.useState(post?.text ?? "");
  const [textTouched, setTextTouched] = React.useState(!!post);
  const [buttonText, setButtonText] = React.useState(post?.buttonText ?? "▶️ Watch");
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

  // Defaults follow the picks until they're edited by hand.
  if (!textTouched && content && bot && text !== defaultPostText(content.title, bot.username)) setText(defaultPostText(content.title, bot.username));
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
        title={post ? "Change the post" : "Post to a channel"}
        description="A post in one of your channels with a Watch button that opens the content in your bot. Its link carries a source tag, so Statistics show what the post brought."
      >
        <form
          className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_340px]"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(undefined, {
              onSuccess: (saved) => {
                toast.success(saved.status === "scheduled" && when === "later" ? "Scheduled" : "On its way to the channel");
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
          <div className="max-h-[62vh] overflow-y-auto pr-1">
          <div className="grid gap-4">
            {bots.length > 1 && !post && (
              <Field label="Bot">
                <Select
                  value={botId}
                  onValueChange={(v) => {
                    setBotId(v);
                    setContentId(undefined);
                    setChannelId(undefined);
                  }}
                  options={bots.map((b) => ({ value: b.id, label: `@${b.username}` }))}
                />
              </Field>
            )}
            <Field label="Content" hint="What the Watch button opens." error={errors.contentId}>
              <Combobox
                value={contentId}
                onValueChange={setContentId}
                options={(contentPage?.items ?? []).map((c) => ({ value: c.id, label: c.title, hint: c.code }))}
                placeholder="Pick a content"
                searchPlaceholder="Search titles"
                emptyText="No content that’s on."
              />
            </Field>
            <Field label="Channel" error={errors.channelId} hint={channel?.problem ?? (targets && targets.length === 0 ? "Add your channel on the Channels page first, with the bot as an admin." : undefined)}>
              <Select
                value={channelId}
                onValueChange={setChannelId}
                placeholder="Pick a channel"
                options={(targets ?? []).map((t) => ({
                  value: t.id,
                  label: t.title,
                  hint: t.canPost ? (t.username ? `@${t.username}` : "private") : "can't post",
                }))}
              />
            </Field>
            <HtmlEditor label="Post" value={text} onChange={(v) => { setText(v); setTextTouched(true); }} limit={limit} error={errors.text} rows={5} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Button" error={errors.buttonText}>
                <Input value={buttonText} onChange={(e) => setButtonText(e.target.value)} maxLength={64} />
              </Field>
              <Field label="Source tag" hint={watch ?? "Letters, digits and _."} error={errors.source}>
                <Input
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
                <span className="text-[13px] font-medium">Cover picture</span>
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    if (file && file.size > 10 * 1024 * 1024) toast.error("Keep the picture under 10 MB.");
                    else pickCover(file);
                    e.target.value = "";
                  }}
                />
                {cover ? (
                  <div className="flex items-center gap-3 rounded-xl border border-border p-2.5">
                    <span className="min-w-0 flex-1 truncate text-[13px]">{cover.name}</span>
                    <Button size="icon-sm" variant="ghost" aria-label="Remove the cover" onClick={() => pickCover(null)}>
                      <Trash2 />
                    </Button>
                  </div>
                ) : (
                  <button type="button" onClick={() => fileInput.current?.click()} className="focus-ring flex items-center justify-center gap-2 rounded-xl border border-dashed border-border-strong px-4 py-4 text-[13px] text-muted-foreground hover:border-blue hover:text-blue-text">
                    <ImagePlus className="size-4" /> Add a poster or still (optional)
                  </button>
                )}
                {errors.cover && <p className="text-[12.5px] text-rose-text">{errors.cover}</p>}
              </div>
            )}
            <div className="grid gap-2.5">
              <label className={cn("flex items-center justify-between gap-4 rounded-xl border border-border px-4 py-3", channel && !channel.canPin && "opacity-60")}>
                <span>
                  <span className="block text-[13.5px]">Pin it</span>
                  <span className="block text-[12.5px] text-muted-foreground">{channel && !channel.canPin ? "The bot can’t pin there." : "Quietly, at the top of the channel."}</span>
                </span>
                <Switch checked={pin} onCheckedChange={setPin} disabled={!!channel && !channel.canPin} />
              </label>
              <label className="flex items-center justify-between gap-4 rounded-xl border border-border px-4 py-3">
                <span className="text-[13.5px]">Post without a sound</span>
                <Switch checked={silent} onCheckedChange={setSilent} />
              </label>
            </div>
            <div className="grid gap-2">
              <Segmented<"now" | "later">
                label="When"
                value={when}
                onChange={setWhen}
                options={[
                  { value: "now", label: "Now" },
                  { value: "later", label: "Later" },
                ]}
              />
              {when === "later" && <DateTimePicker value={at} onChange={setAt} timeZone={timeZone} min={new Date()} placeholder="Pick a time" />}
              {errors.postAt && <p className="text-[12.5px] text-rose-text">{errors.postAt}</p>}
            </div>
          </div>
          </div>

          <aside className="grid content-start gap-3">
            <div className="font-mono text-xs tracking-wide text-subtle uppercase">Preview</div>
            <ChatPreview
              bot={{ id: channel?.id ?? "channel", name: channel?.title ?? "Your channel", username: channel?.username ?? "your_channel", hasPhoto: false }}
              subtitle={channel?.memberCount ? `channel · ${count(channel.memberCount)} members` : "channel"}
              messages={[
                {
                  key: "post",
                  from: "bot",
                  // eslint-disable-next-line @next/next/no-img-element -- a local preview or our API's cover
                  media: coverUrl ? <img src={coverUrl} alt="" /> : undefined,
                  html: text.trim() ? text : "<i>The post shows here.</i>",
                  values: {},
                  buttons: [{ key: "watch", text: buttonText || "Watch", url: true }],
                },
              ]}
            />
            {pin && (
              <p className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground">
                <Pin className="size-3.5" /> Pinned once it’s up.
              </p>
            )}
          </aside>

          <DialogFooter className="lg:col-span-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="blue" disabled={!ready} loading={save.isPending}>
              <Send /> {post ? "Save" : when === "now" ? "Post now" : "Schedule"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
