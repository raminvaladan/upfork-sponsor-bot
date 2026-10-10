"use client";

import { Check, Copy, LinkIcon, Lock, LogOut, MailPlus, MoreHorizontal, Pencil, ShieldCheck, ShieldOff, Trash2, UserPlus, X } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { BotAvatar } from "@/components/bots/bot-avatar";
import { PageHeader, PageSection, SectionTitle } from "@/components/shell/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/data";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Corners } from "@/components/ui/marks";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TD, TH, THead, TRow } from "@/components/ui/table";
import { ApiError, errorMessage } from "@/lib/api";
import { useBots, type BotSummary } from "@/lib/bots";
import { relativeTime } from "@/lib/format";
import { roleDescriptions, roleLabels, useMe, type Role } from "@/lib/session";
import { joinLink, useInvite, useTeam, useTeamAction, type BotRef, type Invite, type Member } from "@/lib/team";
import { dateTime, fromNow } from "@/lib/time";
import { cn } from "@/lib/utils";

const roleTones: Record<Role, "violet" | "blue" | "green" | "neutral"> = {
  owner: "violet",
  admin: "blue",
  operator: "green",
  viewer: "neutral",
};

function Bots({ bots }: { bots: BotRef[] }) {
  if (bots.length === 0) return <span className="text-[12.5px] text-muted-foreground">All bots</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {bots.map((b) => (
        <span key={b.id} className="rounded-full border border-border px-2 py-px font-mono text-[11.5px] text-muted-foreground">
          @{b.username}
        </span>
      ))}
    </span>
  );
}

/** The roles this person may hand out: the owner every one but owner, an admin operators and viewers. */
function grantable(actor: Role): Role[] {
  return actor === "owner" ? ["admin", "operator", "viewer"] : ["operator", "viewer"];
}

/** A role, and optionally some bots: the part an invite and a member's change share. */
function AccessFields({
  actor,
  role,
  setRole,
  bots,
  setBots,
  all,
  errors,
}: {
  actor: Role;
  role: Role | null;
  setRole: (role: Role) => void;
  bots: string[];
  setBots: (bots: string[]) => void;
  all: BotSummary[];
  errors: Record<string, string>;
}) {
  return (
    <>
      <Field label="Role" error={errors.role}>
        <div role="radiogroup" aria-label="Role" className="grid gap-2">
          {grantable(actor).map((r) => {
            const on = role === r;
            return (
              <button
                key={r}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setRole(r)}
                className={cn(
                  "focus-ring flex items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors",
                  on ? "border-foreground bg-muted/50" : "border-border hover:border-border-strong",
                )}
              >
                <span
                  className={cn(
                    "mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border",
                    on ? "border-foreground bg-foreground text-background" : "border-border-strong",
                  )}
                >
                  {on && <Check className="size-2.5" strokeWidth={3.5} />}
                </span>
                <span>
                  <span className="block text-[13.5px] font-medium">{roleLabels[r]}</span>
                  <span className="block text-[12.5px] text-muted-foreground">{roleDescriptions[r]}</span>
                </span>
              </button>
            );
          })}
        </div>
      </Field>
      {all.length > 0 && (
        <Field label="Bots" hint="Limit them to some bots, or leave it on all of them. Limited admins can’t change workspace-wide settings." error={errors.bots}>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={bots.length === 0}
              onClick={() => setBots([])}
              className={cn(
                "focus-ring inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-[13px] transition-colors",
                bots.length === 0 ? "border-foreground bg-foreground text-background" : "border-border bg-card text-muted-foreground hover:text-foreground",
              )}
            >
              All bots {bots.length === 0 && <Check className="size-3.5" strokeWidth={3} />}
            </button>
            {all.map((bot) => {
              const on = bots.includes(bot.id);
              return (
                <button
                  key={bot.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setBots(on ? bots.filter((b) => b !== bot.id) : [...bots, bot.id])}
                  className={cn(
                    "focus-ring inline-flex h-9 items-center gap-2 rounded-full border pr-3 pl-1 text-[13px] transition-colors",
                    on ? "border-foreground bg-foreground text-background" : "border-border bg-card text-muted-foreground hover:text-foreground",
                  )}
                >
                  <BotAvatar bot={bot} size={26} className="rounded-full" />
                  <span className="font-mono text-[12px]">@{bot.username}</span>
                  {on && <Check className="size-3.5" strokeWidth={3} />}
                </button>
              );
            })}
          </div>
        </Field>
      )}
    </>
  );
}

function InviteDialog({ open, onOpenChange, actor }: { open: boolean; onOpenChange: (open: boolean) => void; actor: Role }) {
  const { data: list } = useBots();
  const invite = useInvite();
  const [email, setEmail] = React.useState("");
  const [role, setRole] = React.useState<Role | null>("operator");
  const [bots, setBots] = React.useState<string[]>([]);
  const [made, setMade] = React.useState<{ email: string; link: string } | null>(null);
  const errors = invite.error instanceof ApiError ? invite.error.fields : {};
  const banner = invite.error && !(invite.error instanceof ApiError && invite.error.code === "invalid") ? errorMessage(invite.error) : null;

  const close = () => {
    onOpenChange(false);
    setTimeout(() => {
      setEmail("");
      setRole("operator");
      setBots([]);
      setMade(null);
      invite.reset();
    }, 200);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      <DialogContent
        title={made ? "Send them this link" : "Invite someone"}
        description={
          made
            ? `Pass it to ${made.email} by any channel you trust. It works once, for seven days, and isn’t shown again.`
            : "Nothing is e-mailed: you get a link to pass on, and they choose their name and password when they open it."
        }
      >
        {made ? (
          <>
            <button
              type="button"
              onClick={() =>
                navigator.clipboard.writeText(made.link).then(
                  () => toast.success("Link copied"),
                  () => toast.error("Couldn’t copy. Select the link and copy it yourself."),
                )
              }
              className="focus-ring flex w-full items-start gap-2.5 rounded-xl border border-border bg-muted/40 px-3.5 py-3 text-left font-mono text-[12.5px] break-all hover:border-border-strong"
            >
              <LinkIcon className="mt-0.5 size-3.5 shrink-0 text-subtle" />
              <span className="flex-1">{made.link}</span>
              <Copy className="mt-0.5 size-3.5 shrink-0 text-subtle" />
            </button>
            <p className="mt-3 text-[12.5px] text-muted-foreground">
              Lost it? Withdraw the invite below and make a new one: the old link stops working.
            </p>
            <DialogFooter>
              <Button onClick={close}>Done</Button>
            </DialogFooter>
          </>
        ) : (
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (!role) return;
              invite.mutate(
                { email, role, bots },
                { onSuccess: (r) => setMade({ email: r.invite.email, link: joinLink(r.token) }) },
              );
            }}
          >
            <div className="grid gap-5">
              <Field label="E-mail" hint="They sign in with this address." error={errors.email}>
                <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" autoFocus />
              </Field>
              <AccessFields actor={actor} role={role} setRole={setRole} bots={bots} setBots={setBots} all={list?.bots ?? []} errors={errors} />
            </div>
            {banner && <p role="alert" className="mt-4 text-[13px] text-rose-text">{banner}</p>}
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={close}>
                Cancel
              </Button>
              <Button type="submit" loading={invite.isPending} disabled={!email.trim() || !role}>
                <MailPlus /> Make the link
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ChangeDialog({ member, onClose, actor }: { member: Member | null; onClose: () => void; actor: Role }) {
  const { data: list } = useBots();
  const action = useTeamAction();
  const [role, setRole] = React.useState<Role | null>(member?.role ?? null);
  const [bots, setBots] = React.useState<string[]>(member?.bots.map((b) => b.id) ?? []);
  const errors = action.error instanceof ApiError ? action.error.fields : {};
  const banner = action.error && !(action.error instanceof ApiError && action.error.code === "invalid") ? errorMessage(action.error) : null;

  return (
    <Dialog open={member !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent title={member ? `Change ${member.name}` : "Change"} description="It counts at once: their next click already uses the new role and bots.">
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (!member || !role) return;
            action.mutate(
              { path: `/${member.id}`, method: "PUT", body: { role, bots } },
              {
                onSuccess: () => {
                  toast.success(`${member.name} is now ${roleLabels[role].toLowerCase()}`);
                  onClose();
                },
              },
            );
          }}
        >
          <div className="grid gap-5">
            <AccessFields actor={actor} role={role} setRole={setRole} bots={bots} setBots={setBots} all={list?.bots ?? []} errors={errors} />
          </div>
          {banner && <p role="alert" className="mt-4 text-[13px] text-rose-text">{banner}</p>}
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={action.isPending} disabled={!role}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type Confirm = { kind: "remove" | "sign-out" | "two-step"; member: Member };

const confirmCopy = {
  remove: {
    title: (m: Member) => `Remove ${m.name}?`,
    text: "They’re signed out at once and can’t sign in again. What they did stays in the audit log.",
    button: "Remove",
  },
  "sign-out": {
    title: (m: Member) => `Sign ${m.name} out everywhere?`,
    text: "Every browser they’re signed in on is signed out. They can sign in again with their password.",
    button: "Sign out",
  },
  "two-step": {
    title: (m: Member) => `Turn off ${m.name}’s two-step sign-in?`,
    text: "For a lost phone: they sign in with their password alone, then turn it on again with a new key. They’re signed out everywhere now.",
    button: "Turn it off",
  },
} as const;

function ConfirmDialog({ confirm, onClose }: { confirm: Confirm | null; onClose: () => void }) {
  const action = useTeamAction();
  const copy = confirm ? confirmCopy[confirm.kind] : null;
  return (
    <Dialog open={confirm !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent title={confirm && copy ? copy.title(confirm.member) : ""} description={copy?.text}>
        {action.error && <p role="alert" className="text-[13px] text-rose-text">{errorMessage(action.error)}</p>}
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={action.isPending}
            onClick={() => {
              if (!confirm || !copy) return;
              const { kind, member } = confirm;
              action.mutate(
                kind === "remove"
                  ? { path: `/${member.id}`, method: "DELETE" }
                  : kind === "sign-out"
                    ? { path: `/${member.id}/sign-out` }
                    : { path: `/${member.id}/two-step/reset` },
                {
                  onSuccess: () => {
                    toast.success(kind === "remove" ? `${member.name} was removed` : kind === "sign-out" ? `${member.name} was signed out` : "Two-step sign-in is off for them");
                    onClose();
                  },
                },
              );
            }}
          >
            {copy?.button}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function MemberRow({ member, timeZone, now, onChange, onConfirm }: { member: Member; timeZone: string; now: number; onChange: () => void; onConfirm: (kind: Confirm["kind"]) => void }) {
  return (
    <TRow>
      <TD>
        <span className="flex items-center gap-3">
          <Avatar name={member.name} size={34} />
          <span className="min-w-0 max-w-[calc(100vw-170px)] sm:max-w-none">
            <span className="flex items-center gap-2">
              <span className="truncate font-medium">{member.name}</span>
              {member.you && <Badge tone="outline">You</Badge>}
              {member.lockedUntil && (
                <Badge tone="amber">
                  <Lock /> Locked
                </Badge>
              )}
            </span>
            <span className="block truncate text-[12.5px] text-muted-foreground">{member.email}</span>
            <span className="mt-1.5 flex flex-wrap items-center gap-1.5 sm:hidden">
              <Badge tone={roleTones[member.role]} dot>
                {roleLabels[member.role]}
              </Badge>
              <Bots bots={member.bots} />
            </span>
          </span>
        </span>
      </TD>
      <TD className="hidden sm:table-cell">
        <span className="grid gap-1.5">
          <Badge tone={roleTones[member.role]} dot className="justify-self-start">
            {roleLabels[member.role]}
          </Badge>
          <Bots bots={member.bots} />
        </span>
      </TD>
      <TD className="hidden md:table-cell">
        {member.twoStep ? (
          <span className="inline-flex items-center gap-1.5 text-[13px] text-green-text">
            <ShieldCheck className="size-4" /> On
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-[13px] text-muted-foreground">
            <ShieldOff className="size-4" /> Off
          </span>
        )}
      </TD>
      <TD className="hidden text-[13px] whitespace-nowrap lg:table-cell">
        {member.lastSignInAt ? <span title={dateTime(member.lastSignInAt, timeZone)}>{relativeTime(member.lastSignInAt, now)}</span> : <span className="text-subtle">Never</span>}
        <span className="block text-[12px] text-muted-foreground">
          {member.sessions === 0 ? "Signed out" : member.sessions === 1 ? "1 browser" : `${member.sessions} browsers`}
        </span>
      </TD>
      <TD align="right">
        {member.canChange ? (
          <Menu>
            <MenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${member.name}`}>
                <MoreHorizontal />
              </Button>
            </MenuTrigger>
            <MenuContent align="end" className="w-[232px]">
              <MenuItem onSelect={onChange}>
                <Pencil /> Change role or bots
              </MenuItem>
              <MenuItem onSelect={() => onConfirm("sign-out")} disabled={member.sessions === 0}>
                <LogOut /> Sign out everywhere
              </MenuItem>
              {member.twoStep && (
                <MenuItem onSelect={() => onConfirm("two-step")}>
                  <ShieldOff /> Turn off two-step sign-in
                </MenuItem>
              )}
              <MenuSeparator />
              <MenuItem tone="danger" onSelect={() => onConfirm("remove")}>
                <Trash2 /> Remove from the team
              </MenuItem>
            </MenuContent>
          </Menu>
        ) : null}
      </TD>
    </TRow>
  );
}

function InviteRow({ invite, now, canWithdraw }: { invite: Invite; now: number; canWithdraw: boolean }) {
  const action = useTeamAction();
  return (
    <TRow>
      <TD>
        <span className="block max-w-[calc(100vw-170px)] truncate font-medium sm:max-w-none">{invite.email}</span>
        <span className="block text-[12.5px] text-muted-foreground">
          {invite.invitedBy ? `By ${invite.invitedBy}, ` : ""}
          {relativeTime(invite.createdAt, now)}
        </span>
        <span className="mt-1.5 flex flex-wrap items-center gap-1.5 sm:hidden">
          <Badge tone={roleTones[invite.role]} dot>
            {roleLabels[invite.role]}
          </Badge>
          <Bots bots={invite.bots} />
        </span>
      </TD>
      <TD className="hidden sm:table-cell">
        <span className="grid gap-1.5">
          <Badge tone={roleTones[invite.role]} dot className="justify-self-start">
            {roleLabels[invite.role]}
          </Badge>
          <Bots bots={invite.bots} />
        </span>
      </TD>
      <TD className="hidden text-[13px] text-muted-foreground md:table-cell">Ends {fromNow(invite.expiresAt)}</TD>
      <TD className="hidden lg:table-cell" />
      <TD align="right">
        {canWithdraw && (
          <Button
            variant="ghost"
            size="sm"
            loading={action.isPending}
            onClick={() =>
              action.mutate(
                { path: `/invites/${invite.id}`, method: "DELETE" },
                { onSuccess: () => toast.success("Invite withdrawn"), onError: (e) => toast.error(errorMessage(e)) },
              )
            }
          >
            <X /> Withdraw
          </Button>
        )}
      </TD>
    </TRow>
  );
}

export function TeamView() {
  const { data: me } = useMe();
  const { data: team, isLoading } = useTeam();
  const [inviting, setInviting] = React.useState(false);
  const [changing, setChanging] = React.useState<Member | null>(null);
  const [confirm, setConfirm] = React.useState<Confirm | null>(null);
  const [now] = React.useState(() => Date.now());
  if (!me) return null;
  const actor = me.user.role;
  const timeZone = me.workspace.timeZone;

  return (
    <>
      <PageHeader
        eyebrow={team ? <Badge tone="outline">{team.members.length === 1 ? "1 member" : `${team.members.length} members`}</Badge> : undefined}
        title="Team"
        description="Who can sign in to this panel, what each person can do, and in which bots. People join through a link you pass on."
        actions={
          <Button onClick={() => setInviting(true)}>
            <UserPlus /> Invite someone
          </Button>
        }
      />
      <PageSection>
        <div className="relative border border-border">
          <Corners />
          {isLoading || !team ? (
            <div className="grid gap-px">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-16 rounded-none" />
              ))}
            </div>
          ) : (
            <Table>
              <THead>
                <TH>Person</TH>
                <TH className="hidden sm:table-cell">Role</TH>
                <TH className="hidden md:table-cell">Two-step</TH>
                <TH className="hidden lg:table-cell">Last sign-in</TH>
                <TH align="right">
                  <span className="sr-only">Actions</span>
                </TH>
              </THead>
              <tbody>
                {team.members.map((m) => (
                  <MemberRow
                    key={m.id}
                    member={m}
                    timeZone={timeZone}
                    now={now}
                    onChange={() => setChanging(m)}
                    onConfirm={(kind) => setConfirm({ kind, member: m })}
                  />
                ))}
              </tbody>
            </Table>
          )}
        </div>
      </PageSection>

      {team && team.invites.length > 0 && (
        <PageSection className="pt-0">
          <SectionTitle title="Open invites" description="Links not used yet. Each works once and ends after seven days." />
          <div className="relative border border-border">
            <Corners />
            <Table>
              <THead>
                <TH>Invited</TH>
                <TH className="hidden sm:table-cell">Role</TH>
                <TH className="hidden md:table-cell">Link</TH>
                <TH className="hidden lg:table-cell">
                  <span className="sr-only">Spacer</span>
                </TH>
                <TH align="right">
                  <span className="sr-only">Actions</span>
                </TH>
              </THead>
              <tbody>
                {team.invites.map((i) => (
                  <InviteRow key={i.id} invite={i} now={now} canWithdraw={grantable(actor).includes(i.role)} />
                ))}
              </tbody>
            </Table>
          </div>
        </PageSection>
      )}

      <InviteDialog open={inviting} onOpenChange={setInviting} actor={actor} />
      {changing && <ChangeDialog key={changing.id} member={changing} onClose={() => setChanging(null)} actor={actor} />}
      <ConfirmDialog key={confirm ? `${confirm.kind}-${confirm.member.id}` : "none"} confirm={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}
