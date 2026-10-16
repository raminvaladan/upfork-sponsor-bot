"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, ArrowLeft, ArrowRight, KeyRound, Smartphone } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter, useSearchParams } from "next/navigation";
import * as React from "react";
import { useLang } from "@/components/i18n/lang-provider";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, PasswordInput } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/toggle";
import { api, ApiError, errorMessage } from "@/lib/api";
import type { Copy } from "@/lib/i18n";
import { meKey, useMe, useSetupStatus, type Me } from "@/lib/session";

const COPY: Copy<{
  stepTitle: string;
  recoveryLead: string;
  appLead: string;
  recoveryCode: string;
  code: string;
  signIn: string;
  back: string;
  useApp: string;
  useRecovery: string;
  noCodes: string;
  welcome: string;
  lead: string;
  email: string;
  password: string;
  remember: string;
  forgot: [string, string];
  demoTitle: string;
  demoLead: string;
  demoUse: string;
}> = {
  en: {
    stepTitle: "One more step",
    recoveryLead: "Enter one of the recovery codes you saved when you turned on two-step sign-in. Each works once.",
    appLead: "Open your authenticator app and enter the 6-digit code it shows for Sponsor Bot.",
    recoveryCode: "Recovery code",
    code: "Code",
    signIn: "Sign in",
    back: "Back",
    useApp: "Use the app instead",
    useRecovery: "Lost your phone? Use a recovery code",
    noCodes: "No codes left? The owner can turn two-step sign-in off for you on the Team page.",
    welcome: "Welcome back",
    lead: "Sign in to run your bots, sponsors and ad shop.",
    email: "E-mail",
    password: "Password",
    remember: "Keep me signed in on this device",
    forgot: ["Forgot your password? Whoever runs the server can set a new one with the", "command."],
    demoTitle: "This is a live demo",
    demoLead: "Made-up bots, people and orders on a simulated Telegram. Everyone shares this account, and the data goes back to the start every",
    demoUse: "Sign in to the demo",
  },
  fa: {
    stepTitle: "یک قدم دیگر",
    recoveryLead: "یکی از کدهای بازیابی را که هنگام فعال کردن ورود دومرحله‌ای ذخیره کردید وارد کنید. هر کد یک بار کار می‌کند.",
    appLead: "برنامهٔ احراز هویت خود را باز کنید و کد 6 رقمی‌ای را که برای Sponsor Bot نشان می‌دهد وارد کنید.",
    recoveryCode: "کد بازیابی",
    code: "کد",
    signIn: "ورود",
    back: "بازگشت",
    useApp: "استفاده از برنامه",
    useRecovery: "گوشی‌تان را گم کرده‌اید؟ از کد بازیابی استفاده کنید",
    noCodes: "کدی نمانده؟ مالک می‌تواند در صفحهٔ تیم ورود دومرحله‌ای شما را خاموش کند.",
    welcome: "خوش برگشتید",
    lead: "وارد شوید تا ربات‌ها، اسپانسرها و فروشگاه تبلیغاتتان را اداره کنید.",
    email: "ایمیل",
    password: "رمز عبور",
    remember: "روی این دستگاه وارد بمانم",
    forgot: ["رمزتان را فراموش کرده‌اید؟ هر کسی که سرور را اداره می‌کند می‌تواند با فرمان", "رمز تازه‌ای بگذارد."],
    demoTitle: "این یک دموی زنده است",
    demoLead: "ربات‌ها، آدم‌ها و سفارش‌های ساختگی روی یک تلگرام شبیه‌سازی‌شده. همه از همین حساب استفاده می‌کنند و داده‌ها هر",
    demoUse: "ورود به دمو",
  },
};

/** Only paths inside the panel, so a crafted link can't send people elsewhere after signing in. */
function safeNext(value: string | null) {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : "/";
}

/** The password was right and the account has two-step sign-in: the server's ticket for the second step. */
interface TwoStepNeeded {
  twoStep: true;
  challenge: string;
}

function isTwoStep(value: Me | TwoStepNeeded): value is TwoStepNeeded {
  return "twoStep" in value && value.twoStep === true;
}

function Banner({ message }: { message: string | null }) {
  return (
    <AnimatePresence initial={false}>
      {message && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          exit={{ opacity: 0, height: 0 }}
          className="overflow-hidden"
        >
          <div role="alert" className="mt-6 flex items-start gap-2.5 rounded-xl border border-rose/20 bg-rose-soft px-3.5 py-3 text-[13.5px] text-rose-text">
            <AlertCircle className="mt-px size-4 shrink-0" />
            {message}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** The second step: a code from the authenticator app, or one of the recovery codes. */
function CodeForm({ challenge, onBack, onDone }: { challenge: string; onBack: (message?: string) => void; onDone: (me: Me) => void }) {
  const t = COPY[useLang()];
  const [recovery, setRecovery] = React.useState(false);
  const [code, setCode] = React.useState("");
  const verify = useMutation({
    mutationFn: () => api<Me>("/auth/sign-in/two-step", { method: "POST", body: { challenge, code } }),
    onSuccess: onDone,
    onError: (error) => {
      if (error instanceof ApiError && error.code === "challenge_expired") onBack(error.message);
    },
  });
  const error = verify.error;
  const fields = error instanceof ApiError ? error.fields : {};
  const banner = error && !(error instanceof ApiError && (error.code === "invalid" || error.code === "challenge_expired")) ? errorMessage(error) : null;

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        verify.mutate();
      }}
    >
      <h1 className="font-display text-[48px] font-medium">{t.stepTitle}</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">{recovery ? t.recoveryLead : t.appLead}</p>

      <Banner message={banner} />

      <div className="mt-8 grid gap-5">
        <Field label={recovery ? t.recoveryCode : t.code} error={fields.code}>
          <Input
            dir="ltr"
            key={recovery ? "recovery" : "app"}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            inputMode={recovery ? "text" : "numeric"}
            autoComplete="one-time-code"
            placeholder={recovery ? "xxxxx-xxxxx" : "123 456"}
            maxLength={recovery ? 24 : 9}
            className="font-mono tracking-[0.2em]"
            leading={recovery ? <KeyRound /> : <Smartphone />}
            autoFocus
          />
        </Field>
      </div>

      <Button type="submit" size="lg" className="mt-8 w-full" loading={verify.isPending} disabled={!code.trim()}>
        {t.signIn} <ArrowRight />
      </Button>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 text-[13px]">
        <button type="button" onClick={() => onBack()} className="focus-ring inline-flex items-center gap-1.5 rounded text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-3.5" /> {t.back}
        </button>
        <button
          type="button"
          onClick={() => {
            setRecovery((r) => !r);
            setCode("");
            verify.reset();
          }}
          className="focus-ring rounded text-blue-text hover:underline"
        >
          {recovery ? t.useApp : t.useRecovery}
        </button>
      </div>
      <p className="mt-6 text-[12.5px] leading-relaxed text-subtle">{t.noCodes}</p>
    </form>
  );
}

function SignInForm() {
  const router = useRouter();
  const params = useSearchParams();
  const client = useQueryClient();
  const me = useMe();
  const status = useSetupStatus();
  const lang = useLang();
  const t = COPY[lang];

  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [remember, setRemember] = React.useState(true);
  const [challenge, setChallenge] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (me.data) router.replace(safeNext(params.get("next")));
  }, [me.data, params, router]);

  React.useEffect(() => {
    if (status.data?.needsSetup) router.replace("/setup");
  }, [status.data, router]);

  // A public demo: its shared account, filled in once it's known.
  const demo = status.data?.demo ?? null;
  const [filled, setFilled] = React.useState(false);
  if (demo && !filled) {
    setFilled(true);
    setEmail(demo.email);
    setPassword(demo.password);
  }

  const finish = (next: Me) => {
    client.setQueryData(meKey, next);
    router.replace(safeNext(params.get("next")));
  };

  const signIn = useMutation({
    mutationFn: () => api<Me | TwoStepNeeded>("/auth/sign-in", { method: "POST", body: { email, password, remember } }),
    onSuccess: (next) => {
      if (isTwoStep(next)) {
        setChallenge(next.challenge);
        setNotice(null);
      } else finish(next);
    },
  });

  const error = signIn.error;
  const fields = error instanceof ApiError ? error.fields : {};
  const banner = notice ?? (error && !(error instanceof ApiError && error.code === "invalid") ? errorMessage(error) : null);

  if (me.isLoading || status.isLoading || me.data || status.data?.needsSetup) {
    return (
      <div className="grid gap-4">
        <Skeleton className="h-12 w-2/3" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="mt-6 h-10" />
        <Skeleton className="h-10" />
      </div>
    );
  }

  if (challenge)
    return (
      <CodeForm
        challenge={challenge}
        onDone={finish}
        onBack={(message) => {
          setChallenge(null);
          setPassword("");
          signIn.reset();
          setNotice(message ?? null);
        }}
      />
    );

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setNotice(null);
        signIn.mutate();
      }}
    >
      <h1 className="font-display text-[48px] font-medium">{t.welcome}</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">{t.lead}</p>

      <Banner message={banner} />

      {demo && (
        <div className="mt-6 rounded-xl border border-amber/30 bg-amber-soft px-4 py-3.5 text-[13.5px] leading-relaxed text-amber-text">
          <p className="font-semibold">{t.demoTitle}</p>
          <p className="mt-1">
            {t.demoLead} {demo.resetMinutes} {lang === "fa" ? "دقیقه به حالت اول برمی‌گردند." : "minutes."}
          </p>
          <p className="mt-2 font-mono text-[12.5px]" dir="ltr">
            {demo.email} · {demo.password}
          </p>
        </div>
      )}

      <div className="mt-8 grid gap-5">
        <Field label={t.email} error={fields.email}>
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" autoFocus />
        </Field>
        <Field label={t.password} error={fields.password}>
          <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        </Field>
        <label className="flex cursor-pointer items-center gap-2.5 text-[13.5px] text-muted-foreground select-none">
          <Checkbox checked={remember} onCheckedChange={(v) => setRemember(v === true)} />
          {t.remember}
        </label>
      </div>

      <Button type="submit" size="lg" className="mt-8 w-full" loading={signIn.isPending}>
        {demo ? t.demoUse : t.signIn} <ArrowRight />
      </Button>
      <p className="mt-6 text-[12.5px] leading-relaxed text-subtle">
        {t.forgot[0]} <code className="font-mono text-[11.5px] text-muted-foreground">reset-password</code> {t.forgot[1]}
      </p>
    </form>
  );
}

export default function SignInPage() {
  return (
    <div className="w-full max-w-[420px]">
      <React.Suspense fallback={<Skeleton className="h-12 w-2/3" />}>
        <SignInForm />
      </React.Suspense>
    </div>
  );
}
