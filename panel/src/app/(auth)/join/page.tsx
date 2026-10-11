"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, ArrowRight, Link2Off } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { useLang } from "@/components/i18n/lang-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, PasswordInput } from "@/components/ui/input";
import { PasswordMeter } from "@/components/ui/password-meter";
import { Skeleton } from "@/components/ui/skeleton";
import { api, ApiError, errorMessage } from "@/lib/api";
import type { Copy } from "@/lib/i18n";
import { meKey, roleDescription, roleLabel, useMe, type Me } from "@/lib/session";
import { useJoinInfo } from "@/lib/team";

const COPY: Copy<{
  welcome: (name: string) => string;
  broken: string;
  brokenText: string;
  toSignIn: string;
  join: (workspace: string) => string;
  invited: (by: string | null, role: string, can: string) => string;
  signedIn: (email: string) => string;
  email: string;
  emailHint: string;
  yourName: string;
  password: string;
  passwordHint: string;
  submit: string;
}> = {
  en: {
    welcome: (name) => `Welcome to ${name}`,
    broken: "This link doesn’t work",
    brokenText:
      "It has expired, was used already, or was withdrawn. Ask whoever invited you for a new one: invites last seven days and work once.",
    toSignIn: "Go to sign-in",
    join: (workspace) => `Join ${workspace}`,
    invited: (by, role, can) =>
      `${by ? `${by} invited you` : "You were invited"} as ${role.toLowerCase()}: ${can.charAt(0).toLowerCase() + can.slice(1)}`,
    signedIn: (email) => `You’re signed in as ${email}. Joining signs you in as the new member on this device instead.`,
    email: "E-mail",
    emailHint: "The address you were invited with. You sign in with it.",
    yourName: "Your name",
    password: "Password",
    passwordHint: "At least 10 characters. A few words in a row work well.",
    submit: "Join the team",
  },
  fa: {
    welcome: (name) => `به ${name} خوش آمدید`,
    broken: "این لینک کار نمی‌کند",
    brokenText:
      "منقضی شده، قبلاً استفاده شده یا پس گرفته شده است. از کسی که دعوتتان کرده لینک تازه بخواهید: دعوت‌ها هفت روز اعتبار دارند و یک بار کار می‌کنند.",
    toSignIn: "رفتن به صفحهٔ ورود",
    join: (workspace) => `پیوستن به ${workspace}`,
    invited: (by, role, can) => `${by ? `${by} شما را` : "شما"} به عنوان ${role} دعوت ${by ? "کرده است" : "شده‌اید"}: ${can}`,
    signedIn: (email) => `با ${email} وارد شده‌اید. پیوستن، شما را روی این دستگاه با حساب عضو تازه وارد می‌کند.`,
    email: "ایمیل",
    emailHint: "نشانی‌ای که با آن دعوت شده‌اید. با همین وارد می‌شوید.",
    yourName: "نام شما",
    password: "رمز عبور",
    passwordHint: "دست‌کم 10 نویسه. چند کلمهٔ پشت سر هم خوب جواب می‌دهد.",
    submit: "پیوستن به تیم",
  },
};

/** Joining the team from an invite link: the address is the invite's, the name and password are the newcomer's. */
function JoinForm() {
  const params = useSearchParams();
  const token = params.get("token");
  const router = useRouter();
  const client = useQueryClient();
  const me = useMe();
  const info = useJoinInfo(token);
  const [name, setName] = React.useState("");
  const [password, setPassword] = React.useState("");
  const t = COPY[useLang()];

  const join = useMutation({
    mutationFn: () => api<Me>("/join", { method: "POST", body: { token, name, password } }),
    onSuccess: (next) => {
      client.setQueryData(meKey, next);
      toast.success(t.welcome(next.workspace.name));
      router.replace("/");
    },
  });
  const error = join.error;
  const fields = error instanceof ApiError ? error.fields : {};
  const banner = error && !(error instanceof ApiError && error.code === "invalid") ? errorMessage(error) : null;

  if (!token || info.isError) {
    return (
      <div>
        <span className="grid size-11 place-items-center rounded-xl border border-border text-muted-foreground">
          <Link2Off className="size-5" />
        </span>
        <h1 className="mt-6 font-display text-[44px] leading-[1.05] font-medium">{t.broken}</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
          {info.error instanceof ApiError && info.error.code !== "invite_expired" ? errorMessage(info.error) : t.brokenText}
        </p>
        <Button asChild variant="secondary" className="mt-8">
          <Link href="/sign-in">{t.toSignIn}</Link>
        </Button>
      </div>
    );
  }

  if (info.isLoading || !info.data) {
    return (
      <div className="grid gap-4">
        <Skeleton className="h-12 w-2/3" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="mt-6 h-10" />
        <Skeleton className="h-10" />
      </div>
    );
  }

  const invite = info.data;
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        join.mutate();
      }}
    >
      <Badge tone="blue" dot>
        {roleLabel(invite.role)}
      </Badge>
      <h1 className="mt-4 font-display text-[44px] leading-[1.05] font-medium">{t.join(invite.workspace)}</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
        {t.invited(invite.invitedBy, roleLabel(invite.role), roleDescription(invite.role))}
      </p>

      {me.data && (
        <p className="mt-6 rounded-xl border border-border bg-muted/50 px-3.5 py-3 text-[13.5px] text-muted-foreground">
          {t.signedIn(me.data.user.email)}
        </p>
      )}

      {banner && (
        <div role="alert" className="mt-6 flex items-start gap-2.5 rounded-xl border border-rose/20 bg-rose-soft px-3.5 py-3 text-[13.5px] text-rose-text">
          <AlertCircle className="mt-px size-4 shrink-0" />
          {banner}
        </div>
      )}

      <div className="mt-8 grid gap-5">
        <Field label={t.email} hint={t.emailHint}>
          <Input type="email" value={invite.email} readOnly autoComplete="username" />
        </Field>
        <Field label={t.yourName} error={fields.name}>
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" autoFocus />
        </Field>
        <Field label={t.password} hint={t.passwordHint} error={fields.password}>
          <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
          <PasswordMeter password={password} />
        </Field>
      </div>

      <Button type="submit" size="lg" className="mt-8 w-full" loading={join.isPending}>
        {t.submit} <ArrowRight />
      </Button>
    </form>
  );
}

export default function JoinPage() {
  return (
    <div className="w-full max-w-[420px]">
      <React.Suspense fallback={<Skeleton className="h-12 w-2/3" />}>
        <JoinForm />
      </React.Suspense>
    </div>
  );
}
