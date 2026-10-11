"use client";

import { useMutation } from "@tanstack/react-query";
import { AlertTriangle, Check, Copy, Database, Download, KeyRound, LogOut, Monitor, ShieldCheck, Smartphone } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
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
import { useBackupStatus } from "@/lib/team";
import { dateTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { Panel } from "./panel";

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

function copy(text: string, what: string) {
  navigator.clipboard.writeText(text).then(
    () => toast.success(`${what} copied`),
    () => toast.error("Couldn’t copy. Select the text and copy it yourself."),
  );
}

/** The key, in groups of four, for typing into an app by hand. */
function grouped(key: string) {
  return key.match(/.{1,4}/g)?.join(" ") ?? key;
}

/** Ten codes, each good once, shown this one time: copy, download, and say they're saved. */
function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const [saved, setSaved] = React.useState(false);
  const text = `Sponsor Bot recovery codes\nEach works once, in place of a code from the app.\n\n${codes.join("\n")}\n`;
  return (
    <>
      <p className="text-[13.5px] leading-relaxed text-muted-foreground">
        If you lose your phone, each of these signs you in once instead of a code from the app. Keep them somewhere safe,
        away from this computer. They won’t be shown again.
      </p>
      <ol className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 rounded-xl border border-border bg-muted/40 px-5 py-4">
        {codes.map((code) => (
          <li key={code} className="font-mono text-[14px] tracking-wide">
            {code}
          </li>
        ))}
      </ol>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={() => copy(codes.join("\n"), "Codes")}>
          <Copy /> Copy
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
          <Download /> Download
        </Button>
      </div>
      <label className="mt-5 flex cursor-pointer items-center gap-2.5 text-[13.5px] select-none">
        <Checkbox checked={saved} onCheckedChange={(v) => setSaved(v === true)} />
        I’ve saved these codes
      </label>
      <DialogFooter>
        <Button onClick={onDone} disabled={!saved}>
          Done
        </Button>
      </DialogFooter>
    </>
  );
}

/** Turning two-step sign-in on: the password, then the key to scan and a first code, then the recovery codes. */
function TurnOnDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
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
      <DialogContent
        title={codes ? "Save your recovery codes" : "Turn on two-step sign-in"}
        description={
          codes
            ? "Two-step sign-in is on. Every other browser was signed out."
            : setup
              ? "Scan the code with an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password…), then enter the code it shows."
              : "Signing in will ask for a code from your phone as well as your password. Enter your password to start."
        }
      >
        {codes ? (
          <RecoveryCodes
            codes={codes}
            onDone={() => {
              toast.success("Two-step sign-in is on");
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
              <Qr value={setup.uri} size={168} className="shrink-0 border border-border" label="Key for your authenticator app" />
              <div className="min-w-0 text-[13px] text-muted-foreground">
                Can’t scan it? Add an account by hand with this key:
                <button
                  type="button"
                  onClick={() => copy(setup.key, "Key")}
                  className="focus-ring mt-2 flex w-full items-start gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-start font-mono text-[12.5px] break-all text-foreground hover:border-border-strong"
                >
                  <span className="flex-1">{grouped(setup.key)}</span>
                  <Copy className="mt-0.5 size-3.5 shrink-0 text-subtle" />
                </button>
                <span className="mt-2 block text-[12px] text-subtle">Time-based, 6 digits, every 30 seconds.</span>
              </div>
            </div>
            <Field label="Code from the app" error={fieldsOf(enable.error).code} className="mt-5">
              <Input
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
                Cancel
              </Button>
              <Button type="submit" loading={enable.isPending} disabled={!code.trim()}>
                Turn on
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
            <Field label="Your password" error={fieldsOf(start.error).password}>
              <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" autoFocus />
            </Field>
            <ErrorLine message={bannerOf(start.error)} />
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={close}>
                Cancel
              </Button>
              <Button type="submit" loading={start.isPending} disabled={!password}>
                Continue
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
        toast.success("Two-step sign-in is off");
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
        title={codes ? "Your new recovery codes" : mode === "off" ? "Turn off two-step sign-in" : "New recovery codes"}
        description={
          codes
            ? "The old ones no longer work."
            : mode === "off"
              ? "Signing in will ask for your password only. Confirm with your password and a code from the app (or a recovery code)."
              : "Ten new codes replace the ones you have now, used or not. Enter your password to make them."
        }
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
              <Field label="Your password" error={fields.password}>
                <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" autoFocus />
              </Field>
              {mode === "off" && (
                <Field label="Code from the app, or a recovery code" error={fields.code}>
                  <Input value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" className="font-mono tracking-[0.15em]" maxLength={24} />
                </Field>
              )}
            </div>
            <ErrorLine message={bannerOf(run.error)} />
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={close}>
                Cancel
              </Button>
              <Button type="submit" variant={mode === "off" ? "danger" : "primary"} loading={run.isPending} disabled={!password || (mode === "off" && !code.trim())}>
                {mode === "off" ? "Turn off" : "Make new codes"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function TwoStepSettings({ timeZone }: { timeZone: string }) {
  const { data: status, isLoading } = useTwoStep();
  const [turningOn, setTurningOn] = React.useState(false);
  const [managing, setManaging] = React.useState<"codes" | "off" | null>(null);

  return (
    <Panel
      id="two-step"
      title="Two-step sign-in"
      description="A code from your phone as well as your password, so a stolen password alone can’t get in."
      aside={
        status ? (
          status.enabled ? (
            <Badge tone="green" dot>
              On
            </Badge>
          ) : (
            <Badge tone="neutral">Off</Badge>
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
              <div className="text-[14.5px] font-medium">Codes from your authenticator app</div>
              <div className="mt-0.5 text-[13px] text-muted-foreground">
                On since {status.enabledAt ? dateTime(status.enabledAt, timeZone) : "–"} ·{" "}
                <span className={cn(status.recoveryLeft <= 2 && "font-medium text-amber-text")}>
                  {status.recoveryLeft === 1 ? "1 recovery code left" : `${status.recoveryLeft} recovery codes left`}
                </span>
              </div>
            </>
          ) : (
            <>
              <div className="text-[14.5px] font-medium">Only your password protects this account</div>
              <div className="mt-0.5 text-[13px] text-muted-foreground">Any authenticator app works: Google Authenticator, Microsoft Authenticator, 1Password and the like.</div>
            </>
          )}
        </div>
        {status &&
          (status.enabled ? (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => setManaging("codes")}>
                <KeyRound /> New recovery codes
              </Button>
              <Button size="sm" variant="danger-ghost" onClick={() => setManaging("off")}>
                Turn off
              </Button>
            </div>
          ) : (
            <Button size="sm" onClick={() => setTurningOn(true)}>
              <ShieldCheck /> Turn on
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
  const { data: sessions, isLoading } = useSessions();
  const end = useEndSession();
  const others = sessions?.filter((s) => !s.current).length ?? 0;
  const [now] = React.useState(() => Date.now());

  return (
    <Panel
      id="sessions"
      title="Sessions"
      description="Every browser signed in to your account. Sign out any you don’t recognise."
      footer={
        <>
          <span className="text-[12.5px] text-muted-foreground">
            {others === 0 ? "You’re signed in only here." : others === 1 ? "Signed in on 1 other browser." : `Signed in on ${others} other browsers.`}
          </span>
          <Button
            size="sm"
            variant="secondary"
            disabled={others === 0}
            loading={end.isPending && end.variables === "others"}
            onClick={() =>
              end.mutate("others", {
                onSuccess: () => toast.success("Signed out everywhere else"),
                onError: (error) => toast.error(errorMessage(error)),
              })
            }
          >
            <LogOut /> Sign out everywhere else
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
            <IconTile tone={s.current ? "blue" : "neutral"}>
              {/iPhone|Android|Mobile/.test(s.userAgent ?? "") ? <Smartphone /> : <Monitor />}
            </IconTile>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 text-[14px] font-medium">
                {deviceName(s.userAgent)}
                {s.current && (
                  <Badge tone="blue" dot>
                    This browser
                  </Badge>
                )}
              </div>
              <div className="mt-0.5 text-[12.5px] text-muted-foreground">
                <span className="font-mono text-[12px]">{s.ip ?? "unknown address"}</span> · active{" "}
                <span title={dateTime(s.lastSeenAt, timeZone)}>{relativeTime(s.lastSeenAt, now)}</span> · signed in{" "}
                <span title={dateTime(s.createdAt, timeZone)}>{relativeTime(s.createdAt, now)}</span>
                {!s.persistent && " · ends when the browser closes"}
              </div>
            </div>
            {!s.current && (
              <Button
                size="sm"
                variant="ghost"
                loading={end.isPending && end.variables === s.id}
                onClick={() =>
                  end.mutate(s.id, {
                    onSuccess: () => toast.success("Signed out that browser"),
                    onError: (error) => toast.error(errorMessage(error)),
                  })
                }
              >
                Sign out
              </Button>
            )}
          </div>
        ))
      )}
    </Panel>
  );
}

function size(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

/** How the nightly backup went (deploy/backup.sh writes it after each run). */
export function BackupSettings({ timeZone }: { timeZone: string }) {
  const { data, isLoading } = useBackupStatus(true);
  const last = data?.last;
  const tone = !data ? "neutral" : !data.configured ? "amber" : !last?.ok || data.late ? "rose" : "green";

  return (
    <Panel
      id="backups"
      title="Backups"
      description="Every night the server saves the database and the key ring that unlocks its secrets, and keeps the last few."
      aside={
        data && (
          <Badge tone={tone} dot>
            {!data.configured ? "Not running" : !last?.ok ? "Last one failed" : data.late ? "Late" : "Up to date"}
          </Badge>
        )
      }
      footer={
        <span className="text-[12.5px] text-muted-foreground">
          Restoring, and copying backups off the server: <span className="font-mono text-[12px] text-foreground">docs/backups.md</span>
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
              <div className="text-[14.5px] font-medium text-foreground">No backup has run yet</div>
              The <span className="font-mono text-[12px]">backup</span> service of the Docker setup makes them. Start it with{" "}
              <span className="font-mono text-[12px] text-foreground">docker compose up -d</span>, or make one now with{" "}
              <span className="font-mono text-[12px] text-foreground">docker compose run --rm backup once</span>.
            </>
          ) : last.ok ? (
            <>
              <div className="text-[14.5px] font-medium text-foreground">
                Last backup {relativeTime(last.at)}
                {last.bytes !== null && <span className="font-normal text-muted-foreground"> · {size(last.bytes)}</span>}
              </div>
              {dateTime(last.at, timeZone)} · every day at {last.time ?? "03:30"} UTC · {last.kept ?? 0} kept ({last.keepDaily ?? 7} daily,{" "}
              {last.keepWeekly ?? 4} weekly)
              {data.late && <span className="mt-1 block font-medium text-rose-text">More than a day old: check that the backup service is running.</span>}
            </>
          ) : (
            <>
              <div className="text-[14.5px] font-medium text-rose-text">The last backup failed {relativeTime(last.at)}</div>
              {last.error ?? "See the backup service’s log"}: <span className="font-mono text-[12px] text-foreground">docker compose logs backup</span>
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
