"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, ExternalLink, UserPlus, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import QRCode from "qrcode";
import * as React from "react";
import { toast } from "sonner";
import { useLang } from "@/components/i18n/lang-provider";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/data";
import { Dialog, DialogClose, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip } from "@/components/ui/tooltip";
import { api, errorMessage } from "@/lib/api";
import { copyText } from "@/lib/clipboard";
import { useContentMutation, useUploaders } from "@/lib/content";
import { relativeTime } from "@/lib/format";
import { ltr, type Copy as Words } from "@/lib/i18n";

interface Invite {
  code: string;
  link: string;
  expiresAt: string;
}

const COPY: Words<{
  title: string;
  description: (username: string) => string;
  canUpload: (name: string | null) => string;
  canUploadText: (username: string) => string;
  qrAlt: string;
  openOnPhone: string;
  inviteLink: string;
  waiting: string;
  intro: string;
  everyFile: string;
  pack: string;
  close: string;
  cancel: string;
  create: string;
  openTelegram: string;
  uploaders: string;
  invite: string;
  nobody: (username: string) => string;
  since: (when: string) => string;
  stop: string;
  remove: (name: string) => string;
  removed: (name: string) => string;
}> = {
  en: {
    title: "Invite an uploader",
    description: (username) =>
      `Whoever opens this link in Telegram can upload content to @${username} by sending it files. It works once, for 30 minutes.`,
    canUpload: (name) => `${name ?? "Someone"} can upload now`,
    canUploadText: (username) => `Anything they send @${username} becomes content with its own link, and shows up in the library.`,
    qrAlt: "QR code of the invite link",
    openOnPhone: "Open it on the phone that will upload, or scan it.",
    inviteLink: "Invite link",
    waiting: "Waiting for someone to open it…",
    intro: "Send the link to yourself or to whoever posts in your channels. Once they open it and tap Start:",
    everyFile: "· every file, photo, video or album they send the bot gets a link;",
    pack: "· /pack bundles several files (or text) under one link.",
    close: "Close",
    cancel: "Cancel",
    create: "Create the invite link",
    openTelegram: "Open in Telegram",
    uploaders: "Uploaders",
    invite: "Invite",
    nobody: (username) => `Nobody can upload yet. Invite yourself: open the invite link in Telegram, then send @${username} a file.`,
    since: (when) => `since ${when}`,
    stop: "Stop them uploading",
    remove: (name) => `Remove ${name}`,
    removed: (name) => `${name} can't upload any more`,
  },
  fa: {
    title: "دعوت آپلودکننده",
    description: (username) =>
      `هر کس این لینک را در تلگرام باز کند، می‌تواند با فرستادن فایل به ${ltr(`@${username}`)} محتوا آپلود کند. یک بار و تا 30 دقیقه کار می‌کند.`,
    canUpload: (name) => `${name ?? "کسی"} حالا می‌تواند آپلود کند`,
    canUploadText: (username) => `هر چه به ${ltr(`@${username}`)} بفرستند، محتوایی با لینک خودش می‌شود و در کتابخانه دیده می‌شود.`,
    qrAlt: "کد QR لینک دعوت",
    openOnPhone: "آن را روی گوشی‌ای که آپلود می‌کند باز کنید، یا اسکنش کنید.",
    inviteLink: "لینک دعوت",
    waiting: "منتظر باز شدنش…",
    intro: "لینک را برای خودتان یا کسی که در کانال‌هایتان پست می‌گذارد بفرستید. وقتی بازش کند و Start را بزند:",
    everyFile: "· هر فایل، عکس، ویدیو یا آلبومی که برای ربات بفرستد یک لینک می‌گیرد؛",
    pack: "· /pack چند فایل (یا متن) را زیر یک لینک جمع می‌کند.",
    close: "بستن",
    cancel: "انصراف",
    create: "ساخت لینک دعوت",
    openTelegram: "باز کردن در تلگرام",
    uploaders: "آپلودکننده‌ها",
    invite: "دعوت",
    nobody: (username) =>
      `هنوز کسی نمی‌تواند آپلود کند. خودتان را دعوت کنید: لینک دعوت را در تلگرام باز کنید، بعد برای ${ltr(`@${username}`)} فایلی بفرستید.`,
    since: (when) => `از ${when}`,
    stop: "توقف آپلود این شخص",
    remove: (name) => `حذف ${name}`,
    removed: (name) => `${name} دیگر نمی‌تواند آپلود کند`,
  },
};

/**
 * A one-time link that makes whoever opens it an uploader of the bot. Shown as a QR code too, for opening it on a
 * phone. The dialog notices by itself when the link was used.
 */
export function InviteDialog({ botId, botUsername, open, onOpenChange }: { botId: string; botUsername: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const client = useQueryClient();
  const t = COPY[useLang()];
  const [invite, setInvite] = React.useState<Invite | null>(null);
  const [qr, setQr] = React.useState<string | null>(null);
  const create = useContentMutation<void, Invite>(() => api<Invite>(`/bots/${botId}/uploaders/invite`, { method: "POST" }));

  const status = useQuery({
    queryKey: ["bots", botId, "invite", invite?.code],
    queryFn: ({ signal }) => api<{ used: boolean; usedBy: string | null }>(`/bots/${botId}/uploaders/invite/${invite!.code}`, { signal }),
    enabled: open && !!invite,
    refetchInterval: (query) => (query.state.data?.used ? false : 2000),
  });
  const used = status.data?.used;

  React.useEffect(() => {
    if (used) client.invalidateQueries({ queryKey: ["bots", botId, "uploaders"] });
  }, [used, botId, client]);

  const start = () =>
    create.mutate(undefined, {
      onSuccess: async (created) => {
        setInvite(created);
        setQr(await QRCode.toDataURL(created.link, { margin: 1, width: 360, color: { dark: "#0a0a0a", light: "#ffffff" } }));
      },
      onError: (e) => toast.error(errorMessage(e)),
    });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) {
          setInvite(null);
          setQr(null);
        }
      }}
    >
      <DialogContent
        title={t.title}
        description={t.description(botUsername)}
      >
        <AnimatePresence mode="wait" initial={false}>
          {used ? (
            <motion.div
              key="done"
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              className="grid justify-items-center gap-3 py-6 text-center"
            >
              <span className="grid size-14 place-items-center rounded-full bg-green-soft text-green-text">
                <Check className="size-7" strokeWidth={2.5} />
              </span>
              <div className="font-display text-[24px] font-medium">{t.canUpload(status.data?.usedBy ?? null)}</div>
              <p className="max-w-[36ch] text-sm text-muted-foreground">{t.canUploadText(botUsername)}</p>
            </motion.div>
          ) : invite ? (
            <motion.div key="invite" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="grid gap-5 sm:grid-cols-[180px_1fr] sm:items-center">
              <div className="mx-auto grid size-[180px] place-items-center rounded-2xl border border-border bg-white p-2 shadow-soft">
                {qr ? (
                  // eslint-disable-next-line @next/next/no-img-element -- a data URL made in the browser
                  <img src={qr} alt={t.qrAlt} className="size-full" />
                ) : (
                  <Spinner />
                )}
              </div>
              <div className="grid gap-3">
                <div className="text-[13px] text-muted-foreground">{t.openOnPhone}</div>
                <button
                  type="button"
                  dir="ltr"
                  onClick={() => copyText(invite.link, t.inviteLink)}
                  className="focus-ring flex items-center gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2 text-start font-mono text-[12px] break-all hover:bg-muted"
                >
                  <span className="min-w-0 flex-1">{invite.link}</span>
                  <Copy className="size-3.5 shrink-0 text-muted-foreground" />
                </button>
                <div className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
                  <Spinner className="size-3.5" /> {t.waiting}
                </div>
              </div>
            </motion.div>
          ) : (
            <motion.div key="start" className="grid gap-3 rounded-xl border border-dashed border-border px-5 py-6 text-[13.5px] text-muted-foreground">
              <p>{t.intro}</p>
              <ul className="grid gap-1.5 ps-1">
                <li>{t.everyFile}</li>
                <li>{t.pack}</li>
              </ul>
            </motion.div>
          )}
        </AnimatePresence>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">{used ? t.close : t.cancel}</Button>
          </DialogClose>
          {!invite ? (
            <Button onClick={start} loading={create.isPending}>
              <UserPlus /> {t.create}
            </Button>
          ) : !used ? (
            <Button asChild variant="secondary">
              <a href={invite.link} target="_blank" rel="noreferrer">
                <ExternalLink /> {t.openTelegram}
              </a>
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The bot page's list of uploaders, with invite and remove. */
export function UploadersCell({ botId, botUsername, canManage }: { botId: string; botUsername: string; canManage: boolean }) {
  const { data: uploaders, isLoading } = useUploaders(botId);
  const client = useQueryClient();
  const lang = useLang();
  const t = COPY[lang];
  const [open, setOpen] = React.useState(false);
  const remove = useContentMutation<number, void>((userId) => api<void>(`/bots/${botId}/uploaders/${userId}`, { method: "DELETE" }));

  return (
    <section className="bg-background px-6 py-6 sm:px-7">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="font-mono text-xs tracking-wide text-subtle uppercase">{t.uploaders}</h2>
        {canManage && (
          <Button size="sm" variant="secondary" className="h-7 px-2.5 text-xs" onClick={() => setOpen(true)}>
            <UserPlus /> {t.invite}
          </Button>
        )}
      </div>
      {isLoading ? null : !uploaders?.length ? (
        <p className="text-[13px] leading-relaxed text-muted-foreground">{t.nobody(botUsername)}</p>
      ) : (
        <ul className="divide-y divide-border">
          {uploaders.map((u) => (
            <li key={u.userId} className="flex items-center gap-3 py-2.5">
              <Avatar name={u.name} size={28} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13.5px] font-medium">{u.name}</div>
                <div className="truncate text-[11.5px] text-muted-foreground">
                  <span dir="ltr" className="font-mono">
                    {u.username ? `@${u.username}` : `id ${u.userId}`}
                  </span>{" "}
                  · {t.since(relativeTime(u.addedAt, undefined, lang))}
                </div>
              </div>
              {canManage && (
                <Tooltip content={t.stop}>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t.remove(u.name)}
                    onClick={() =>
                      remove.mutate(u.userId, {
                        onSuccess: () => {
                          toast.success(t.removed(u.name));
                          client.invalidateQueries({ queryKey: ["bots", botId, "uploaders"] });
                        },
                      })
                    }
                  >
                    <X />
                  </Button>
                </Tooltip>
              )}
            </li>
          ))}
        </ul>
      )}
      <InviteDialog botId={botId} botUsername={botUsername} open={open} onOpenChange={setOpen} />
    </section>
  );
}
