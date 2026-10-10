"use client";

import { ArrowLeft, Check, CalendarClock, FlaskConical, Film, ImagePlus, Link2, Plus, Save, Send, Trash2, Users, X } from "lucide-react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import * as React from "react";
import { toast } from "sonner";
import { BotAvatar } from "@/components/bots/bot-avatar";
import { ChatPreview } from "@/components/bots/chat-preview";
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
  mediaLabels,
  removeMedia,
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
import { useMe } from "@/lib/session";
import { dateTime } from "@/lib/time";
import { displayName, useUsers } from "@/lib/users";
import { cn } from "@/lib/utils";

const speeds = [
  { value: "5", label: "Gentle · 5 a second" },
  { value: "10", label: "Steady · 10 a second" },
  { value: "20", label: "Normal · 20 a second" },
  { value: "25", label: "Fastest · 25 a second" },
];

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
  return (
    <section className="grid gap-4 border-b border-border px-6 py-7 last:border-b-0 sm:px-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <span className="font-mono text-[11px] text-subtle">0{step}</span>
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
function DaysFilter({ label, value, onChange, fallback }: { label: string; value: number | null | undefined; onChange: (days: number | null) => void; fallback: number }) {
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
          className="h-8 w-20 text-right tabular"
          aria-label={`${label}: days`}
        />
        <span className="text-[12.5px] text-muted-foreground">days</span>
      </div>
    </div>
  );
}

/** Words typed and turned into chips: source tags, languages. */
function ChipsInput({ values, onChange, placeholder, suggestions = [], clean }: { values: string[]; onChange: (values: string[]) => void; placeholder: string; suggestions?: string[]; clean: (raw: string) => string }) {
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
          <span key={v || "none"} className="inline-flex h-7 items-center gap-1 rounded-md bg-muted pr-1 pl-2 font-mono text-[12px]">
            {v || <span className="font-sans text-muted-foreground">no tag</span>}
            <button type="button" aria-label={`Remove ${v || "no tag"}`} onClick={() => onChange(values.filter((x) => x !== v))} className="focus-ring grid size-5 place-items-center rounded text-muted-foreground hover:text-foreground">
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
          {suggestions.filter((s) => !values.includes(s)).map((s) => (
            <button key={s || "none"} type="button" onClick={() => onChange([...values, s])} className="focus-ring h-6 rounded-md border border-dashed border-border-strong px-2 font-mono text-[11.5px] text-muted-foreground hover:border-blue hover:text-blue-text">
              + {s || "no tag"}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function TestDialog({ id, bots, open, onOpenChange }: { id: string; bots: { id: string; username: string }[]; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [botId, setBotId] = React.useState(bots[0]?.id ?? "");
  const [search, setSearch] = React.useState("");
  const [userId, setUserId] = React.useState<string | undefined>();
  const settled = useSettled(search, 250);
  const { data } = useUsers({ bot: botId || null, q: settled, filter: "all", sort: "seen", page: 1 });
  const test = useBroadcastMutation(() => testBroadcast(id, botId, Number(userId)));
  const options = (data?.users ?? []).filter((u) => !u.blockedAt).map((u) => ({
    value: String(u.userId),
    label: displayName(u),
    hint: u.username ? `@${u.username}` : String(u.userId),
  }));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Send a test" description="To one person, straight away, with their name. It doesn’t count towards the broadcast. Start the bot from your own Telegram to test on yourself.">
        <div className="grid gap-4">
          {bots.length > 1 && (
            <Field label="Through">
              <Select value={botId} onValueChange={(v) => { setBotId(v); setUserId(undefined); }} options={bots.map((b) => ({ value: b.id, label: `@${b.username}` }))} />
            </Field>
          )}
          <Field label="To" hint="Search by name, @username or Telegram id." error={test.error instanceof ApiError ? test.error.fields.userId : undefined}>
            <div className="grid gap-2">
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search people" />
              <Combobox value={userId} onValueChange={setUserId} options={options} placeholder="Pick a person" emptyText="Nobody matches." />
            </div>
          </Field>
          <DialogFooter>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              variant="blue"
              disabled={!userId}
              loading={test.isPending}
              onClick={() =>
                test.mutate(undefined, {
                  onSuccess: () => {
                    toast.success("Test sent");
                    onOpenChange(false);
                  },
                  onError: (e) => {
                    if (!(e instanceof ApiError && e.fields.userId)) toast.error(errorMessage(e));
                  },
                })
              }
            >
              <FlaskConical /> Send the test
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Writing a broadcast: its bots, who gets it, the message (with a picture or video and buttons), how fast, and then
 * a test, a time, or now. The preview on the right is the message as people will see it.
 */
export function BroadcastEditor({ detail, onCreated }: { detail?: BroadcastDetail; onCreated?: (id: string) => void }) {
  const client = useQueryClient();
  const { data: me } = useMe();
  const { data: list } = useBots();
  const bots = list?.bots ?? [];
  const timeZone = me?.workspace.timeZone ?? "UTC";
  const canManage = me?.user.role === "owner" || me?.user.role === "admin";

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
  const [who, setWho] = React.useState<"everyone" | "some">(() => (detail && segmentLine(detail.broadcast.segment) !== "Everyone" ? "some" : "everyone"));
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
  const buttonProblem = input.buttons.find((b) => !b.text.trim() || !/^(https?|tg):\/\//i.test(b.url.trim())) ? "Every button needs its text and a link starting with https://, http:// or tg://." : null;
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
      if (!quiet) toast.success("Saved");
      return saved.broadcast.id;
    } catch (error) {
      if (error instanceof ApiError && Object.keys(error.fields).length) {
        setErrors(error.fields);
        toast.error("Check the highlighted parts.");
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
        toast.success(sent.broadcast.status === "scheduled" ? `Scheduled for ${dateTime(sent.broadcast.scheduledAt!, timeZone)}` : "It’s going out");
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
              <ArrowLeft className="size-3.5" /> Broadcasts
            </Link>
            <span className="text-border-strong">/</span>
            {scheduled ? (
              <Badge tone="blue" dot>
                Scheduled for {dateTime(detail!.broadcast.scheduledAt!, timeZone)}
              </Badge>
            ) : (
              <Badge tone="outline">{id ? "Draft" : "New"}</Badge>
            )}
            {dirty && id && <span className="text-[12px] text-subtle">Unsaved changes</span>}
          </>
        }
        title={input.name.trim() || "New broadcast"}
        description="Pick the bots and who should get it, write it, test it on yourself, then send it now or later."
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
                  <X /> Unschedule
                </Button>
              )}
              <Button variant="secondary" loading={busy === "save"} disabled={!dirty} onClick={() => run("save", async () => void (await save()))}>
                <Save /> Save draft
              </Button>
            </>
          ) : undefined
        }
      />

      <PageSection>
        <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_400px]">
          <div className="relative border border-border">
            <Corners />
            <Section step={1} title="Name and bots" description="The name is only for you. Each person hears it once, through the first of these bots they use.">
              <Field label="Name" error={errors.name}>
                <Input value={input.name} onChange={(e) => update({ name: e.target.value })} placeholder="What it’s about, for your list" maxLength={80} />
              </Field>
              <div className="grid gap-2">
                <span className="text-[13px] font-medium">Bots</span>
                <div className="flex flex-wrap gap-2">
                  {bots.map((bot) => {
                    const on = input.bots.includes(bot.id);
                    return (
                      <button
                        key={bot.id}
                        type="button"
                        onClick={() => update({ bots: on ? input.bots.filter((b) => b !== bot.id) : [...input.bots, bot.id] })}
                        className={cn(
                          "focus-ring flex items-center gap-2.5 rounded-xl border py-1.5 pr-3 pl-1.5 text-left transition-colors",
                          on ? "border-foreground bg-card shadow-soft" : "border-border text-muted-foreground hover:border-border-strong",
                        )}
                        aria-pressed={on}
                      >
                        <BotAvatar bot={bot} size={28} />
                        <span>
                          <span className="block text-[13px] font-medium text-foreground">@{bot.username}</span>
                          <span className="block text-[11.5px]">{bot.status === "active" ? `${count(bot.users)} people` : "Not running"}</span>
                        </span>
                        <span className={cn("ml-1 grid size-5 place-items-center rounded-full border", on ? "border-foreground bg-foreground text-background" : "border-border-strong")}>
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
              title="Who gets it"
              description="Never anyone who blocked the bot or whom you banned."
              aside={
                <div className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2">
                  <Users className="size-4 text-muted-foreground" />
                  {audience.isFetching && !audience.data ? (
                    <Spinner className="size-4" />
                  ) : (
                    <span className="text-[13px]">
                      <span className="font-display tabular text-[18px] font-medium">{count(audience.data?.count ?? 0)}</span>{" "}
                      <span className="text-muted-foreground">{(audience.data?.count ?? 0) === 1 ? "person" : "people"} now</span>
                    </span>
                  )}
                </div>
              }
            >
              <Segmented<"everyone" | "some">
                label="Who"
                value={who}
                onChange={(value) => {
                  setWho(value);
                  setDirty(true);
                }}
                options={[
                  { value: "everyone", label: "Everyone" },
                  { value: "some", label: "Some of them" },
                ]}
              />
              {who === "some" && (
                <div className="grid gap-2.5">
                  <DaysFilter label="New in the last" value={input.segment.joinedWithinDays} onChange={(v) => setSegment({ joinedWithinDays: v })} fallback={7} />
                  <DaysFilter label="Active in the last" value={input.segment.activeWithinDays} onChange={(v) => setSegment({ activeWithinDays: v })} fallback={14} />
                  <DaysFilter label="Away for at least" value={input.segment.inactiveForDays} onChange={(v) => setSegment({ inactiveForDays: v })} fallback={30} />
                  <Field label="Came from these source tags" hint="The tag after a content link’s code (t.me/bot?start=code-tag). “no tag” takes everyone else.">
                    <ChipsInput
                      values={input.segment.sources ?? []}
                      onChange={(sources) => setSegment({ sources })}
                      placeholder="Type a tag and press Enter"
                      suggestions={[""]}
                      clean={(raw) => raw.trim().replace(/[^A-Za-z0-9_]/g, "").slice(0, 32)}
                    />
                  </Field>
                  <Field label="Took this content" hint={input.bots.length === 1 ? undefined : "Pick one bot to choose from its content."}>
                    <div className="grid gap-2">
                      <div className="flex flex-wrap gap-1.5">
                        {(input.segment.contentIds ?? []).map((c) => (
                          <span key={c} className="inline-flex h-7 items-center gap-1 rounded-md bg-muted pr-1 pl-2 text-[12.5px]">
                            {contentTitles[c] ?? "A piece of content"}
                            <button type="button" aria-label="Remove" onClick={() => setSegment({ contentIds: (input.segment.contentIds ?? []).filter((x) => x !== c) })} className="focus-ring grid size-5 place-items-center rounded text-muted-foreground hover:text-foreground">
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
                        placeholder="Add a piece of content"
                        searchPlaceholder="Search titles"
                      />
                    </div>
                  </Field>
                  <Field label="Speaking" hint="Telegram’s language code for their app.">
                    <ChipsInput
                      values={input.segment.languages ?? []}
                      onChange={(languages) => setSegment({ languages })}
                      placeholder="en, fa, ru…"
                      suggestions={["en", "fa", "ar", "ru", "tr"]}
                      clean={(raw) => raw.trim().toLowerCase().replace(/[^a-z]/g, "").slice(0, 3)}
                    />
                  </Field>
                  <label className="flex items-center justify-between gap-4 rounded-xl border border-border px-4 py-3">
                    <span className="text-[13.5px]">Only Telegram Premium users</span>
                    <Switch checked={!!input.segment.premiumOnly} onCheckedChange={(premiumOnly) => setSegment({ premiumOnly })} />
                  </label>
                  {errors.segment && <p className="text-[12.5px] text-rose-text">{errors.segment}</p>}
                </div>
              )}
              {audience.data && input.bots.length > 1 && (
                <p className="text-[12.5px] text-muted-foreground">
                  {audience.data.perBot.map((p) => `@${bots.find((b) => b.id === p.botId)?.username}: ${count(p.count)}`).join(" · ")}
                  {" "}· each person once
                </p>
              )}
            </Section>

            <Section step={3} title="The message" description={media ? "With a picture or video the text is its caption: 1,024 characters." : "Up to 4,096 characters. {first_name} becomes each person’s first name."}>
              <HtmlEditor
                label="Message"
                value={input.text ?? ""}
                onChange={(text) => update({ text })}
                limit={limit}
                variables={["first_name"]}
                optional={!!media}
                error={errors.text}
                placeholder="Hi {first_name}! …"
                rows={7}
              />
              <div className="grid gap-2">
                <span className="text-[13px] font-medium">Picture, video or GIF</span>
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
                      <div className="truncate text-[13.5px] font-medium">{media.fileName}</div>
                      <div className="text-[12px] text-muted-foreground">
                        {mediaLabels[media.kind]} · {media.bytes < 1024 * 1024 ? `${Math.max(1, Math.round(media.bytes / 1024))} KB` : `${(media.bytes / 1024 / 1024).toFixed(1)} MB`}
                      </div>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => fileInput.current?.click()} loading={busy === "upload"}>
                      Replace
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="danger-ghost"
                      aria-label="Remove the picture or video"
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
                    Drop a picture (10 MB), an MP4 or a GIF (20 MB), or click to choose
                  </button>
                )}
                {errors.file && <p className="text-[12.5px] text-rose-text">{errors.file}</p>}
              </div>
            </Section>

            <Section
              step={4}
              title="Buttons"
              description="Link buttons under the message, one per row."
              aside={
                input.buttons.length < 6 ? (
                  <Button size="sm" variant="secondary" onClick={() => update({ buttons: [...input.buttons, { text: "", url: "https://" }] })}>
                    <Plus /> Add a button
                  </Button>
                ) : undefined
              }
            >
              {input.buttons.length === 0 ? (
                <p className="text-[13px] text-muted-foreground">No buttons: just the message.</p>
              ) : (
                <div className="grid gap-2">
                  {input.buttons.map((button, i) => {
                    const set = (patch: Partial<BroadcastButton>) =>
                      update({ buttons: input.buttons.map((b, j) => (j === i ? { ...b, ...patch } : b)) });
                    return (
                      <div key={i} className="grid grid-cols-[minmax(0,1fr)] gap-2 rounded-xl border border-border p-2 sm:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)_auto]">
                        <Input value={button.text} onChange={(e) => set({ text: e.target.value })} placeholder="Button text" maxLength={64} aria-label={`Button ${i + 1} text`} />
                        <Input value={button.url} onChange={(e) => set({ url: e.target.value })} leading={<Link2 />} placeholder="https://t.me/your_channel" aria-label={`Button ${i + 1} link`} />
                        <Button size="icon" variant="ghost" aria-label="Remove the button" onClick={() => update({ buttons: input.buttons.filter((_, j) => j !== i) })}>
                          <Trash2 />
                        </Button>
                      </div>
                    );
                  })}
                </div>
              )}
              {(errors.buttons || buttonProblem) && <p className="text-[12.5px] text-rose-text">{errors.buttons ?? buttonProblem}</p>}
            </Section>

            <Section step={5} title="How it goes out">
              <div className="grid gap-2.5">
                <Field label="Speed" hint="Per bot. Replies to people using the bot always go first; Telegram allows about 30 messages a second.">
                  <Select value={String(input.rate)} onValueChange={(v) => update({ rate: Number(v) })} options={speeds} />
                </Field>
                <label className="flex items-center justify-between gap-4 rounded-xl border border-border px-4 py-3">
                  <span>
                    <span className="block text-[13.5px]">Arrive without a sound</span>
                    <span className="block text-[12.5px] text-muted-foreground">Good for late hours.</span>
                  </span>
                  <Switch checked={input.silent} onCheckedChange={(silent) => update({ silent })} />
                </label>
                <label className="flex items-center justify-between gap-4 rounded-xl border border-border px-4 py-3">
                  <span>
                    <span className="block text-[13.5px]">Protect it</span>
                    <span className="block text-[12.5px] text-muted-foreground">No forwarding or saving the picture or video.</span>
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
                  <FlaskConical /> Send a test
                </Button>
                <div className="ml-auto flex flex-wrap items-center gap-2">
                  <div className="w-[230px]">
                    <DateTimePicker value={at} onChange={setAt} timeZone={timeZone} min={new Date()} placeholder="Later: pick a time" clearable />
                  </div>
                  {at ? (
                    <Button disabled={!ready} loading={busy === "send"} onClick={() => send(at)}>
                      <CalendarClock /> Schedule
                    </Button>
                  ) : (
                    <Button variant="blue" disabled={!ready} onClick={() => setConfirm(true)}>
                      <Send /> Send now
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>

          <aside className="grid gap-3 xl:sticky xl:top-20">
            <div className="font-mono text-xs tracking-wide text-subtle uppercase">Preview</div>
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
                    html: input.text?.trim() ? input.text : media ? undefined : "<i>Your message shows here.</i>",
                    values: { first_name: "Sara" },
                    buttons: input.buttons.map((b, i) => ({ key: String(i), text: b.text || "Button", url: true })),
                  },
                ]}
              />
            ) : null}
            <p className="text-[12px] leading-relaxed text-muted-foreground">
              {"{first_name}"} shows as “Sara” here. Goes to: {segmentLine(segment, contentTitles).toLowerCase()}
              {audience.data ? `, ${plural(audience.data.count, "person", "people")} right now` : ""}.
            </p>
          </aside>
        </div>
      </PageSection>

      {id && <TestDialog id={id} bots={bots.filter((b) => input.bots.includes(b.id))} open={testing} onOpenChange={setTesting} />}
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent title="Send it now?" description={`It starts going out at once to ${plural(audience.data?.count ?? 0, "person", "people")}, ${input.rate} a second per bot. You can pause or cancel it while it goes.`}>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirm(false)}>
              Not yet
            </Button>
            <Button variant="blue" loading={busy === "send"} onClick={() => send(null)}>
              <Send /> Send to {count(audience.data?.count ?? 0)}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
