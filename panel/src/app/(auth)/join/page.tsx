"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, ArrowRight, Link2Off } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, PasswordInput } from "@/components/ui/input";
import { PasswordMeter } from "@/components/ui/password-meter";
import { Skeleton } from "@/components/ui/skeleton";
import { api, ApiError, errorMessage } from "@/lib/api";
import { meKey, roleDescriptions, roleLabels, useMe, type Me } from "@/lib/session";
import { useJoinInfo } from "@/lib/team";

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

  const join = useMutation({
    mutationFn: () => api<Me>("/join", { method: "POST", body: { token, name, password } }),
    onSuccess: (next) => {
      client.setQueryData(meKey, next);
      toast.success(`Welcome to ${next.workspace.name}`);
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
        <h1 className="mt-6 font-display text-[44px] leading-[1.05] font-medium">This link doesn’t work</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
          {info.error instanceof ApiError && info.error.code !== "invite_expired"
            ? errorMessage(info.error)
            : "It has expired, was used already, or was withdrawn. Ask whoever invited you for a new one: invites last seven days and work once."}
        </p>
        <Button asChild variant="secondary" className="mt-8">
          <Link href="/sign-in">Go to sign-in</Link>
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
        {roleLabels[invite.role]}
      </Badge>
      <h1 className="mt-4 font-display text-[44px] leading-[1.05] font-medium">Join {invite.workspace}</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
        {invite.invitedBy ? `${invite.invitedBy} invited you` : "You were invited"} as {roleLabels[invite.role].toLowerCase()}:{" "}
        {roleDescriptions[invite.role].charAt(0).toLowerCase() + roleDescriptions[invite.role].slice(1)}
      </p>

      {me.data && (
        <p className="mt-6 rounded-xl border border-border bg-muted/50 px-3.5 py-3 text-[13.5px] text-muted-foreground">
          You’re signed in as {me.data.user.email}. Joining signs you in as the new member on this device instead.
        </p>
      )}

      {banner && (
        <div role="alert" className="mt-6 flex items-start gap-2.5 rounded-xl border border-rose/20 bg-rose-soft px-3.5 py-3 text-[13.5px] text-rose-text">
          <AlertCircle className="mt-px size-4 shrink-0" />
          {banner}
        </div>
      )}

      <div className="mt-8 grid gap-5">
        <Field label="E-mail" hint="The address you were invited with. You sign in with it.">
          <Input type="email" value={invite.email} readOnly autoComplete="username" />
        </Field>
        <Field label="Your name" error={fields.name}>
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" autoFocus />
        </Field>
        <Field label="Password" hint="At least 10 characters. A few words in a row work well." error={fields.password}>
          <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
          <PasswordMeter password={password} />
        </Field>
      </div>

      <Button type="submit" size="lg" className="mt-8 w-full" loading={join.isPending}>
        Join the team <ArrowRight />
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
