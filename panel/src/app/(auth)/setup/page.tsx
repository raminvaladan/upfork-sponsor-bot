"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Sparkles } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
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
import { meKey, useSetupStatus, type Me } from "@/lib/session";
import { browserZone, clock, zoneOptions } from "@/lib/time";

const stepOneFields = ["workspaceName", "timeZone"];

export default function SetupPage() {
  const router = useRouter();
  const client = useQueryClient();
  const status = useSetupStatus();
  const zones = React.useMemo(() => zoneOptions(), []);

  const [step, setStep] = React.useState<1 | 2>(1);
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
    mutationFn: () => api<Me>("/setup", { method: "POST", body: { workspaceName, timeZone, name, email, password } }),
    onSuccess: (me) => {
      finished.current = true;
      client.setQueryData(meKey, me);
      client.setQueryData(["setup"], { needsSetup: false });
      toast.success(`Welcome to ${me.workspace.name}`, { description: "Your workspace is ready." });
      router.replace("/");
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === "invalid") {
        if (Object.keys(error.fields).some((f) => stepOneFields.includes(f))) setStep(1);
        return;
      }
      if (error instanceof ApiError && error.code === "already_set_up") {
        toast.message("This workspace is already set up", { description: "Sign in instead." });
        router.replace("/sign-in");
        return;
      }
      toast.error(errorMessage(error));
    },
  });

  const serverErrors = complete.error instanceof ApiError ? complete.error.fields : {};
  const errors = { ...serverErrors, ...localErrors };

  const next = (event: React.FormEvent) => {
    event.preventDefault();
    const problems: Record<string, string> = {};
    if (!workspaceName.trim()) problems.workspaceName = "Give the workspace a name.";
    setLocalErrors(problems);
    if (Object.keys(problems).length === 0) setStep(2);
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
          <Sparkles /> First run
        </Badge>
        <span className="font-mono text-xs text-muted-foreground">Step {step} of 2</span>
      </div>
      <ProgressDashes total={2} done={step - 1} className="mt-5" label="Setup progress" />

      <AnimatePresence mode="wait" initial={false}>
        {step === 1 ? (
          <motion.form
            key="one"
            onSubmit={next}
            initial={{ opacity: 0, x: -16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -16 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="mt-8"
            noValidate
          >
            <h1 className="font-display text-[44px] font-medium">Set up your workspace</h1>
            <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
              Name it after your brand or your channels. Everything you run here lives under this name.
            </p>
            <div className="mt-8 grid gap-5">
              <Field label="Workspace name" error={errors.workspaceName}>
                <Input
                  value={workspaceName}
                  onChange={(e) => setWorkspaceName(e.target.value)}
                  placeholder="Your brand or channel name"
                  maxLength={60}
                  autoFocus
                />
              </Field>
              <Field
                label="Time zone"
                hint={<>Calendars, schedules and bot messages use it. It’s <span className="font-mono text-foreground">{clock(timeZone)}</span> there now.</>}
                error={errors.timeZone}
              >
                <Combobox value={timeZone} onValueChange={setTimeZone} options={zones} searchPlaceholder="Search cities or offsets…" />
              </Field>
            </div>
            <Button type="submit" size="lg" className="mt-8 w-full">
              Continue <ArrowRight />
            </Button>
          </motion.form>
        ) : (
          <motion.form
            key="two"
            onSubmit={submit}
            initial={{ opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 16 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="mt-8"
            noValidate
          >
            <h1 className="font-display text-[44px] font-medium">Create the owner account</h1>
            <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
              This is the account that controls <span className="text-foreground">{workspaceName.trim()}</span>. You can invite your team later.
            </p>
            <div className="mt-8 grid gap-5">
              <Field label="Your name" error={errors.name}>
                <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={80} autoFocus />
              </Field>
              <Field label="E-mail" error={errors.email}>
                <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
              </Field>
              <Field label="Password" hint="At least 10 characters. A few words in a row work well." error={errors.password}>
                <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
                <PasswordMeter password={password} />
              </Field>
            </div>
            <div className="mt-8 flex gap-3">
              <Button type="button" variant="secondary" size="lg" onClick={() => setStep(1)}>
                <ArrowLeft /> Back
              </Button>
              <Button type="submit" size="lg" className="flex-1" loading={complete.isPending}>
                Create workspace
              </Button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>
    </div>
  );
}
