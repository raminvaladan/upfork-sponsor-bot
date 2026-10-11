"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, ExternalLink, UserPlus, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import QRCode from "qrcode";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/data";
import { Dialog, DialogClose, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip } from "@/components/ui/tooltip";
import { api, errorMessage } from "@/lib/api";
import { useContentMutation, useUploaders } from "@/lib/content";
import { relativeTime } from "@/lib/format";

interface Invite {
  code: string;
  link: string;
  expiresAt: string;
}

function copy(text: string, what: string) {
  navigator.clipboard.writeText(text).then(
    () => toast.success(`${what} copied`),
    () => toast.error("Couldn't copy; select it and copy by hand."),
  );
}

/**
 * A one-time link that makes whoever opens it an uploader of the bot. Shown as a QR code too, for opening it on a
 * phone. The dialog notices by itself when the link was used.
 */
export function InviteDialog({ botId, botUsername, open, onOpenChange }: { botId: string; botUsername: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const client = useQueryClient();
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
        title="Invite an uploader"
        description={`Whoever opens this link in Telegram can upload content to @${botUsername} by sending it files. It works once, for 30 minutes.`}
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
              <div className="font-display text-[24px] font-medium">{status.data?.usedBy ?? "Someone"} can upload now</div>
              <p className="max-w-[36ch] text-sm text-muted-foreground">
                Anything they send @{botUsername} becomes content with its own link, and shows up in the library.
              </p>
            </motion.div>
          ) : invite ? (
            <motion.div key="invite" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="grid gap-5 sm:grid-cols-[180px_1fr] sm:items-center">
              <div className="mx-auto grid size-[180px] place-items-center rounded-2xl border border-border bg-white p-2 shadow-soft">
                {qr ? (
                  // eslint-disable-next-line @next/next/no-img-element -- a data URL made in the browser
                  <img src={qr} alt="QR code of the invite link" className="size-full" />
                ) : (
                  <Spinner />
                )}
              </div>
              <div className="grid gap-3">
                <div className="text-[13px] text-muted-foreground">Open it on the phone that will upload, or scan it.</div>
                <button
                  type="button"
                  onClick={() => copy(invite.link, "Invite link")}
                  className="focus-ring flex items-center gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2 text-start font-mono text-[12px] break-all hover:bg-muted"
                >
                  <span className="min-w-0 flex-1">{invite.link}</span>
                  <Copy className="size-3.5 shrink-0 text-muted-foreground" />
                </button>
                <div className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
                  <Spinner className="size-3.5" /> Waiting for someone to open it…
                </div>
              </div>
            </motion.div>
          ) : (
            <motion.div key="start" className="grid gap-3 rounded-xl border border-dashed border-border px-5 py-6 text-[13.5px] text-muted-foreground">
              <p>Send the link to yourself or to whoever posts in your channels. Once they open it and tap Start:</p>
              <ul className="grid gap-1.5 ps-1">
                <li>· every file, photo, video or album they send the bot gets a link;</li>
                <li>· /pack bundles several files (or text) under one link.</li>
              </ul>
            </motion.div>
          )}
        </AnimatePresence>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">{used ? "Close" : "Cancel"}</Button>
          </DialogClose>
          {!invite ? (
            <Button onClick={start} loading={create.isPending}>
              <UserPlus /> Create the invite link
            </Button>
          ) : !used ? (
            <Button asChild variant="secondary">
              <a href={invite.link} target="_blank" rel="noreferrer">
                <ExternalLink /> Open in Telegram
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
  const [open, setOpen] = React.useState(false);
  const remove = useContentMutation<number, void>((userId) => api<void>(`/bots/${botId}/uploaders/${userId}`, { method: "DELETE" }));

  return (
    <section className="bg-background px-6 py-6 sm:px-7">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="font-mono text-xs tracking-wide text-subtle uppercase">Uploaders</h2>
        {canManage && (
          <Button size="sm" variant="secondary" className="h-7 px-2.5 text-xs" onClick={() => setOpen(true)}>
            <UserPlus /> Invite
          </Button>
        )}
      </div>
      {isLoading ? null : !uploaders?.length ? (
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          Nobody can upload yet. Invite yourself: open the invite link in Telegram, then send @{botUsername} a file.
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {uploaders.map((u) => (
            <li key={u.userId} className="flex items-center gap-3 py-2.5">
              <Avatar name={u.name} size={28} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13.5px] font-medium">{u.name}</div>
                <div className="truncate font-mono text-[11.5px] text-muted-foreground">
                  {u.username ? `@${u.username}` : `id ${u.userId}`} · since {relativeTime(u.addedAt)}
                </div>
              </div>
              {canManage && (
                <Tooltip content="Stop them uploading">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remove ${u.name}`}
                    onClick={() =>
                      remove.mutate(u.userId, {
                        onSuccess: () => {
                          toast.success(`${u.name} can't upload any more`);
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
