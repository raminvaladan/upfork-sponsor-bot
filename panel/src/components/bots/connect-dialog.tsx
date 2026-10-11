"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Check, FlaskConical, KeyRound, Radio, Webhook } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { PasswordInput } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Spinner } from "@/components/ui/spinner";
import { api, ApiError, errorMessage } from "@/lib/api";
import { demoToken, isTokenShaped, useBotAction, useBots, type BotMode, type Inspected } from "@/lib/bots";
import { BotAvatar } from "./bot-avatar";

/** A disclosure with the monospace [+] / [−] marker. */
function Disclosure({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  return (
    <div className="border-y border-border">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="focus-ring flex w-full items-center justify-between py-3 text-start text-[13.5px] font-medium transition-colors hover:text-foreground"
      >
        {title}
        <span className="font-mono text-xs text-muted-foreground">{open ? "[−]" : "[+]"}</span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden"
          >
            <div className="pb-4">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function useDebounced<T>(value: T, ms: number) {
  const [debounced, setDebounced] = React.useState(value);
  React.useEffect(() => {
    const id = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return debounced;
}

export function ConnectBotDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const { data: list } = useBots();
  const webhookAvailable = list?.webhookAvailable ?? false;

  const [token, setToken] = React.useState("");
  const [mode, setMode] = React.useState<BotMode | null>(null);
  const chosenMode: BotMode = mode ?? (webhookAvailable ? "webhook" : "polling");
  const trimmed = token.trim();
  const debounced = useDebounced(trimmed, 350);
  const shaped = isTokenShaped(debounced);

  // Asks Telegram who the token belongs to as soon as it looks like one, so connecting is one click.
  const inspect = useQuery({
    queryKey: ["bots", "inspect", debounced],
    queryFn: ({ signal }) => api<Inspected>("/bots/inspect", { method: "POST", body: { token: debounced }, signal }),
    enabled: open && shaped,
    retry: false,
    staleTime: 60_000,
  });

  const connect = useBotAction<{ id: string }>(() =>
    api<{ id: string }>("/bots", { method: "POST", body: { token: trimmed, mode: chosenMode } }),
  );

  const reset = () => {
    setToken("");
    setMode(null);
    connect.reset();
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    connect.mutate(undefined, {
      onSuccess: ({ id }) => {
        toast.success(`@${inspect.data?.username ?? "bot"} is connected`, {
          description: chosenMode === "webhook" ? "Telegram now delivers its updates here." : "A worker is polling it now.",
        });
        onOpenChange(false);
        reset();
        router.push(`/bots/${id}`);
      },
      onError: (error) => {
        if (!(error instanceof ApiError && Object.keys(error.fields).length)) toast.error(errorMessage(error));
      },
    });
  };

  const typedButWrong = trimmed.length > 8 && !isTokenShaped(trimmed);
  const inspectError = inspect.error instanceof ApiError ? inspect.error.message : inspect.error ? errorMessage(inspect.error) : null;
  const fieldError =
    (connect.error instanceof ApiError ? connect.error.fields.token : undefined) ??
    (typedButWrong ? "That doesn't look like a bot token yet. It looks like 123456789:AAH…" : undefined) ??
    (shaped && debounced === trimmed ? (inspectError ?? undefined) : undefined);
  const modeError = connect.error instanceof ApiError ? connect.error.fields.mode : undefined;
  const ready = !!inspect.data && !inspect.data.alreadyConnected && debounced === trimmed;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) reset();
      }}
    >
      <DialogContent
        wide
        title="Connect a bot"
        description="Paste the token @BotFather gave you. It's stored encrypted and never shown again, apart from its last four characters."
      >
        <form onSubmit={submit} noValidate>
          {list?.fakeTelegram && (
            <div className="mb-5 flex items-start gap-3 rounded-xl border border-violet/20 bg-violet-soft px-3.5 py-3 text-[13px] text-violet-text">
              <FlaskConical className="mt-0.5 size-4 shrink-0" />
              <div className="flex-1">
                <span className="font-medium">This server uses a simulated Telegram.</span> Any token-shaped value
                connects a demo bot, and made-up visitors start it every few seconds.
              </div>
              <button
                type="button"
                className="focus-ring shrink-0 rounded-md font-medium underline underline-offset-4"
                onClick={() => setToken(demoToken())}
              >
                Use a demo token
              </button>
            </div>
          )}

          <Field label="Bot token" error={fieldError}>
            <PasswordInput
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Paste the token"
              autoComplete="off"
              spellCheck={false}
              leading={<KeyRound />}
              autoFocus
            />
          </Field>

          <div className="mt-3 min-h-[76px]">
            <AnimatePresence mode="wait" initial={false}>
              {inspect.isFetching && shaped ? (
                <motion.div
                  key="checking"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="flex h-[76px] items-center gap-3 rounded-xl border border-dashed border-border px-4 text-[13px] text-muted-foreground"
                >
                  <Spinner /> Asking Telegram who this is…
                </motion.div>
              ) : inspect.data && debounced === trimmed ? (
                <motion.div
                  key={inspect.data.telegramId}
                  initial={{ opacity: 0, y: 6, filter: "blur(3px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                  className="flex items-center gap-3.5 rounded-xl border border-border bg-card px-4 py-3 shadow-soft"
                >
                  <BotAvatar bot={{ id: "", name: inspect.data.name, username: inspect.data.username, hasPhoto: false }} size={44} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[15px] font-medium">{inspect.data.name}</div>
                    <div className="truncate font-mono text-[12.5px] text-muted-foreground">@{inspect.data.username}</div>
                  </div>
                  {inspect.data.alreadyConnected ? (
                    <Badge tone="amber" dot>
                      Already connected
                    </Badge>
                  ) : (
                    <Badge tone="green">
                      <Check /> Ready
                    </Badge>
                  )}
                </motion.div>
              ) : (
                <motion.div
                  key="empty"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="grid h-[76px] place-items-center rounded-xl border border-dashed border-border text-[13px] text-subtle"
                >
                  The bot appears here once the token checks out.
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div className="mt-6 grid gap-2">
            <div className="text-[13px] font-medium">How Telegram reaches it</div>
            <Segmented<BotMode>
              label="How Telegram reaches the bot"
              value={chosenMode}
              onChange={(m) => setMode(m)}
              options={[
                { value: "webhook", label: "Webhook", icon: <Webhook /> },
                { value: "polling", label: "Long polling", icon: <Radio /> },
              ]}
            />
            <p className="text-[12.5px] leading-relaxed text-muted-foreground">
              {chosenMode === "webhook"
                ? "Telegram pushes each update to this panel the moment it happens. Best for busy bots."
                : "A worker asks Telegram for updates all the time. Works anywhere, without a public address."}
            </p>
            {chosenMode === "webhook" && !webhookAvailable && (
              <p className="flex items-start gap-2 text-[12.5px] text-amber-text">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                This server has no public HTTPS address set (PublicUrl), so Telegram can’t reach a webhook here. Use long
                polling.
              </p>
            )}
            {modeError && <p className="text-[12.5px] text-rose-text">{modeError}</p>}
          </div>

          <div className="mt-6">
            <Disclosure title="Where do I get a token?">
              <ol className="grid gap-2.5 text-[13.5px] text-muted-foreground">
                {[
                  <>Open <span className="font-medium text-foreground">@BotFather</span> in Telegram.</>,
                  <>Send <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[12px] text-foreground">/newbot</code>, then pick a name and a username that ends in “bot”.</>,
                  <>Copy the token it replies with and paste it above. For a bot you already have, send <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[12px] text-foreground">/token</code>.</>,
                ].map((step, i) => (
                  <li key={i} className="flex gap-3">
                    <span className="grid size-5 shrink-0 place-items-center rounded-full bg-muted font-mono text-[11px] text-foreground">{i + 1}</span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </Disclosure>
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!ready} loading={connect.isPending}>
              {inspect.data && !inspect.data.alreadyConnected ? `Connect @${inspect.data.username}` : "Connect"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
