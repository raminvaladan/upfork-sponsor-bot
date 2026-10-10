"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Bold, Code, EyeOff, Italic, Link2, Quote, RotateCcw, Strikethrough, Underline, Undo2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";
import { PageHeader, PageSection } from "@/components/shell/page";
import { Badge, StatusDot } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Corners } from "@/components/ui/marks";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip } from "@/components/ui/tooltip";
import { api, ApiError, errorMessage } from "@/lib/api";
import { useBot } from "@/lib/bots";
import { useTexts, type TextRow } from "@/lib/channels";
import { useMe } from "@/lib/session";
import { checkTemplate, renderPlain, samples, visibleLength } from "@/lib/telegram-html";
import { Qr } from "@/components/ui/qr";
import { cn } from "@/lib/utils";
import { ChatPreview, type PreviewMessage } from "./chat-preview";

const groups: { title: string; keys: string[] }[] = [
  { title: "The gate", keys: ["gate", "join_button", "joined_button", "not_joined"] },
  { title: "Getting content", keys: ["welcome", "not_available", "timed_note"] },
  { title: "Leaving a channel", keys: ["regate", "regate_removed"] },
  { title: "Banned people", keys: ["banned"] },
  {
    title: "Ad shop: ordering",
    keys: [
      "ads_intro", "ads_empty", "ads_card", "ads_ask_channel", "ads_ask_text", "ads_ask_media", "ads_ask_link",
      "ads_ask_question", "ads_ask_slots", "ads_no_slots", "ads_preview", "ads_sent", "ads_cancelled",
    ],
  },
  {
    title: "Ad shop: mistakes",
    keys: ["ads_too_long", "ads_need_text", "ads_need_media", "ads_bad_link", "ads_bad_channel", "ads_slots_taken", "ads_too_many"],
  },
  {
    title: "Ad shop: decisions",
    keys: [
      "ads_approved", "ads_rejected", "ads_expired", "ads_withdrawn", "ads_orders", "ads_no_orders", "ads_status_review",
      "ads_status_payment", "ads_status_partial", "ads_status_paid", "ads_status_done", "ads_status_rejected",
      "ads_status_cancelled", "ads_status_expired",
    ],
  },
  {
    title: "Ad shop: paying",
    keys: [
      "ads_payment", "ads_pay_checking", "ads_pay_partial", "ads_pay_paid", "ads_pay_reminder", "ads_pay_expired", "ads_pay_hint",
      "ads_pay_which", "ads_refund_due", "ads_refunded",
    ],
  },
  {
    title: "Ad shop: payments turned down",
    keys: ["ads_pay_not_found", "ads_pay_failed", "ads_pay_no_usdt", "ads_pay_wrong_address", "ads_pay_too_early", "ads_pay_used"],
  },
  {
    title: "Ad shop: running",
    keys: ["ads_run_post", "ads_run_sponsor", "ads_run_sponsor_done", "ads_run_broadcast_done", "ads_run_failed", "ads_done"],
  },
  {
    title: "Ad shop: buttons and menu",
    keys: [
      "ads_book_button", "ads_skip_button", "ads_back_button", "ads_cancel_button", "ads_done_button", "ads_days_button",
      "ads_send_button", "ads_again_button", "ads_orders_button", "ads_withdraw_button", "ads_pay_button",
      "ads_pay_for_button", "ads_link_button", "ads_command",
    ],
  },
];

/** Where each ad shop button shows: under a message saying what it's for. */
const adButtonHosts: Record<string, string> = {
  ads_book_button: "ads_card",
  ads_skip_button: "ads_ask_media",
  ads_back_button: "ads_ask_text",
  ads_cancel_button: "ads_ask_text",
  ads_done_button: "ads_ask_slots",
  ads_days_button: "ads_ask_slots",
  ads_send_button: "ads_preview",
  ads_again_button: "ads_preview",
  ads_orders_button: "ads_intro",
  ads_withdraw_button: "ads_orders",
  ads_pay_button: "ads_orders",
  ads_pay_for_button: "ads_pay_which",
  ads_command: "ads_intro",
};

/** What the advertiser sent that the bot is answering, for the paying and running texts. */
const adPrompts: Record<string, string> = {
  ads_pay_checking: "7c1f0e9a5b3d…8b9c0d1e",
  ads_pay_partial: "7c1f0e9a5b3d…8b9c0d1e",
  ads_pay_paid: "7c1f0e9a5b3d…8b9c0d1e",
  ads_pay_not_found: "7c1f0e9a5b3d…8b9c0d1e",
  ads_pay_failed: "7c1f0e9a5b3d…8b9c0d1e",
  ads_pay_no_usdt: "7c1f0e9a5b3d…8b9c0d1e",
  ads_pay_wrong_address: "7c1f0e9a5b3d…8b9c0d1e",
  ads_pay_too_early: "7c1f0e9a5b3d…8b9c0d1e",
  ads_pay_used: "7c1f0e9a5b3d…8b9c0d1e",
  ads_pay_which: "7c1f0e9a5b3d…8b9c0d1e",
  ads_pay_hint: "How do I pay?",
  ads_pay_for_button: "7c1f0e9a5b3d…8b9c0d1e",
};

/** An ad shop text in its conversation: the advertiser's /ads, then the bot's message, its buttons or its pop-up. */
function adScene(key: string, text: (key: string) => string, values: Record<string, string>): { messages: PreviewMessage[]; popup?: string } {
  const ask: PreviewMessage = {
    key: "ask",
    from: "user",
    text: adPrompts[key] ?? (key === "ads_orders" || key === "ads_no_orders" || key.startsWith("ads_status") || key === "ads_pay_button" ? "/orders" : "/ads"),
  };
  // Messages the bot sends on its own (approval, reminders, the ad running) follow the approval, not something they said.
  const unprompted = key === "ads_payment" || key === "ads_pay_reminder" || key === "ads_pay_expired" || key === "ads_refund_due" ||
    key === "ads_refunded" || key.startsWith("ads_run_") || key === "ads_done";
  if (key === "ads_payment")
    return {
      messages: [
        { key: "approved", from: "bot", html: text("ads_approved"), values },
        { key: "pay", from: "bot", html: text(key), values, image: <Qr value={values.address ?? "T"} size={132} label="The address as a QR code" /> },
      ],
    };
  if (key === "ads_pay_which")
    return {
      messages: [
        ask,
        {
          key: "which",
          from: "bot",
          html: text(key),
          values,
          buttons: ["1042", "1043"].map((n) => ({ key: n, text: renderPlain(text("ads_pay_for_button"), { ...values, order: n }) })),
        },
      ],
    };
  if (unprompted) return { messages: [{ key: "text", from: "bot", html: text(key), values }] };
  if (key === "ads_too_many")
    return { messages: [ask, { key: "slots", from: "bot", html: text("ads_ask_slots"), values }], popup: renderPlain(text(key), values) };
  if (key.startsWith("ads_status"))
    return { messages: [ask, { key: "orders", from: "bot", html: `<b>Your orders</b>\n\n<b>#1042</b> · Post in @cinema_club, 24 h\n${renderPlain(text(key), values)}`, values }] };
  if (key === "ads_link_button")
    return {
      messages: [
        ask,
        { key: "ad", from: "bot", text: "🍿 Fresh popcorn, every night at Night Owl Cinemas.", buttons: [{ key: "link", text: renderPlain(text(key), values), url: true }] },
      ],
    };
  const host = adButtonHosts[key];
  if (host)
    return {
      messages: [
        ask,
        {
          key: "host",
          from: "bot",
          html: text(host),
          values,
          buttons: [{ key: "button", text: key === "ads_command" ? `/ads — ${renderPlain(text(key), values)}` : renderPlain(text(key), values), url: false }],
        },
      ],
    };
  return { messages: [ask, { key: "text", from: "bot", html: text(key), values }] };
}

const tools: { label: string; icon: React.ReactNode; open: string; close: string }[] = [
  { label: "Bold", icon: <Bold />, open: "<b>", close: "</b>" },
  { label: "Italic", icon: <Italic />, open: "<i>", close: "</i>" },
  { label: "Underline", icon: <Underline />, open: "<u>", close: "</u>" },
  { label: "Strikethrough", icon: <Strikethrough />, open: "<s>", close: "</s>" },
  { label: "Monospace", icon: <Code />, open: "<code>", close: "</code>" },
  { label: "Spoiler", icon: <EyeOff />, open: "<tg-spoiler>", close: "</tg-spoiler>" },
  { label: "Quote", icon: <Quote />, open: "<blockquote>", close: "</blockquote>" },
  { label: "Link", icon: <Link2 />, open: '<a href="https://">', close: "</a>" },
];

/** The conversation a text appears in, drawn with the drafts so every keystroke shows. */
function sceneFor(key: string, text: (key: string) => string, bot: string): { messages: PreviewMessage[]; popup?: string } {
  const channels = ["Cinema Club", "Film Facts"];
  const values = { ...samples, bot, count: String(channels.length) };
  const gate: PreviewMessage = {
    key: "gate",
    from: "bot",
    html: text("gate"),
    values,
    buttons: [
      ...channels.map((c) => ({ key: c, text: renderPlain(text("join_button"), { channel: c }), url: true })),
      { key: "joined", text: renderPlain(text("joined_button")) },
    ],
  };
  const start: PreviewMessage = { key: "start", from: "user", text: "/start" };
  const file: PreviewMessage = { key: "file", from: "bot", text: "🎬 Interstellar.2014.1080p.mkv" };
  if (key.startsWith("ads_")) return adScene(key, text, values);
  switch (key) {
    case "not_joined":
      return { messages: [start, gate], popup: renderPlain(text("not_joined"), { missing: channels[1], count: "1" }) };
    case "welcome":
      return { messages: [start, { key: "welcome", from: "bot", html: text("welcome"), values }] };
    case "not_available":
      return { messages: [start, { key: "na", from: "bot", html: text("not_available"), values }] };
    case "timed_note":
      return { messages: [start, file, { key: "timed", from: "bot", html: text("timed_note"), values }] };
    case "banned":
      return { messages: [start, { key: "banned", from: "bot", html: text("banned"), values }] };
    case "regate":
    case "regate_removed":
      return {
        messages: [
          file,
          {
            key: "regate",
            from: "bot",
            html: text(key),
            values: { ...values, channel: channels[0] },
            buttons: [{ key: "join", text: renderPlain(text("join_button"), { channel: channels[0] }), url: true }],
          },
        ],
      };
    default:
      return { messages: [start, gate] };
  }
}

export function TextsView({ id }: { id: string }) {
  const client = useQueryClient();
  const { data: detail } = useBot(id);
  const { data: texts, isLoading } = useTexts(id);
  const { data: me } = useMe();
  const canManage = me?.user.role === "owner" || me?.user.role === "admin";
  const [active, setActive] = React.useState("gate");
  const [drafts, setDrafts] = React.useState<Record<string, string>>({});
  const [serverErrors, setServerErrors] = React.useState<Record<string, string>>({});
  const [saving, setSaving] = React.useState(false);
  const area = React.useRef<HTMLTextAreaElement>(null);

  const byKey = new Map((texts ?? []).map((t) => [t.key, t]));
  const value = (key: string) => drafts[key] ?? byKey.get(key)?.value ?? "";
  const dirtyKeys = Object.keys(drafts).filter((k) => byKey.has(k) && drafts[k] !== byKey.get(k)!.value);
  const errorOf = (t: TextRow) => serverErrors[t.key] ?? checkTemplate(t, value(t.key));
  const current = byKey.get(active);
  const currentError = current ? errorOf(current) : null;

  React.useEffect(() => {
    if (dirtyKeys.length === 0) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirtyKeys.length]);

  React.useEffect(() => {
    if (detail) document.title = `Messages · @${detail.bot.username} · Sponsor Bot`;
  }, [detail]);

  const setDraft = (key: string, next: string) => {
    setDrafts((d) => ({ ...d, [key]: next }));
    setServerErrors((e) => {
      if (!(key in e)) return e;
      const rest = { ...e };
      delete rest[key];
      return rest;
    });
  };

  const wrap = (open: string, close: string) => {
    const el = area.current;
    if (!el || !current) return;
    const text = value(active);
    const [start, end] = [el.selectionStart, el.selectionEnd];
    const next = text.slice(0, start) + open + text.slice(start, end) + close + text.slice(end);
    setDraft(active, next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + open.length, end + open.length);
    });
  };

  const insert = (token: string) => {
    const el = area.current;
    const text = value(active);
    const at = el ? el.selectionEnd : text.length;
    setDraft(active, text.slice(0, at) + token + text.slice(at));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at + token.length, at + token.length);
    });
  };

  const save = async () => {
    if (!texts) return;
    const invalid = texts.filter((t) => dirtyKeys.includes(t.key) && checkTemplate(t, value(t.key)));
    if (invalid.length > 0) {
      setActive(invalid[0].key);
      toast.error(`Fix “${invalid[0].name}” first`);
      return;
    }
    setSaving(true);
    try {
      const body = Object.fromEntries(dirtyKeys.map((k) => [k, drafts[k]]));
      const saved = await api<TextRow[]>(`/bots/${id}/texts`, { method: "PUT", body: { texts: body } });
      client.setQueryData(["bots", id, "texts"], saved);
      setDrafts({});
      setServerErrors({});
      toast.success(`${dirtyKeys.length === 1 ? "Text" : `${dirtyKeys.length} texts`} saved`, {
        description: detail ? `@${detail.bot.username} uses them from the next message.` : undefined,
      });
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.fields).length > 0) {
        setServerErrors(e.fields);
        setActive(Object.keys(e.fields)[0]);
      }
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const bot = detail?.bot;
  const scene = bot ? sceneFor(active, value, bot.username) : null;
  const length = current ? visibleLength(current.format, value(active)) : 0;

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <Link href={`/bots/${id}`} className="focus-ring inline-flex items-center gap-1.5 rounded hover:text-foreground">
              <ArrowLeft className="size-3.5" /> {bot ? `@${bot.username}` : "Bot"}
            </Link>
            {dirtyKeys.length > 0 && (
              <>
                <span className="text-border-strong">/</span>
                <Badge tone="amber" dot>
                  {dirtyKeys.length} unsaved
                </Badge>
              </>
            )}
          </>
        }
        title="Messages"
        description={`What ${bot ? `@${bot.username}` : "the bot"} says to visitors, in any language. Saved texts are used from the next message on.`}
        actions={
          canManage && (
            <>
              {dirtyKeys.length > 0 && (
                <Button variant="ghost" onClick={() => { setDrafts({}); setServerErrors({}); }}>
                  <Undo2 /> Discard
                </Button>
              )}
              <Button onClick={save} disabled={dirtyKeys.length === 0} loading={saving}>
                Save changes
              </Button>
            </>
          )
        }
      />
      <PageSection>
        {isLoading || !texts || !bot || !current ? (
          <div className="grid gap-4 xl:grid-cols-[220px_1fr_360px]">
            <Skeleton className="h-80" />
            <Skeleton className="h-80" />
            <Skeleton className="h-80" />
          </div>
        ) : (
          <div className="relative">
            <Corners />
            <div className="grid grid-cols-1 gap-px border border-border bg-border lg:grid-cols-[220px_minmax(0,1fr)] xl:grid-cols-[220px_minmax(0,1fr)_360px]">
              <nav aria-label="Texts" className="bg-background py-3">
                {groups.map((group) => (
                  <div key={group.title} className="py-2">
                    <div className="px-5 pb-1.5 font-mono text-[11px] tracking-wide text-subtle uppercase">{group.title}</div>
                    {group.keys.map((key) => {
                      const t = byKey.get(key);
                      if (!t) return null;
                      const dirty = dirtyKeys.includes(key);
                      const broken = !!errorOf(t);
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setActive(key)}
                          aria-current={active === key}
                          className={cn(
                            "focus-ring relative flex w-full items-center gap-2 px-5 py-2 text-left text-[13.5px] transition-colors",
                            active === key ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:bg-muted/50 hover:text-foreground",
                          )}
                        >
                          {active === key && <motion.span layoutId="text-pick" className="absolute inset-y-1 left-0 w-0.5 rounded-full bg-foreground" />}
                          <span className="min-w-0 flex-1 truncate">{t.name}</span>
                          {broken ? <StatusDot tone="rose" /> : dirty ? <StatusDot tone="amber" /> : t.custom ? <Badge tone="blue" className="h-[18px] px-1.5 text-[10.5px]">Yours</Badge> : null}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </nav>

              <div className="grid content-start gap-5 bg-background px-6 py-6 sm:px-8">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div key={active} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }} className="grid gap-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="font-display text-[26px] font-medium">{current.name}</h2>
                        <p className="mt-1 text-[13.5px] text-muted-foreground">{current.hint}</p>
                      </div>
                      <Badge tone="outline">{current.format === "html" ? "Formatted message" : current.limit <= 64 ? "Button text" : "Plain pop-up"}</Badge>
                    </div>

                    <div className="overflow-hidden rounded-xl border border-border-strong bg-card focus-within:border-blue focus-within:ring-4 focus-within:ring-(--ring)">
                      {current.format === "html" && (
                        <div className="flex flex-wrap items-center gap-0.5 border-b border-border bg-muted/40 px-1.5 py-1">
                          {tools.map((tool) => (
                            <Tooltip key={tool.label} content={tool.label}>
                              <button
                                type="button"
                                aria-label={tool.label}
                                disabled={!canManage}
                                onClick={() => wrap(tool.open, tool.close)}
                                className="focus-ring grid size-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-card hover:text-foreground disabled:opacity-50 [&_svg]:size-[15px]"
                              >
                                {tool.icon}
                              </button>
                            </Tooltip>
                          ))}
                        </div>
                      )}
                      <Textarea
                        ref={area}
                        dir="auto"
                        value={value(active)}
                        onChange={(e) => setDraft(active, e.target.value)}
                        disabled={!canManage}
                        aria-invalid={!!currentError || undefined}
                        rows={current.format === "html" ? 7 : 2}
                        className="rounded-none border-0 shadow-none focus-visible:ring-0"
                        aria-label={current.name}
                      />
                      <div className="flex items-center justify-between gap-3 border-t border-border px-3 py-2 text-[12px]">
                        <span className={cn("min-w-0", currentError ? "text-rose-text" : "text-muted-foreground")}>
                          {currentError ?? (current.format === "html" ? "Telegram’s formatting works here; the buttons above add it." : "Plain text, shown as it is.")}
                        </span>
                        <span className={cn("shrink-0 font-mono tabular", length > current.limit ? "text-rose-text" : "text-subtle")}>
                          {length} / {current.limit}
                        </span>
                      </div>
                    </div>

                    {current.variables.length > 0 && (
                      <div className="grid gap-2">
                        <div className="text-[13px] font-medium">Variables</div>
                        <div className="flex flex-wrap gap-1.5">
                          {current.variables.map((v) => (
                            <Tooltip key={v.name} content={`${v.hint} · e.g. ${samples[v.name] ?? ""}`}>
                              <button
                                type="button"
                                disabled={!canManage}
                                onClick={() => insert(`{${v.name}}`)}
                                className="focus-ring inline-flex h-7 items-center rounded-md border border-border bg-muted/60 px-2 font-mono text-[12px] transition-colors hover:border-border-strong hover:bg-card disabled:opacity-50"
                              >
                                {`{${v.name}}`}
                              </button>
                            </Tooltip>
                          ))}
                        </div>
                      </div>
                    )}

                    {canManage && (
                      <div className="flex flex-wrap gap-2">
                        {value(active) !== current.default && (
                          <Button variant="secondary" size="sm" onClick={() => setDraft(active, current.default)}>
                            <RotateCcw /> Back to the default
                          </Button>
                        )}
                        {drafts[active] !== undefined && drafts[active] !== current.value && (
                          <Button variant="ghost" size="sm" onClick={() => setDraft(active, current.value)}>
                            <Undo2 /> Undo changes
                          </Button>
                        )}
                      </div>
                    )}
                  </motion.div>
                </AnimatePresence>
              </div>

              <div className="bg-background px-6 py-6 sm:px-7 lg:col-span-2 xl:col-span-1">
                <div className="xl:sticky xl:top-6">
                  <h2 className="mb-4 font-mono text-xs tracking-wide text-subtle uppercase">Preview</h2>
                  {scene && <ChatPreview bot={bot} messages={scene.messages} popup={scene.popup} className="mx-auto max-w-[400px]" />}
                  <p className="mx-auto mt-3 max-w-[400px] text-[12px] text-muted-foreground">
                    With sample names; the bot fills in the real ones. Right-to-left text lines up on its own.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
      </PageSection>
    </>
  );
}
