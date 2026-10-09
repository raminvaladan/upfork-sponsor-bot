"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, ArrowRight } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter, useSearchParams } from "next/navigation";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, PasswordInput } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/toggle";
import { api, ApiError, errorMessage } from "@/lib/api";
import { meKey, useMe, useSetupStatus, type Me } from "@/lib/session";

/** Only paths inside the panel, so a crafted link can't send people elsewhere after signing in. */
function safeNext(value: string | null) {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : "/";
}

function SignInForm() {
  const router = useRouter();
  const params = useSearchParams();
  const client = useQueryClient();
  const me = useMe();
  const status = useSetupStatus();

  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [remember, setRemember] = React.useState(true);

  React.useEffect(() => {
    if (me.data) router.replace(safeNext(params.get("next")));
  }, [me.data, params, router]);

  React.useEffect(() => {
    if (status.data?.needsSetup) router.replace("/setup");
  }, [status.data, router]);

  const signIn = useMutation({
    mutationFn: () => api<Me>("/auth/sign-in", { method: "POST", body: { email, password, remember } }),
    onSuccess: (next) => {
      client.setQueryData(meKey, next);
      router.replace(safeNext(params.get("next")));
    },
  });

  const error = signIn.error;
  const fields = error instanceof ApiError ? error.fields : {};
  const banner = error && !(error instanceof ApiError && error.code === "invalid") ? errorMessage(error) : null;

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

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        signIn.mutate();
      }}
    >
      <h1 className="font-display text-[48px] font-medium">Welcome back</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">Sign in to run your bots, sponsors and ad shop.</p>

      <AnimatePresence initial={false}>
        {banner && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div role="alert" className="mt-6 flex items-start gap-2.5 rounded-xl border border-rose/20 bg-rose-soft px-3.5 py-3 text-[13.5px] text-rose-text">
              <AlertCircle className="mt-px size-4 shrink-0" />
              {banner}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="mt-8 grid gap-5">
        <Field label="E-mail" error={fields.email}>
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" autoFocus />
        </Field>
        <Field label="Password" error={fields.password}>
          <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        </Field>
        <label className="flex cursor-pointer items-center gap-2.5 text-[13.5px] text-muted-foreground select-none">
          <Checkbox checked={remember} onCheckedChange={(v) => setRemember(v === true)} />
          Keep me signed in on this device
        </label>
      </div>

      <Button type="submit" size="lg" className="mt-8 w-full" loading={signIn.isPending}>
        Sign in <ArrowRight />
      </Button>
      <p className="mt-6 text-[12.5px] leading-relaxed text-subtle">
        Forgot your password? Whoever runs the server can set a new one with the{" "}
        <code className="font-mono text-[11.5px] text-muted-foreground">reset-password</code> command.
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
