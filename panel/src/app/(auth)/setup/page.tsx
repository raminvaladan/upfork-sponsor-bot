"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Sparkles } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { useLang } from "@/components/i18n/lang-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ProgressDashes } from "@/components/ui/data";
import { Field } from "@/components/ui/field";
import { Input, PasswordInput } from "@/components/ui/input";
import { PasswordMeter } from "@/components/ui/password-meter";
import { Combobox } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { api, ApiError, errorMessage } from "@/lib/api";
import { useBrowserValue } from "@/lib/hooks";
import { digits, type Copy } from "@/lib/i18n";
import { meKey, useSetupStatus, type Me } from "@/lib/session";
import { browserZone, clock, zoneOptions } from "@/lib/time";

const stepOneFields = ["code", "workspaceName", "timeZone"];

const COPY: Copy<{
  welcome: (name: string) => string;
  ready: string;
  alreadyTitle: string;
  alreadyText: string;
  nameIt: string;
  firstRun: string;
  step: (n: number) => string;
  progress: string;
  title1: string;
  lead1: string;
  setupCode: string;
  setupCodeHint: string;
  workspaceName: string;
  workspacePlaceholder: string;
  timeZone: string;
  zoneHint: [string, string];
  searchZones: string;
  continue: string;
  title2: string;
  lead2: [string, string];
  yourName: string;
  email: string;
  password: string;
  passwordHint: string;
  back: string;
  create: string;
}> = {
  en: {
    welcome: (name) => `Welcome to ${name}`,
    ready: "Your workspace is ready.",
    alreadyTitle: "This workspace is already set up",
    alreadyText: "Sign in instead.",
    nameIt: "Give the workspace a name.",
    firstRun: "First run",
    step: (n) => `Step ${n} of 2`,
    progress: "Setup progress",
    title1: "Set up your workspace",
    lead1: "Name it after your brand or your channels. Everything you run here lives under this name.",
    setupCode: "Setup code",
    setupCodeHint: "The installer printed it when it finished. To see it again, run this on the server:",
    workspaceName: "Workspace name",
    workspacePlaceholder: "Your brand or channel name",
    timeZone: "Time zone",
    zoneHint: ["Calendars, schedules and bot messages use it. It’s", "there now."],
    searchZones: "Search cities or offsets…",
    continue: "Continue",
    title2: "Create the owner account",
    lead2: ["This is the account that controls", ". You can invite your team later."],
    yourName: "Your name",
    email: "E-mail",
    password: "Password",
    passwordHint: "At least 10 characters. A few words in a row work well.",
    back: "Back",
    create: "Create workspace",
  },
  fa: {
    welcome: (name) => `به ${name} خوش آمدید`,
    ready: "فضای کاری شما آماده است.",
    alreadyTitle: "این فضای کاری قبلاً راه‌اندازی شده است",
    alreadyText: "به جای آن وارد شوید.",
    nameIt: "برای فضای کاری یک نام بگذارید.",
    firstRun: "اولین اجرا",
    step: (n) => `مرحلهٔ ${digits("fa", n)} از 2`,
    progress: "پیشرفت راه‌اندازی",
    title1: "فضای کاری‌تان را راه بیندازید",
    lead1: "نام برند یا کانال‌هایتان را رویش بگذارید. هر چیزی که اینجا اداره می‌کنید زیر همین نام است.",
    setupCode: "کد راه‌اندازی",
    setupCodeHint: "نصب‌کننده در پایان کارش آن را چاپ کرد. برای دیدن دوباره‌اش، این را روی سرور اجرا کنید:",
    workspaceName: "نام فضای کاری",
    workspacePlaceholder: "نام برند یا کانال شما",
    timeZone: "منطقهٔ زمانی",
    zoneHint: ["تقویم‌ها، زمان‌بندی‌ها و پیام‌های ربات از آن استفاده می‌کنند. الان آنجا ساعت", "است."],
    searchZones: "جست‌وجوی شهر یا اختلاف ساعت…",
    continue: "ادامه",
    title2: "حساب مالک را بسازید",
    lead2: ["این حسابی است که اختیار", " را دارد. بعداً می‌توانید تیمتان را دعوت کنید."],
    yourName: "نام شما",
    email: "ایمیل",
    password: "رمز عبور",
    passwordHint: "دست‌کم 10 نویسه. چند کلمهٔ پشت سر هم خوب جواب می‌دهد.",
    back: "بازگشت",
    create: "ساخت فضای کاری",
  },
};

export default function SetupPage() {
  const router = useRouter();
  const client = useQueryClient();
  const status = useSetupStatus();
  const zones = React.useMemo(() => zoneOptions(), []);
  const lang = useLang();
  const t = COPY[lang];

  const [step, setStep] = React.useState<1 | 2>(1);
  const [code, setCode] = React.useState("");
  const needsCode = status.data?.needsCode === true;
  const [workspaceName, setWorkspaceName] = React.useState("");
  const detectedZone = useBrowserValue(browserZone, "UTC");
  const [pickedZone, setTimeZone] = React.useState<string | null>(null);
  const timeZone = pickedZone ?? (zones.some((z) => z.value === detectedZone) ? detectedZone : "UTC");
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [localErrors, setLocalErrors] = React.useState<Record<string, string>>({});

  // An install that's already set up has nothing to do here, unless it was this page that just set it up.
  const finished = React.useRef(false);
  React.useEffect(() => {
    if (status.data && !status.data.needsSetup && !finished.current) router.replace("/sign-in");
  }, [status.data, router]);

  const complete = useMutation({
    mutationFn: () =>
      api<Me>("/setup", {
        method: "POST",
        body: { workspaceName, timeZone, name, email, password, code: needsCode ? code : undefined },
      }),
    onSuccess: (me) => {
      finished.current = true;
      client.setQueryData(meKey, me);
      client.setQueryData(["setup"], { needsSetup: false });
      toast.success(t.welcome(me.workspace.name), { description: t.ready });
      router.replace("/");
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === "invalid") {
        if (Object.keys(error.fields).some((f) => stepOneFields.includes(f))) setStep(1);
        return;
      }
      if (error instanceof ApiError && error.code === "already_set_up") {
        toast.message(t.alreadyTitle, { description: t.alreadyText });
        router.replace("/sign-in");
        return;
      }
      toast.error(errorMessage(error));
    },
  });

  // The code is checked on its own before step two, so a stranger never gets as far as the owner's account.
  const checkCode = useMutation({
    mutationFn: () => api<void>("/setup/code", { method: "POST", body: { code } }),
    onSuccess: () => setStep(2),
    onError: (error) => {
      if (error instanceof ApiError && error.code === "already_set_up") {
        toast.message(t.alreadyTitle, { description: t.alreadyText });
        router.replace("/sign-in");
        return;
      }
      if (!(error instanceof ApiError && error.code === "invalid")) toast.error(errorMessage(error));
    },
  });

  const codeErrors = checkCode.error instanceof ApiError ? checkCode.error.fields : {};
  const serverErrors = complete.error instanceof ApiError ? complete.error.fields : {};
  const errors = { ...codeErrors, ...serverErrors, ...localErrors };

  const next = (event: React.FormEvent) => {
    event.preventDefault();
    const problems: Record<string, string> = {};
    if (!workspaceName.trim()) problems.workspaceName = t.nameIt;
    setLocalErrors(problems);
    if (Object.keys(problems).length > 0) return;
    if (needsCode) checkCode.mutate();
    else setStep(2);
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setLocalErrors({});
    complete.mutate();
  };

  if (status.isLoading || status.data?.needsSetup === false) {
    return (
      <div className="grid w-full max-w-[440px] gap-4">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-12 w-3/4" />
        <Skeleton className="h-10" />
        <Skeleton className="h-10" />
      </div>
    );
  }

  return (
    <div className="w-full max-w-[440px]">
      <div className="flex items-center justify-between">
        <Badge tone="outline">
          <Sparkles /> {t.firstRun}
        </Badge>
        <span className="font-mono text-xs text-muted-foreground">{t.step(step)}</span>
      </div>
      <ProgressDashes total={2} done={step - 1} className="mt-5" label={t.progress} />

      <AnimatePresence mode="wait" initial={false}>
        {step === 1 ? (
          <motion.form
            key="one"
            onSubmit={next}
            initial={{ opacity: 0, x: lang === "fa" ? 16 : -16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: lang === "fa" ? 16 : -16 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="mt-8"
            noValidate
          >
            <h1 className="font-display text-[44px] font-medium">{t.title1}</h1>
            <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">{t.lead1}</p>
            <div className="mt-8 grid gap-5">
              {needsCode && (
                <Field
                  label={t.setupCode}
                  hint={
                    <>
                      {t.setupCodeHint}{" "}
                      <code dir="ltr" className="font-mono text-foreground">
                        sudo ./manage.sh setup-code
                      </code>
                    </>
                  }
                  error={errors.code}
                >
                  <Input
                    dir="ltr"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="xxxx-xxxx-xxxx-xxxx"
                    className="font-mono"
                    autoComplete="off"
                    spellCheck={false}
                    autoFocus
                  />
                </Field>
              )}
              <Field label={t.workspaceName} error={errors.workspaceName}>
                <Input
                  value={workspaceName}
                  onChange={(e) => setWorkspaceName(e.target.value)}
                  placeholder={t.workspacePlaceholder}
                  maxLength={60}
                  autoFocus={!needsCode}
                />
              </Field>
              <Field
                label={t.timeZone}
                hint={
                  <>
                    {t.zoneHint[0]} <span className="font-mono text-foreground">{clock(timeZone, undefined, lang)}</span> {t.zoneHint[1]}
                  </>
                }
                error={errors.timeZone}
              >
                <Combobox value={timeZone} onValueChange={setTimeZone} options={zones} searchPlaceholder={t.searchZones} />
              </Field>
            </div>
            <Button type="submit" size="lg" className="mt-8 w-full" loading={checkCode.isPending}>
              {t.continue} <ArrowRight />
            </Button>
          </motion.form>
        ) : (
          <motion.form
            key="two"
            onSubmit={submit}
            initial={{ opacity: 0, x: lang === "fa" ? -16 : 16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: lang === "fa" ? -16 : 16 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="mt-8"
            noValidate
          >
            <h1 className="font-display text-[44px] font-medium">{t.title2}</h1>
            <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
              {t.lead2[0]} <span className="text-foreground">{workspaceName.trim()}</span>
              {t.lead2[1]}
            </p>
            <div className="mt-8 grid gap-5">
              <Field label={t.yourName} error={errors.name}>
                <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={80} autoFocus />
              </Field>
              <Field label={t.email} error={errors.email}>
                <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
              </Field>
              <Field label={t.password} hint={t.passwordHint} error={errors.password}>
                <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
                <PasswordMeter password={password} />
              </Field>
            </div>
            <div className="mt-8 flex gap-3">
              <Button type="button" variant="secondary" size="lg" onClick={() => setStep(1)}>
                <ArrowLeft /> {t.back}
              </Button>
              <Button type="submit" size="lg" className="flex-1" loading={complete.isPending}>
                {t.create}
              </Button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>
    </div>
  );
}
