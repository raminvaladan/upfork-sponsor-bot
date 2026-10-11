"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Check, FlaskConical, KeyRound, Radio, Webhook } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { useLang } from "@/components/i18n/lang-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { PasswordInput } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Spinner } from "@/components/ui/spinner";
import { api, ApiError, errorMessage } from "@/lib/api";
import { count } from "@/lib/format";
import { botLangName, demoToken, isTokenShaped, modeLabel, useBotAction, useBots, type BotMode, type Inspected } from "@/lib/bots";
import { LANGS, ltr, type Copy, type Lang } from "@/lib/i18n";
import { BotAvatar } from "./bot-avatar";

const COPY: Copy<{
  connected: (username: string) => string;
  webhookNow: string;
  pollingNow: string;
  notAToken: string;
  title: string;
  description: string;
  simulated: string;
  simulatedText: string;
  demoToken: string;
  token: string;
  paste: string;
  asking: string;
  already: string;
  ready: string;
  appears: string;
  reach: string;
  webhookText: string;
  pollingText: string;
  noPublicUrl: string;
  speaks: string;
  speaksText: (language: string) => string;
  where: string;
  steps: [React.ReactNode, React.ReactNode, React.ReactNode];
  cancel: string;
  connect: (username: string | null) => string;
}> = {
  en: {
    connected: (username) => `@${username} is connected`,
    webhookNow: "Telegram now delivers its updates here.",
    pollingNow: "A worker is polling it now.",
    notAToken: "That doesn't look like a bot token yet. It looks like 123456789:AAH…",
    title: "Connect a bot",
    description: "Paste the token @BotFather gave you. It's stored encrypted and never shown again, apart from its last four characters.",
    simulated: "This server uses a simulated Telegram.",
    simulatedText: "Any token-shaped value connects a demo bot, and made-up visitors start it every few seconds.",
    demoToken: "Use a demo token",
    token: "Bot token",
    paste: "Paste the token",
    asking: "Asking Telegram who this is…",
    already: "Already connected",
    ready: "Ready",
    appears: "The bot appears here once the token checks out.",
    reach: "How Telegram reaches it",
    webhookText: "Telegram pushes each update to this panel the moment it happens. Best for busy bots.",
    pollingText: "A worker asks Telegram for updates all the time. Works anywhere, without a public address.",
    noPublicUrl:
      "This server has no public HTTPS address set (PublicUrl), so Telegram can’t reach a webhook here. Use long polling.",
    speaks: "The bot’s language",
    speaksText: (language) =>
      `It greets people, asks and answers in ${language}, with dates and its menu to match. It follows the panel when you switch the panel’s language, and can be changed on the bot’s page; texts you rewrite stay yours.`,
    where: "Where do I get a token?",
    steps: [
      <>
        Open <span className="font-medium text-foreground">@BotFather</span> in Telegram.
      </>,
      <>
        Send <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[12px] text-foreground">/newbot</code>, then pick a name and a
        username that ends in “bot”.
      </>,
      <>
        Copy the token it replies with and paste it above. For a bot you already have, send{" "}
        <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[12px] text-foreground">/token</code>.
      </>,
    ],
    cancel: "Cancel",
    connect: (username) => (username ? `Connect @${username}` : "Connect"),
  },
  fa: {
    connected: (username) => `${ltr(`@${username}`)} وصل شد`,
    webhookNow: "حالا تلگرام به‌روزرسانی‌هایش را اینجا تحویل می‌دهد.",
    pollingNow: "حالا یک ورکر آن را پولینگ می‌کند.",
    notAToken: `این هنوز شبیه توکن ربات نیست. توکن این شکلی است: ${ltr("123456789:AAH…")}`,
    title: "اتصال ربات",
    description: `توکنی را که ${ltr("@BotFather")} به شما داده بچسبانید. رمزنگاری‌شده ذخیره می‌شود و جز چهار نویسهٔ آخرش دیگر نمایش داده نمی‌شود.`,
    simulated: "این سرور از تلگرام شبیه‌سازی‌شده استفاده می‌کند.",
    simulatedText: "هر مقداری که شکل توکن داشته باشد یک ربات نمایشی وصل می‌کند و بازدیدکننده‌های ساختگی هر چند ثانیه استارتش می‌کنند.",
    demoToken: "استفاده از توکن نمایشی",
    token: "توکن ربات",
    paste: "توکن را بچسبانید",
    asking: "در حال پرسیدن از تلگرام که این کیست…",
    already: "قبلاً وصل شده",
    ready: "آماده",
    appears: "وقتی توکن تأیید شد، ربات اینجا نمایش داده می‌شود.",
    reach: "تلگرام چطور به آن می‌رسد",
    webhookText: "تلگرام هر به‌روزرسانی را همان لحظه به این پنل می‌فرستد. برای ربات‌های پرکار بهترین است.",
    pollingText: "یک ورکر مدام از تلگرام به‌روزرسانی می‌گیرد. همه‌جا کار می‌کند، بدون نشانی عمومی.",
    noPublicUrl: `این سرور نشانی HTTPS عمومی ندارد (${ltr("PublicUrl")})، پس تلگرام اینجا به وب‌هوک نمی‌رسد. از لانگ‌پولینگ استفاده کنید.`,
    speaks: "زبان ربات",
    speaksText: (language) =>
      `ربات به ${language} خوش‌آمد می‌گوید، می‌پرسد و جواب می‌دهد، و تاریخ‌ها و منویش هم به همین زبان است. با عوض کردن زبان پنل همراهش عوض می‌شود، و در صفحهٔ ربات هم قابل تغییر است؛ متن‌هایی که خودتان بنویسید همان‌طور می‌مانند.`,
    where: "توکن را از کجا بگیرم؟",
    steps: [
      <>
        در تلگرام <span dir="ltr" className="font-medium text-foreground">@BotFather</span> را باز کنید.
      </>,
      <>
        <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[12px] text-foreground">/newbot</code> را بفرستید، بعد یک نام و
        یک یوزرنیم که به «bot» ختم شود انتخاب کنید.
      </>,
      <>
        توکنی را که جواب می‌دهد کپی کنید و بالا بچسبانید. برای رباتی که از قبل دارید،{" "}
        <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[12px] text-foreground">/token</code> را بفرستید.
      </>,
    ],
    cancel: "انصراف",
    connect: (username) => (username ? `اتصال ${ltr(`@${username}`)}` : "اتصال"),
  },
};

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
  const lang = useLang();
  const t = COPY[lang];
  const webhookAvailable = list?.webhookAvailable ?? false;

  const [token, setToken] = React.useState("");
  const [mode, setMode] = React.useState<BotMode | null>(null);
  const chosenMode: BotMode = mode ?? (webhookAvailable ? "webhook" : "polling");
  // The bot speaks the panel's language unless picked otherwise.
  const [botLang, setBotLang] = React.useState<Lang | null>(null);
  const chosenLang: Lang = botLang ?? lang;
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
    api<{ id: string }>("/bots", { method: "POST", body: { token: trimmed, mode: chosenMode, language: chosenLang } }),
  );

  const reset = () => {
    setToken("");
    setMode(null);
    setBotLang(null);
    connect.reset();
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    connect.mutate(undefined, {
      onSuccess: ({ id }) => {
        toast.success(t.connected(inspect.data?.username ?? "bot"), {
          description: chosenMode === "webhook" ? t.webhookNow : t.pollingNow,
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
    (typedButWrong ? t.notAToken : undefined) ??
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
        title={t.title}
        description={t.description}
      >
        <form onSubmit={submit} noValidate>
          {list?.fakeTelegram && (
            <div className="mb-5 flex items-start gap-3 rounded-xl border border-violet/20 bg-violet-soft px-3.5 py-3 text-[13px] text-violet-text">
              <FlaskConical className="mt-0.5 size-4 shrink-0" />
              <div className="flex-1">
                <span className="font-medium">{t.simulated}</span> {t.simulatedText}
              </div>
              <button
                type="button"
                className="focus-ring shrink-0 rounded-md font-medium underline underline-offset-4"
                onClick={() => setToken(demoToken())}
              >
                {t.demoToken}
              </button>
            </div>
          )}

          <Field label={t.token} error={fieldError}>
            <PasswordInput
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder={t.paste}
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
                  <Spinner /> {t.asking}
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
                    <div dir="ltr" className="truncate text-start font-mono text-[12.5px] text-muted-foreground rtl:text-end">
                      @{inspect.data.username}
                    </div>
                  </div>
                  {inspect.data.alreadyConnected ? (
                    <Badge tone="amber" dot>
                      {t.already}
                    </Badge>
                  ) : (
                    <Badge tone="green">
                      <Check /> {t.ready}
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
                  {t.appears}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div className="mt-6 grid gap-2">
            <div className="text-[13px] font-medium">{t.reach}</div>
            <Segmented<BotMode>
              label={t.reach}
              value={chosenMode}
              onChange={(m) => setMode(m)}
              options={[
                { value: "webhook", label: modeLabel("webhook", lang), icon: <Webhook /> },
                { value: "polling", label: modeLabel("polling", lang), icon: <Radio /> },
              ]}
            />
            <p className="text-[12.5px] leading-relaxed text-muted-foreground">{chosenMode === "webhook" ? t.webhookText : t.pollingText}</p>
            {chosenMode === "webhook" && !webhookAvailable && (
              <p className="flex items-start gap-2 text-[12.5px] text-amber-text">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                {t.noPublicUrl}
              </p>
            )}
            {modeError && <p className="text-[12.5px] text-rose-text">{modeError}</p>}
          </div>

          <div className="mt-6 grid gap-2">
            <div className="text-[13px] font-medium">{t.speaks}</div>
            <Segmented<Lang>
              label={t.speaks}
              value={chosenLang}
              onChange={(l) => setBotLang(l)}
              options={LANGS.map((value) => ({ value, label: <span lang={value}>{botLangName(value, value)}</span> }))}
            />
            <p className="text-[12.5px] leading-relaxed text-muted-foreground">{t.speaksText(botLangName(chosenLang, lang))}</p>
          </div>

          <div className="mt-6">
            <Disclosure title={t.where}>
              <ol className="grid gap-2.5 text-[13.5px] text-muted-foreground">
                {t.steps.map((step, i) => (
                  <li key={i} className="flex gap-3">
                    <span className="grid size-5 shrink-0 place-items-center rounded-full bg-muted font-mono text-[11px] text-foreground">
                      {count(i + 1, lang)}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </Disclosure>
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              {t.cancel}
            </Button>
            <Button type="submit" disabled={!ready} loading={connect.isPending}>
              {t.connect(inspect.data && !inspect.data.alreadyConnected ? inspect.data.username : null)}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
