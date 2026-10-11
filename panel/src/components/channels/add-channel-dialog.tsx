"use client";

import { useQuery } from "@tanstack/react-query";
import { AtSign, Check, Copy, ExternalLink, Forward, Link2, ListChecks, Lock, Megaphone, RefreshCw, Search, Users, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import QRCode from "qrcode";
import * as React from "react";
import { toast } from "sonner";
import { BotAvatar } from "@/components/bots/bot-avatar";
import { useLang } from "@/components/i18n/lang-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Spinner } from "@/components/ui/spinner";
import { api, ApiError, errorMessage } from "@/lib/api";
import type { BotSummary } from "@/lib/bots";
import { healthTones, useGateMutation, type AvailableChat, type ChannelRow, type ClaimStatus, type Inspection } from "@/lib/channels";
import { copyText } from "@/lib/clipboard";
import { count } from "@/lib/format";
import { digits, ltr, type Copy as Words } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { ChannelAvatar } from "./channel-avatar";

type Mode = "name" | "forward" | "chats";

interface Lookup {
  query?: string;
  chatId?: number;
}


const COPY: Words<{
  check: Record<string, string>;
  private: string;
  channel: string;
  group: string;
  members: string;
  already: string;
  rights: { admin: string; invite: string; post: string; delete: string };
  telegram: (problem: string) => string;
  makeAdmin: (where: string, bots: string) => React.ReactNode;
  privateHelp: (where: string) => React.ReactNode;
  forwardSteps: (username: string) => string[];
  makeLink: string;
  qrAlt: string;
  linkCopied: string;
  openTelegram: string;
  expired: string;
  got: (title: string | null) => string;
  opened: string;
  waiting: string;
  added: (title: string | null) => string;
  addedText: (bots: string[]) => string;
  addedLater: string;
  title: string;
  description: string;
  for: string;
  howToFind: string;
  byName: string;
  byForward: string;
  botChats: (n: number) => string;
  channelField: string;
  channelHint: string;
  checkButton: string;
  chatsIntro: string;
  chat: (id: number) => string;
  asking: string;
  cancel: string;
  checkAgain: string;
  add: string;
  addReady: string;
  addAnyway: string;
}> = {
  en: {
    check: { ready: "Ready", notAdmin: "Not an admin", noJoinLink: "No way to join", gone: "Can’t see it" },
    private: "Private",
    channel: "Channel",
    group: "Group",
    members: "members",
    already: "Already added",
    rights: { admin: "Admin", invite: "Invite users", post: "Post messages", delete: "Delete messages" },
    telegram: (problem) => `Telegram: ${problem}`,
    makeAdmin: (where, bots) => (
      <>
        In Telegram, open the {where} → <b>Administrators</b> → <b>Add admin</b>, pick {bots}, and leave <b>Invite users via link</b> on.
        You can add the {where} now: it joins the gate the moment the bot is an admin.
      </>
    ),
    privateHelp: (where) => (
      <>
        It’s private, so the bot needs <b>Invite users via link</b> to make its own invite link. Turn it on, or add the {where} now and give
        it a join link afterwards.
      </>
    ),
    forwardSteps: (username) => [
      `Make a one-time link to @${username} and open it in Telegram.`,
      "Forward the bot any post from the channel. It only reads which channel it came from.",
      "The channel shows up here, checked and ready to add.",
    ],
    makeLink: "Make the link",
    qrAlt: "QR code of the link",
    linkCopied: "Link",
    openTelegram: "Open in Telegram",
    expired: "The link expired. Make a new one.",
    got: (title) => `Got ${title ?? "the channel"}`,
    opened: "Opened. Now forward a post from the channel…",
    waiting: "Waiting for the link to be opened…",
    added: (title) => `${title ?? "The channel"} was added`,
    addedText: (bots) => `Visitors of ${bots.map((b) => `@${b}`).join(" and ")} now join it first.`,
    addedLater: "It joins the gate as soon as the bot is an admin there.",
    title: "Add a channel",
    description: "Visitors join it before they get content. The bot must be an admin there to see who joined; it checks that now.",
    for: "For",
    howToFind: "How to find it",
    byName: "Username or link",
    byForward: "Forward a post",
    botChats: (n) => `Bot’s chats · ${n}`,
    channelField: "Channel",
    channelHint: "A public @username, a t.me link, or a post link from a private channel.",
    checkButton: "Check",
    chatsIntro: "Telegram told the bot it’s an admin here. Pick one to check and add.",
    chat: (id) => `Chat ${id}`,
    asking: "Asking Telegram…",
    cancel: "Cancel",
    checkAgain: "Check again",
    add: "Add",
    addReady: "Add to the gate",
    addAnyway: "Add anyway",
  },
  fa: {
    check: { ready: "آماده", notAdmin: "ادمین نیست", noJoinLink: "راهی برای عضویت ندارد", gone: "دیده نمی‌شود" },
    private: "خصوصی",
    channel: "کانال",
    group: "گروه",
    members: "عضو",
    already: "قبلاً اضافه شده",
    rights: { admin: "ادمین", invite: "دعوت کاربران", post: "ارسال پست", delete: "حذف پیام" },
    telegram: (problem) => `تلگرام: ${problem}`,
    makeAdmin: (where, bots) => (
      <>
        در تلگرام {where} را باز کنید ← <b>Administrators</b> ← <b>Add admin</b>، {bots} را انتخاب کنید و{" "}
        <b>Invite users via link</b> را روشن بگذارید. همین حالا هم می‌توانید {where} را اضافه کنید: همان لحظه که ربات ادمین شود به قفل
        عضویت می‌پیوندد.
      </>
    ),
    privateHelp: (where) => (
      <>
        خصوصی است، پس ربات برای ساختن لینک دعوت خودش به <b>Invite users via link</b> نیاز دارد. آن را روشن کنید، یا {where} را همین حالا
        اضافه کنید و بعداً یک لینک عضویت برایش بگذارید.
      </>
    ),
    forwardSteps: (username) => [
      `یک لینک یک‌بارمصرف به ${ltr(`@${username}`)} بسازید و در تلگرام بازش کنید.`,
      "هر پستی از کانال را برای ربات فوروارد کنید. ربات فقط می‌خواند از کدام کانال آمده است.",
      "کانال اینجا نمایش داده می‌شود، بررسی‌شده و آمادهٔ افزودن.",
    ],
    makeLink: "ساخت لینک",
    qrAlt: "کد QR لینک",
    linkCopied: "لینک",
    openTelegram: "باز کردن در تلگرام",
    expired: "لینک منقضی شد. یک لینک تازه بسازید.",
    got: (title) => `${title ?? "کانال"} پیدا شد`,
    opened: "باز شد. حالا یک پست از کانال فوروارد کنید…",
    waiting: "منتظر باز شدن لینک…",
    added: (title) => `${title ?? "کانال"} اضافه شد`,
    addedText: (bots) => `بازدیدکننده‌های ${bots.map((b) => ltr(`@${b}`)).join(" و ")} حالا اول عضو آن می‌شوند.`,
    addedLater: "به محض اینکه ربات آنجا ادمین شود، به قفل عضویت می‌پیوندد.",
    title: "افزودن کانال",
    description: "بازدیدکننده‌ها پیش از گرفتن محتوا عضوش می‌شوند. ربات باید آنجا ادمین باشد تا ببیند چه کسی عضو شده؛ همین حالا بررسی می‌کند.",
    for: "برای",
    howToFind: "چطور پیدایش کنیم",
    byName: "یوزرنیم یا لینک",
    byForward: "فوروارد یک پست",
    botChats: (n) => `چت‌های ربات · ${count(n, "fa")}`,
    channelField: "کانال",
    channelHint: "یک @یوزرنیم عمومی، یک لینک t.me، یا لینک یک پست از کانال خصوصی.",
    checkButton: "بررسی",
    chatsIntro: "تلگرام به ربات گفته که اینجا ادمین است. یکی را برای بررسی و افزودن انتخاب کنید.",
    chat: (id) => `چت ${id}`,
    asking: "در حال پرسیدن از تلگرام…",
    cancel: "انصراف",
    checkAgain: "بررسی دوباره",
    add: "افزودن",
    addReady: "افزودن به قفل عضویت",
    addAnyway: "در هر حال اضافه کن",
  },
};

function Right({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1 text-[12px]", ok ? "text-foreground" : "text-subtle line-through decoration-border-strong")}>
      {ok ? <Check className="size-3 text-green-text" strokeWidth={3} /> : <X className="size-3" />}
      {children}
    </span>
  );
}

/** What Telegram said about the channel, and each chosen bot's standing in it. */
function InspectionCard({ inspection, bots }: { inspection: Inspection; bots: BotSummary[] }) {
  const notReady = inspection.bots.filter((b) => !b.channelId && b.health !== "ready");
  const lang = useLang();
  const t = COPY[lang];
  const where = inspection.type === "channel" ? t.channel.toLowerCase() : t.group.toLowerCase();
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="overflow-hidden rounded-xl border border-border">
      <div className="flex items-center gap-3.5 bg-muted/40 px-4 py-3.5">
        <ChannelAvatar channel={{ title: inspection.title }} size={42} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-medium">{inspection.title}</div>
          <div className="mt-0.5 flex items-center gap-1.5 truncate text-[12.5px] text-muted-foreground">
            {inspection.username ? (
              <span dir="ltr" className="font-mono">
                @{inspection.username}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1">
                <Lock className="size-3" /> {t.private}
              </span>
            )}
            <span className="text-border-strong">·</span>
            {inspection.type === "channel" ? t.channel : t.group}
          </div>
        </div>
        {inspection.memberCount !== null && (
          <div className="text-end">
            <div className="font-display tabular text-[20px] leading-none">{count(inspection.memberCount, lang)}</div>
            <div className="mt-1 text-[11.5px] text-muted-foreground">{t.members}</div>
          </div>
        )}
      </div>
      <ul className="divide-y divide-border border-t border-border">
        {inspection.bots.map((check) => {
          const bot = bots.find((b) => b.id === check.botId);
          return (
            <li key={check.botId} className="grid gap-2 px-4 py-3">
              <div className="flex items-center gap-2.5">
                {bot && <BotAvatar bot={bot} size={24} />}
                <span dir="ltr" className="min-w-0 flex-1 truncate text-start font-mono text-[12.5px] rtl:text-end">
                  @{check.botUsername}
                </span>
                {check.channelId ? (
                  <Badge tone="neutral">{t.already}</Badge>
                ) : (
                  <Badge tone={healthTones[check.health]} dot>
                    {t.check[check.health]}
                  </Badge>
                )}
              </div>
              {check.status && (
                <div className="flex flex-wrap gap-x-3.5 gap-y-1 ps-[34px]">
                  <Right ok={check.status === "administrator" || check.status === "creator"}>{t.rights.admin}</Right>
                  <Right ok={check.canInviteUsers}>{t.rights.invite}</Right>
                  {inspection.type === "channel" && <Right ok={check.canPostMessages}>{t.rights.post}</Right>}
                  <Right ok={check.canDeleteMessages}>{t.rights.delete}</Right>
                </div>
              )}
              {check.problem && <div className="ps-[34px] font-mono text-[11.5px] text-muted-foreground">{t.telegram(check.problem)}</div>}
            </li>
          );
        })}
      </ul>
      {notReady.length > 0 && (
        <div className="border-t border-border bg-amber-soft/60 px-4 py-3 text-[12.5px] leading-relaxed text-amber-text">
          {notReady.some((b) => b.health === "notAdmin" || b.health === "gone")
            ? t.makeAdmin(where, notReady.map((b) => (lang === "fa" ? ltr(`@${b.botUsername}`) : `@${b.botUsername}`)).join(lang === "fa" ? " و " : " and "))
            : t.privateHelp(where)}
        </div>
      )}
    </motion.div>
  );
}

/** The forward-a-post way: a one-time link to open, then any post from the channel forwarded to the bot. */
function ForwardSteps({ bot, onFound }: { bot: BotSummary; onFound: (chatId: number) => void }) {
  const [claim, setClaim] = React.useState<{ code: string; link: string } | null>(null);
  const [qr, setQr] = React.useState<string | null>(null);
  const create = useGateMutation<void, { code: string; link: string }>(() =>
    api<{ code: string; link: string }>(`/bots/${bot.id}/channel-claims`, { method: "POST" }),
  );
  const status = useQuery({
    queryKey: ["bots", bot.id, "claim", claim?.code],
    queryFn: ({ signal }) => api<ClaimStatus>(`/bots/${bot.id}/channel-claims/${claim!.code}`, { signal }),
    enabled: !!claim,
    refetchInterval: (query) => (query.state.data?.chatId || query.state.data?.expired ? false : 2000),
  });
  const found = status.data?.chatId ?? null;
  const reported = React.useRef<number | null>(null);
  const lang = useLang();
  const t = COPY[lang];
  React.useEffect(() => {
    if (found && reported.current !== found) {
      reported.current = found;
      onFound(found);
    }
  }, [found, onFound]);

  if (!claim)
    return (
      <div className="grid gap-4">
        <ol className="grid gap-2.5 text-[13.5px] text-muted-foreground">
          {t.forwardSteps(bot.username).map((step, i) => (
            <li key={step} className="flex gap-3">
              <span className="grid size-6 shrink-0 place-items-center rounded-full border border-border font-mono text-[11px] text-foreground">
                {digits(lang, i + 1)}
              </span>
              <span className="pt-0.5">{step}</span>
            </li>
          ))}
        </ol>
        <Button
          variant="secondary"
          className="justify-self-start"
          loading={create.isPending}
          onClick={() =>
            create.mutate(undefined, {
              onSuccess: async (made) => {
                setClaim(made);
                setQr(await QRCode.toDataURL(made.link, { margin: 1, width: 300, color: { dark: "#0a0a0a", light: "#ffffff" } }));
              },
              onError: (e) => toast.error(errorMessage(e)),
            })
          }
        >
          <Link2 /> {t.makeLink}
        </Button>
      </div>
    );

  return (
    <div className="grid gap-5 sm:grid-cols-[148px_1fr] sm:items-center">
      <div className="mx-auto grid size-[148px] place-items-center rounded-2xl border border-border bg-white p-2 shadow-soft">
        {qr ? (
          // eslint-disable-next-line @next/next/no-img-element -- a data URL made in the browser
          <img src={qr} alt={t.qrAlt} className="size-full" />
        ) : (
          <Spinner />
        )}
      </div>
      <div className="grid gap-3">
        <button
          type="button"
          dir="ltr"
          onClick={() => copyText(claim.link, t.linkCopied)}
          className="focus-ring flex items-center gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2 text-start font-mono text-[12px] break-all hover:bg-muted"
        >
          <span className="min-w-0 flex-1">{claim.link}</span>
          <Copy className="size-3.5 shrink-0 text-muted-foreground" />
        </button>
        <div className="flex flex-wrap items-center gap-3">
          <Button asChild size="sm" variant="secondary">
            <a href={claim.link} target="_blank" rel="noreferrer">
              <ExternalLink /> {t.openTelegram}
            </a>
          </Button>
          <span className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
            {status.data?.expired ? (
              t.expired
            ) : found ? (
              <>
                <Check className="size-3.5 text-green-text" /> {t.got(status.data?.title ?? null)}
              </>
            ) : (
              <>
                <Spinner className="size-3.5" />
                {status.data?.opened ? t.opened : t.waiting}
              </>
            )}
          </span>
        </div>
      </div>
    </div>
  );
}

export function AddChannelDialog({
  open,
  onOpenChange,
  bots,
  defaultBotId,
  available,
  initialChat,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  bots: BotSummary[];
  defaultBotId: string | null;
  available: AvailableChat[];
  /** Start straight at the check of a chat the bot already knows. */
  initialChat?: AvailableChat | null;
}) {
  const runnable = bots.filter((b) => b.status === "active");
  const [selected, setSelected] = React.useState<string[]>([]);
  const [mode, setMode] = React.useState<Mode>("name");
  const [query, setQuery] = React.useState("");
  const [lookup, setLookup] = React.useState<Lookup | null>(null);
  const [inspection, setInspection] = React.useState<Inspection | null>(null);
  const [opened, setOpened] = React.useState(false);
  const lang = useLang();
  const t = COPY[lang];

  const inspect = useGateMutation<Lookup, Inspection>((l) =>
    api<Inspection>("/channels/inspect", { method: "POST", body: { ...l, bots: selected } }),
  );
  const add = useGateMutation<Lookup, ChannelRow[]>((l) => api<ChannelRow[]>("/channels", { method: "POST", body: { ...l, bots: selected } }));

  const run = React.useCallback(
    (next: Lookup) => {
      setLookup(next);
      setInspection(null);
      inspect.mutate(next, { onSuccess: setInspection });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the mutation object changes every render
    [selected],
  );

  // Fresh state every time the dialog opens.
  if (open && !opened) {
    setOpened(true);
    setSelected(initialChat ? [initialChat.botId] : defaultBotId ? [defaultBotId] : runnable.map((b) => b.id));
    setMode(initialChat ? "chats" : "name");
    setQuery("");
    setInspection(null);
    setLookup(initialChat ? { chatId: initialChat.chatId } : null);
  }
  if (!open && opened) setOpened(false);

  React.useEffect(() => {
    if (open && initialChat && lookup?.chatId === initialChat.chatId && !inspection && !inspect.isPending && !inspect.error)
      inspect.mutate({ chatId: initialChat.chatId }, { onSuccess: setInspection });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opened chat
  }, [open, initialChat, lookup]);

  const queryError = inspect.error instanceof ApiError ? (inspect.error.fields.query ?? inspect.error.fields.bots ?? inspect.error.message) : inspect.error ? errorMessage(inspect.error) : undefined;
  const chats = available.filter((c) => selected.includes(c.botId));
  const uniqueChats = [...new Map(chats.map((c) => [c.chatId, c])).values()];
  const fresh = inspection?.bots.filter((b) => !b.channelId) ?? [];
  const allReady = fresh.length > 0 && fresh.every((b) => b.health === "ready");
  const forwardBot = runnable.find((b) => b.id === selected[0]);

  const toggleBot = (id: string) => {
    setSelected((s) => (s.includes(id) ? (s.length > 1 ? s.filter((x) => x !== id) : s) : [...s, id]));
    setInspection(null);
  };

  const submit = () => {
    if (!lookup) return;
    add.mutate(lookup, {
      onSuccess: (rows) => {
        const ready = rows.filter((r) => r.health === "ready").length;
        toast.success(t.added(rows[0]?.title ?? null), {
          description: ready === rows.length ? t.addedText(rows.map((r) => r.botUsername)) : t.addedLater,
        });
        onOpenChange(false);
      },
      onError: (e) => toast.error(errorMessage(e)),
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        wide
        title={t.title}
        description={t.description}
      >
        <div className="grid gap-5">
          {runnable.length > 1 && (
            <div className="grid gap-2">
              <div className="text-[13px] font-medium">{t.for}</div>
              <div className="flex flex-wrap gap-2">
                {runnable.map((bot) => {
                  const on = selected.includes(bot.id);
                  return (
                    <button
                      key={bot.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleBot(bot.id)}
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
            </div>
          )}

          <Segmented
            label={t.howToFind}
            value={mode}
            onChange={(next) => {
              setMode(next);
              setInspection(null);
              setLookup(null);
              inspect.reset();
            }}
            options={[
              { value: "name", label: t.byName, icon: <AtSign /> },
              { value: "forward", label: t.byForward, icon: <Forward /> },
              ...(uniqueChats.length > 0 ? [{ value: "chats" as const, label: t.botChats(uniqueChats.length), icon: <ListChecks /> }] : []),
            ]}
          />

          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={mode} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="grid gap-4">
              {mode === "name" && (
                <form
                  noValidate
                  className="flex items-start gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (query.trim()) run({ query: query.trim() });
                  }}
                >
                  <Field label={t.channelField} error={queryError} className="flex-1" hint={t.channelHint}>
                    <Input dir="ltr" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={lang === "fa" ? "@channel · t.me/…" : "@channel or t.me/…"} leading={<Search />} autoFocus autoComplete="off" />
                  </Field>
                  <Button type="submit" variant="secondary" className="mt-[26px]" disabled={!query.trim()} loading={inspect.isPending}>
                    {t.checkButton}
                  </Button>
                </form>
              )}
              {mode === "forward" && forwardBot && (
                <ForwardSteps key={forwardBot.id} bot={forwardBot} onFound={(chatId) => run({ chatId })} />
              )}
              {mode === "chats" && (
                <div className="grid gap-2">
                  <p className="text-[13px] text-muted-foreground">{t.chatsIntro}</p>
                  <ul className="grid max-h-[220px] gap-1.5 overflow-y-auto">
                    {uniqueChats.map((chat) => (
                      <li key={chat.chatId}>
                        <button
                          type="button"
                          onClick={() => run({ chatId: chat.chatId })}
                          className={cn(
                            "focus-ring flex w-full items-center gap-3 rounded-lg border px-3 py-2 text-start transition-colors hover:bg-muted/60",
                            lookup?.chatId === chat.chatId ? "border-foreground" : "border-border",
                          )}
                        >
                          <ChannelAvatar channel={{ title: chat.title ?? t.channel }} size={30} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13.5px] font-medium">{chat.title ?? t.chat(chat.chatId)}</span>
                            <span className="block truncate text-[11.5px] text-muted-foreground">
                              {chat.username ? (
                                <span dir="ltr" className="font-mono">
                                  @{chat.username}
                                </span>
                              ) : (
                                t.private
                              )}{" "}
                              · {chat.type === "channel" ? t.channel : t.group}
                            </span>
                          </span>
                          {chat.type === "channel" ? <Megaphone className="size-4 text-subtle" /> : <Users className="size-4 text-subtle" />}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </motion.div>
          </AnimatePresence>

          {mode !== "name" && queryError && <p className="text-[13px] text-rose-text">{queryError}</p>}
          {inspect.isPending && mode !== "name" && (
            <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
              <Spinner className="size-3.5" /> {t.asking}
            </div>
          )}
          {inspection && <InspectionCard inspection={inspection} bots={bots} />}
        </div>

        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">{t.cancel}</Button>
          </DialogClose>
          {inspection && lookup && (
            <Button variant="secondary" onClick={() => run(lookup)} loading={inspect.isPending}>
              <RefreshCw /> {t.checkAgain}
            </Button>
          )}
          <Button onClick={submit} disabled={!inspection || fresh.length === 0} loading={add.isPending}>
            {!inspection ? t.add : fresh.length === 0 ? t.already : allReady ? t.addReady : t.addAnyway}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
