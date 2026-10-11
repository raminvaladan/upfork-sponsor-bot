"use client";

import { useMutation } from "@tanstack/react-query";
import { AlertTriangle, Check, Copy, Database, Download, KeyRound, LogOut, Monitor, ShieldCheck, Smartphone } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { useLang } from "@/components/i18n/lang-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, PasswordInput } from "@/components/ui/input";
import { IconTile } from "@/components/ui/marks";
import { Qr } from "@/components/ui/qr";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/toggle";
import { deviceName, useEndSession, useSessions, useTwoStep, useTwoStepRefresh } from "@/lib/account";
import { api, ApiError, errorMessage } from "@/lib/api";
import { relativeTime } from "@/lib/format";
import { type Copy as Words, type Lang } from "@/lib/i18n";
import { useBackupStatus } from "@/lib/team";
import { dateTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { Panel } from "./panel";

type Mono = (text: string) => React.ReactNode;

const COPY: Words<{
  copied: (what: string) => string;
  cantCopy: string;
  codes: {
    intro: string;
    file: (codes: string[]) => string;
    what: string;
    copy: string;
    download: string;
    saved: string;
    done: string;
  };
  on: {
    saveTitle: string;
    title: string;
    isOn: string;
    scan: string;
    start: string;
    toast: string;
    qrLabel: string;
    cantScan: string;
    key: string;
    timeBased: string;
    code: string;
    cancel: string;
    turnOn: string;
    password: string;
    continue: string;
  };
  manage: {
    newTitle: string;
    offTitle: string;
    codesTitle: string;
    oldGone: string;
    offText: string;
    codesText: string;
    offToast: string;
    codeOrRecovery: string;
    turnOff: string;
    makeCodes: string;
  };
  twoStep: {
    title: string;
    description: string;
    on: string;
    off: string;
    fromApp: string;
    onSince: (when: string) => string;
    left: (n: number) => string;
    onlyPassword: string;
    anyApp: string;
    newCodes: string;
    turnOff: string;
    turnOn: string;
  };
  sessions: {
    title: string;
    description: string;
    onlyHere: string;
    others: (n: number) => string;
    signedOutElsewhere: string;
    signOutElsewhere: string;
    thisBrowser: string;
    unknownAddress: string;
    active: string;
    signedIn: string;
    endsOnClose: string;
    signedOutThat: string;
    signOut: string;
  };
  backups: {
    title: string;
    description: string;
    notRunning: string;
    failed: string;
    late: string;
    upToDate: string;
    restoring: string;
    noneYet: string;
    howTo: (mono: Mono) => React.ReactNode;
    last: (when: string) => string;
    schedule: (when: string, time: string, kept: number, daily: number, weekly: number) => string;
    tooOld: string;
    lastFailed: (when: string) => string;
    seeLog: string;
  };
}> = {
  en: {
    copied: (what) => `${what} copied`,
    cantCopy: "Couldn’t copy. Select the text and copy it yourself.",
    codes: {
      intro: "If you lose your phone, each of these signs you in once instead of a code from the app. Keep them somewhere safe, away from this computer. They won’t be shown again.",
      file: (codes) => `Sponsor Bot recovery codes\nEach works once, in place of a code from the app.\n\n${codes.join("\n")}\n`,
      what: "Codes",
      copy: "Copy",
      download: "Download",
      saved: "I’ve saved these codes",
      done: "Done",
    },
    on: {
      saveTitle: "Save your recovery codes",
      title: "Turn on two-step sign-in",
      isOn: "Two-step sign-in is on. Every other browser was signed out.",
      scan: "Scan the code with an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password…), then enter the code it shows.",
      start: "Signing in will ask for a code from your phone as well as your password. Enter your password to start.",
      toast: "Two-step sign-in is on",
      qrLabel: "Key for your authenticator app",
      cantScan: "Can’t scan it? Add an account by hand with this key:",
      key: "Key",
      timeBased: "Time-based, 6 digits, every 30 seconds.",
      code: "Code from the app",
      cancel: "Cancel",
      turnOn: "Turn on",
      password: "Your password",
      continue: "Continue",
    },
    manage: {
      newTitle: "Your new recovery codes",
      offTitle: "Turn off two-step sign-in",
      codesTitle: "New recovery codes",
      oldGone: "The old ones no longer work.",
      offText: "Signing in will ask for your password only. Confirm with your password and a code from the app (or a recovery code).",
      codesText: "Ten new codes replace the ones you have now, used or not. Enter your password to make them.",
      offToast: "Two-step sign-in is off",
      codeOrRecovery: "Code from the app, or a recovery code",
      turnOff: "Turn off",
      makeCodes: "Make new codes",
    },
    twoStep: {
      title: "Two-step sign-in",
      description: "A code from your phone as well as your password, so a stolen password alone can’t get in.",
      on: "On",
      off: "Off",
      fromApp: "Codes from your authenticator app",
      onSince: (when) => `On since ${when}`,
      left: (n) => (n === 1 ? "1 recovery code left" : `${n} recovery codes left`),
      onlyPassword: "Only your password protects this account",
      anyApp: "Any authenticator app works: Google Authenticator, Microsoft Authenticator, 1Password and the like.",
      newCodes: "New recovery codes",
      turnOff: "Turn off",
      turnOn: "Turn on",
    },
    sessions: {
      title: "Sessions",
      description: "Every browser signed in to your account. Sign out any you don’t recognise.",
      onlyHere: "You’re signed in only here.",
      others: (n) => (n === 1 ? "Signed in on 1 other browser." : `Signed in on ${n} other browsers.`),
      signedOutElsewhere: "Signed out everywhere else",
      signOutElsewhere: "Sign out everywhere else",
      thisBrowser: "This browser",
      unknownAddress: "unknown address",
      active: "active",
      signedIn: "signed in",
      endsOnClose: " · ends when the browser closes",
      signedOutThat: "Signed out that browser",
      signOut: "Sign out",
    },
    backups: {
      title: "Backups",
      description: "Every night the server saves the database and the key ring that unlocks its secrets, and keeps the last few.",
      notRunning: "Not running",
      failed: "Last one failed",
      late: "Late",
      upToDate: "Up to date",
      restoring: "Restoring, and copying backups off the server:",
      noneYet: "No backup has run yet",
      howTo: (mono) => (
        <>
          The {mono("backup")} service of the Docker setup makes them. Start it with {mono("docker compose up -d")}, or make one now with{" "}
          {mono("docker compose run --rm backup once")}.
        </>
      ),
      last: (when) => `Last backup ${when}`,
      schedule: (when, time, kept, daily, weekly) => `${when} · every day at ${time} UTC · ${kept} kept (${daily} daily, ${weekly} weekly)`,
      tooOld: "More than a day old: check that the backup service is running.",
      lastFailed: (when) => `The last backup failed ${when}`,
      seeLog: "See the backup service’s log",
    },
  },
  fa: {
    copied: (what) => `${what} کپی شد`,
    cantCopy: "کپی نشد. متن را انتخاب کنید و خودتان کپی کنید.",
    codes: {
      intro: "اگر گوشی‌تان را گم کنید، هر کدام از این‌ها یک بار، به جای کد اپ، شما را وارد می‌کند. جایی امن و دور از این کامپیوتر نگهشان دارید. دوباره نشان داده نمی‌شوند.",
      file: (codes) => `کدهای بازیابی Sponsor Bot\nهر کدام یک بار، به جای کد اپ، کار می‌کند.\n\n${codes.join("\n")}\n`,
      what: "کدها",
      copy: "کپی",
      download: "دانلود",
      saved: "این کدها را ذخیره کردم",
      done: "تمام",
    },
    on: {
      saveTitle: "کدهای بازیابی‌تان را ذخیره کنید",
      title: "روشن کردن ورود دومرحله‌ای",
      isOn: "ورود دومرحله‌ای روشن شد. همهٔ مرورگرهای دیگر خارج شدند.",
      scan: "کد را با یک اپ احراز هویت (Google Authenticator، Microsoft Authenticator، 1Password و…) اسکن کنید و کدی را که نشان می‌دهد وارد کنید.",
      start: "ورود، علاوه بر رمز عبور، کدی از گوشی‌تان هم می‌خواهد. برای شروع رمز عبورتان را وارد کنید.",
      toast: "ورود دومرحله‌ای روشن شد",
      qrLabel: "کلید برای اپ احراز هویت",
      cantScan: "اسکن نمی‌شود؟ با این کلید یک حساب را دستی اضافه کنید:",
      key: "کلید",
      timeBased: "زمان‌محور، 6 رقم، هر 30 ثانیه.",
      code: "کد اپ",
      cancel: "انصراف",
      turnOn: "روشن کن",
      password: "رمز عبور شما",
      continue: "ادامه",
    },
    manage: {
      newTitle: "کدهای بازیابی تازهٔ شما",
      offTitle: "خاموش کردن ورود دومرحله‌ای",
      codesTitle: "کدهای بازیابی تازه",
      oldGone: "کدهای قبلی دیگر کار نمی‌کنند.",
      offText: "ورود فقط رمز عبورتان را می‌خواهد. با رمز عبور و کدی از اپ (یا یک کد بازیابی) تأیید کنید.",
      codesText: "ده کد تازه جای کدهای فعلی‌تان را می‌گیرند، چه استفاده شده باشند چه نه. برای ساختنشان رمز عبورتان را وارد کنید.",
      offToast: "ورود دومرحله‌ای خاموش شد",
      codeOrRecovery: "کد اپ، یا یک کد بازیابی",
      turnOff: "خاموش کن",
      makeCodes: "ساخت کدهای تازه",
    },
    twoStep: {
      title: "ورود دومرحله‌ای",
      description: "کدی از گوشی‌تان علاوه بر رمز عبور، تا رمز دزدیده‌شده به‌تنهایی نتواند وارد شود.",
      on: "روشن",
      off: "خاموش",
      fromApp: "کدها از اپ احراز هویت شما",
      onSince: (when) => `روشن از ${when}`,
      left: (n) => `${n} کد بازیابی مانده`,
      onlyPassword: "فقط رمز عبور از این حساب محافظت می‌کند",
      anyApp: "هر اپ احراز هویتی کار می‌کند: Google Authenticator، Microsoft Authenticator، 1Password و مانند این‌ها.",
      newCodes: "کدهای بازیابی تازه",
      turnOff: "خاموش کردن",
      turnOn: "روشن کردن",
    },
    sessions: {
      title: "نشست‌ها",
      description: "همهٔ مرورگرهایی که با حساب شما وارد شده‌اند. از هر کدام که نمی‌شناسید خارج شوید.",
      onlyHere: "فقط اینجا وارد شده‌اید.",
      others: (n) => `در ${n} مرورگر دیگر هم وارد شده‌اید.`,
      signedOutElsewhere: "از همه‌جای دیگر خارج شدید",
      signOutElsewhere: "خروج از همه‌جای دیگر",
      thisBrowser: "همین مرورگر",
      unknownAddress: "آدرس ناشناس",
      active: "فعال",
      signedIn: "ورود",
      endsOnClose: " · با بستن مرورگر تمام می‌شود",
      signedOutThat: "آن مرورگر خارج شد",
      signOut: "خروج",
    },
    backups: {
      title: "پشتیبان‌ها",
      description: "سرور هر شب دیتابیس و حلقهٔ کلیدهایی را که رازهایش را باز می‌کند ذخیره می‌کند و چند نسخهٔ آخر را نگه می‌دارد.",
      notRunning: "اجرا نمی‌شود",
      failed: "آخرین ناموفق بود",
      late: "عقب افتاده",
      upToDate: "به‌روز",
      restoring: "بازگردانی، و کپی کردن پشتیبان‌ها بیرون از سرور:",
      noneYet: "هنوز هیچ پشتیبانی گرفته نشده",
      howTo: (mono) => (
        <>
          سرویس {mono("backup")} در راه‌اندازی Docker آن‌ها را می‌سازد. با {mono("docker compose up -d")} راه‌اندازی‌اش کنید، یا همین حالا با{" "}
          {mono("docker compose run --rm backup once")} یکی بسازید.
        </>
      ),
      last: (when) => `آخرین پشتیبان ${when}`,
      schedule: (when, time, kept, daily, weekly) => `${when} · هر روز ساعت ${time} UTC · ${kept} نسخه نگه‌داشته (${daily} روزانه، ${weekly} هفتگی)`,
      tooOld: "بیش از یک روز گذشته: بررسی کنید سرویس backup در حال اجرا باشد.",
      lastFailed: (when) => `آخرین پشتیبان ${when} ناموفق بود`,
      seeLog: "لاگ سرویس backup را ببینید",
    },
  },
};

function fieldsOf(error: unknown) {
  return error instanceof ApiError ? error.fields : {};
}

function bannerOf(error: unknown) {
  return error && !(error instanceof ApiError && error.code === "invalid") ? errorMessage(error) : null;
}

function ErrorLine({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="mt-4 flex items-start gap-2 text-[13px] text-rose-text">
      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> {message}
    </p>
  );
}

function copy(text: string, what: string, lang: Lang) {
  navigator.clipboard.writeText(text).then(
    () => toast.success(COPY[lang].copied(what)),
    () => toast.error(COPY[lang].cantCopy),
  );
}

/** The key, in groups of four, for typing into an app by hand. */
function grouped(key: string) {
  return key.match(/.{1,4}/g)?.join(" ") ?? key;
}

/** Ten codes, each good once, shown this one time: copy, download, and say they're saved. */
function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const lang = useLang();
  const t = COPY[lang].codes;
  const [saved, setSaved] = React.useState(false);
  const text = t.file(codes);
  return (
    <>
      <p className="text-[13.5px] leading-relaxed text-muted-foreground">{t.intro}</p>
      <ol className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 rounded-xl border border-border bg-muted/40 px-5 py-4">
        {codes.map((code) => (
          <li key={code} dir="ltr" className="text-start font-mono text-[14px] tracking-wide">
            {code}
          </li>
        ))}
      </ol>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={() => copy(codes.join("\n"), t.what, lang)}>
          <Copy /> {t.copy}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
            const a = document.createElement("a");
            a.href = url;
            a.download = "sponsor-bot-recovery-codes.txt";
            a.click();
            URL.revokeObjectURL(url);
          }}
        >
          <Download /> {t.download}
        </Button>
      </div>
      <label className="mt-5 flex cursor-pointer items-center gap-2.5 text-[13.5px] select-none">
        <Checkbox checked={saved} onCheckedChange={(v) => setSaved(v === true)} />
        {t.saved}
      </label>
      <DialogFooter>
        <Button onClick={onDone} disabled={!saved}>
          {t.done}
        </Button>
      </DialogFooter>
    </>
  );
}

/** Turning two-step sign-in on: the password, then the key to scan and a first code, then the recovery codes. */
function TurnOnDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const lang = useLang();
  const t = COPY[lang].on;
  const refresh = useTwoStepRefresh();
  const [password, setPassword] = React.useState("");
  const [code, setCode] = React.useState("");
  const [setup, setSetup] = React.useState<{ key: string; uri: string } | null>(null);
  const [codes, setCodes] = React.useState<string[] | null>(null);

  const start = useMutation({
    mutationFn: () => api<{ key: string; uri: string }>("/account/two-step/setup", { method: "POST", body: { password } }),
    onSuccess: (next) => {
      setSetup(next);
      setPassword("");
    },
  });
  const enable = useMutation({
    mutationFn: () => api<{ codes: string[] }>("/account/two-step/enable", { method: "POST", body: { code } }),
    onSuccess: (next) => {
      setCodes(next.codes);
      refresh();
    },
  });

  const close = () => {
    onOpenChange(false);
    // Start clean next time, once the dialog has gone.
    setTimeout(() => {
      setPassword("");
      setCode("");
      setSetup(null);
      setCodes(null);
      start.reset();
      enable.reset();
    }, 200);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : codes ? undefined : close())}>
      <DialogContent title={codes ? t.saveTitle : t.title} description={codes ? t.isOn : setup ? t.scan : t.start}>
        {codes ? (
          <RecoveryCodes
            codes={codes}
            onDone={() => {
              toast.success(t.toast);
              close();
            }}
          />
        ) : setup ? (
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              enable.mutate();
            }}
          >
            <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
              <Qr value={setup.uri} size={168} className="shrink-0 border border-border" label={t.qrLabel} />
              <div className="min-w-0 text-[13px] text-muted-foreground">
                {t.cantScan}
                <button
                  type="button"
                  onClick={() => copy(setup.key, t.key, lang)}
                  className="focus-ring mt-2 flex w-full items-start gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-start font-mono text-[12.5px] break-all text-foreground hover:border-border-strong"
                >
                  <span dir="ltr" className="flex-1 text-start">
                    {grouped(setup.key)}
                  </span>
                  <Copy className="mt-0.5 size-3.5 shrink-0 text-subtle" />
                </button>
                <span className="mt-2 block text-[12px] text-subtle">{t.timeBased}</span>
              </div>
            </div>
            <Field label={t.code} error={fieldsOf(enable.error).code} className="mt-5">
              <Input
                dir="ltr"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="123 456"
                maxLength={9}
                className="font-mono tracking-[0.2em]"
                autoFocus
              />
            </Field>
            <ErrorLine message={bannerOf(enable.error)} />
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={close}>
                {t.cancel}
              </Button>
              <Button type="submit" loading={enable.isPending} disabled={!code.trim()}>
                {t.turnOn}
              </Button>
            </DialogFooter>
          </form>
        ) : (
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              start.mutate();
            }}
          >
            <Field label={t.password} error={fieldsOf(start.error).password}>
              <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" autoFocus />
            </Field>
            <ErrorLine message={bannerOf(start.error)} />
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={close}>
                {t.cancel}
              </Button>
              <Button type="submit" loading={start.isPending} disabled={!password}>
                {t.continue}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** New recovery codes (the old ones stop working), or turning two-step sign-in off. */
function ManageDialog({ mode, onClose }: { mode: "codes" | "off" | null; onClose: () => void }) {
  const lang = useLang();
  const t = COPY[lang].manage;
  const on = COPY[lang].on;
  const refresh = useTwoStepRefresh();
  const [password, setPassword] = React.useState("");
  const [code, setCode] = React.useState("");
  const [codes, setCodes] = React.useState<string[] | null>(null);
  const run = useMutation({
    mutationFn: () =>
      mode === "off"
        ? api<void>("/account/two-step/disable", { method: "POST", body: { password, code } }).then(() => null)
        : api<{ codes: string[] }>("/account/two-step/recovery-codes", { method: "POST", body: { password } }).then((r) => r.codes),
    onSuccess: (next) => {
      refresh();
      if (next) setCodes(next);
      else {
        toast.success(t.offToast);
        close();
      }
    },
  });
  const close = () => {
    onClose();
    setTimeout(() => {
      setPassword("");
      setCode("");
      setCodes(null);
      run.reset();
    }, 200);
  };
  const fields = fieldsOf(run.error);

  return (
    <Dialog open={mode !== null} onOpenChange={(open) => !open && !codes && close()}>
      <DialogContent
        title={codes ? t.newTitle : mode === "off" ? t.offTitle : t.codesTitle}
        description={codes ? t.oldGone : mode === "off" ? t.offText : t.codesText}
      >
        {codes ? (
          <RecoveryCodes codes={codes} onDone={close} />
        ) : (
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              run.mutate();
            }}
          >
            <div className="grid gap-4">
              <Field label={on.password} error={fields.password}>
                <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" autoFocus />
              </Field>
              {mode === "off" && (
                <Field label={t.codeOrRecovery} error={fields.code}>
                  <Input dir="ltr" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" className="font-mono tracking-[0.15em]" maxLength={24} />
                </Field>
              )}
            </div>
            <ErrorLine message={bannerOf(run.error)} />
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={close}>
                {on.cancel}
              </Button>
              <Button type="submit" variant={mode === "off" ? "danger" : "primary"} loading={run.isPending} disabled={!password || (mode === "off" && !code.trim())}>
                {mode === "off" ? t.turnOff : t.makeCodes}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function TwoStepSettings({ timeZone }: { timeZone: string }) {
  const lang = useLang();
  const t = COPY[lang].twoStep;
  const { data: status, isLoading } = useTwoStep();
  const [turningOn, setTurningOn] = React.useState(false);
  const [managing, setManaging] = React.useState<"codes" | "off" | null>(null);

  return (
    <Panel
      id="two-step"
      title={t.title}
      description={t.description}
      aside={
        status ? (
          status.enabled ? (
            <Badge tone="green" dot>
              {t.on}
            </Badge>
          ) : (
            <Badge tone="neutral">{t.off}</Badge>
          )
        ) : undefined
      }
    >
      <div className="flex flex-wrap items-center gap-4 px-6 py-5 sm:px-8">
        <IconTile tone={status?.enabled ? "green" : "neutral"}>{status?.enabled ? <ShieldCheck /> : <Smartphone />}</IconTile>
        <div className="min-w-0 flex-1">
          {isLoading || !status ? (
            <Skeleton className="h-10 w-2/3" />
          ) : status.enabled ? (
            <>
              <div className="text-[14.5px] font-medium">{t.fromApp}</div>
              <div className="mt-0.5 text-[13px] text-muted-foreground">
                {t.onSince(status.enabledAt ? dateTime(status.enabledAt, timeZone, lang) : "–")} ·{" "}
                <span className={cn(status.recoveryLeft <= 2 && "font-medium text-amber-text")}>{t.left(status.recoveryLeft)}</span>
              </div>
            </>
          ) : (
            <>
              <div className="text-[14.5px] font-medium">{t.onlyPassword}</div>
              <div className="mt-0.5 text-[13px] text-muted-foreground">{t.anyApp}</div>
            </>
          )}
        </div>
        {status &&
          (status.enabled ? (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => setManaging("codes")}>
                <KeyRound /> {t.newCodes}
              </Button>
              <Button size="sm" variant="danger-ghost" onClick={() => setManaging("off")}>
                {t.turnOff}
              </Button>
            </div>
          ) : (
            <Button size="sm" onClick={() => setTurningOn(true)}>
              <ShieldCheck /> {t.turnOn}
            </Button>
          ))}
      </div>
      <TurnOnDialog open={turningOn} onOpenChange={setTurningOn} />
      <ManageDialog mode={managing} onClose={() => setManaging(null)} />
    </Panel>
  );
}

/** Where you're signed in: this browser first, and a way out for each of the others. */
export function SessionSettings({ timeZone }: { timeZone: string }) {
  const lang = useLang();
  const t = COPY[lang].sessions;
  const { data: sessions, isLoading } = useSessions();
  const end = useEndSession();
  const others = sessions?.filter((s) => !s.current).length ?? 0;
  const [now] = React.useState(() => Date.now());

  return (
    <Panel
      id="sessions"
      title={t.title}
      description={t.description}
      footer={
        <>
          <span className="text-[12.5px] text-muted-foreground">{others === 0 ? t.onlyHere : t.others(others)}</span>
          <Button
            size="sm"
            variant="secondary"
            disabled={others === 0}
            loading={end.isPending && end.variables === "others"}
            onClick={() =>
              end.mutate("others", {
                onSuccess: () => toast.success(t.signedOutElsewhere),
                onError: (error) => toast.error(errorMessage(error)),
              })
            }
          >
            <LogOut /> {t.signOutElsewhere}
          </Button>
        </>
      }
    >
      {isLoading || !sessions ? (
        <div className="grid gap-px">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-16 rounded-none" />
          ))}
        </div>
      ) : (
        sessions.map((s) => (
          <div key={s.id} className="flex flex-wrap items-center gap-4 px-6 py-4 sm:px-8">
            <IconTile tone={s.current ? "blue" : "neutral"}>{/iPhone|Android|Mobile/.test(s.userAgent ?? "") ? <Smartphone /> : <Monitor />}</IconTile>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 text-[14px] font-medium">
                {deviceName(s.userAgent, lang)}
                {s.current && (
                  <Badge tone="blue" dot>
                    {t.thisBrowser}
                  </Badge>
                )}
              </div>
              <div className="mt-0.5 text-[12.5px] text-muted-foreground">
                <span dir={s.ip ? "ltr" : undefined} className="font-mono text-[12px]">
                  {s.ip ?? t.unknownAddress}
                </span>{" "}
                · {t.active} <span title={dateTime(s.lastSeenAt, timeZone, lang)}>{relativeTime(s.lastSeenAt, now, lang)}</span> · {t.signedIn}{" "}
                <span title={dateTime(s.createdAt, timeZone, lang)}>{relativeTime(s.createdAt, now, lang)}</span>
                {!s.persistent && t.endsOnClose}
              </div>
            </div>
            {!s.current && (
              <Button
                size="sm"
                variant="ghost"
                loading={end.isPending && end.variables === s.id}
                onClick={() =>
                  end.mutate(s.id, {
                    onSuccess: () => toast.success(t.signedOutThat),
                    onError: (error) => toast.error(errorMessage(error)),
                  })
                }
              >
                {t.signOut}
              </Button>
            )}
          </div>
        ))
      )}
    </Panel>
  );
}

/** "340 KB", "4.2 MB", "1.25 GB" (کیلوبایت، مگابایت، گیگابایت). */
function size(bytes: number, lang: Lang) {
  const fa = lang === "fa";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} ${fa ? "کیلوبایت" : "KB"}`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} ${fa ? "مگابایت" : "MB"}`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} ${fa ? "گیگابایت" : "GB"}`;
}

const mono: Mono = (text) => (
  <span dir="ltr" className="font-mono text-[12px] text-foreground">
    {text}
  </span>
);

/** How the nightly backup went (deploy/backup.sh writes it after each run). */
export function BackupSettings({ timeZone }: { timeZone: string }) {
  const lang = useLang();
  const t = COPY[lang].backups;
  const { data, isLoading } = useBackupStatus(true);
  const last = data?.last;
  const tone = !data ? "neutral" : !data.configured ? "amber" : !last?.ok || data.late ? "rose" : "green";

  return (
    <Panel
      id="backups"
      title={t.title}
      description={t.description}
      aside={
        data && (
          <Badge tone={tone} dot>
            {!data.configured ? t.notRunning : !last?.ok ? t.failed : data.late ? t.late : t.upToDate}
          </Badge>
        )
      }
      footer={
        <span className="text-[12.5px] text-muted-foreground">
          {t.restoring} {mono("docs/backups.md")}
        </span>
      }
    >
      <div className="flex flex-wrap items-center gap-4 px-6 py-5 sm:px-8">
        <IconTile tone={tone}>
          <Database />
        </IconTile>
        <div className="min-w-0 flex-1 text-[13px] text-muted-foreground">
          {isLoading || !data ? (
            <Skeleton className="h-10 w-2/3" />
          ) : !data.configured || !last ? (
            <>
              <div className="text-[14.5px] font-medium text-foreground">{t.noneYet}</div>
              {t.howTo(mono)}
            </>
          ) : last.ok ? (
            <>
              <div className="text-[14.5px] font-medium text-foreground">
                {t.last(relativeTime(last.at, undefined, lang))}
                {last.bytes !== null && <span className="font-normal text-muted-foreground"> · {size(last.bytes, lang)}</span>}
              </div>
              {t.schedule(dateTime(last.at, timeZone, lang), last.time ?? "03:30", last.kept ?? 0, last.keepDaily ?? 7, last.keepWeekly ?? 4)}
              {data.late && <span className="mt-1 block font-medium text-rose-text">{t.tooOld}</span>}
            </>
          ) : (
            <>
              <div className="text-[14.5px] font-medium text-rose-text">{t.lastFailed(relativeTime(last.at, undefined, lang))}</div>
              {last.error ? <bdi>{last.error}</bdi> : t.seeLog}: {mono("docker compose logs backup")}
            </>
          )}
        </div>
        {last?.ok && (
          <span className="grid size-7 place-items-center rounded-full bg-green-soft text-green-text" aria-hidden>
            <Check className="size-4" strokeWidth={2.5} />
          </span>
        )}
      </div>
    </Panel>
  );
}
