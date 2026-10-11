"use client";

import { Check, Copy, LinkIcon, Lock, LogOut, MailPlus, MoreHorizontal, Pencil, ShieldCheck, ShieldOff, Trash2, UserPlus, X } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { BotAvatar } from "@/components/bots/bot-avatar";
import { useLang } from "@/components/i18n/lang-provider";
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
import { ltr, type Copy as Words } from "@/lib/i18n";
import { roleDescription, roleLabel, useMe, type Role } from "@/lib/session";
import { joinLink, useInvite, useTeam, useTeamAction, type BotRef, type Invite, type Member } from "@/lib/team";
import { dateTime, fromNow } from "@/lib/time";
import { cn } from "@/lib/utils";

type ConfirmKind = "remove" | "sign-out" | "two-step";

const COPY: Words<{
  allBots: string;
  role: string;
  bots: string;
  botsHint: string;
  sendLink: string;
  invite: string;
  passIt: (email: string) => string;
  nothingEmailed: string;
  copied: string;
  cantCopy: string;
  lostIt: string;
  done: string;
  email: string;
  emailHint: string;
  cancel: string;
  makeLink: string;
  change: (name: string) => string;
  changeFallback: string;
  changeHint: string;
  isNow: (name: string, role: string) => string;
  save: string;
  confirm: Record<ConfirmKind, { title: (name: string) => string; text: string; button: string; done: (name: string) => string }>;
  you: string;
  locked: string;
  on: string;
  off: string;
  never: string;
  sessions: (n: number) => string;
  actionsFor: (name: string) => string;
  menu: { change: string; signOut: string; twoStep: string; remove: string };
  by: (name: string) => string;
  ends: (when: string) => string;
  withdraw: string;
  withdrawn: string;
  members: (n: number) => string;
  title: string;
  description: string;
  inviteSomeone: string;
  head: { person: string; role: string; twoStep: string; lastSignIn: string; actions: string; invited: string; link: string; spacer: string };
  openInvites: string;
  openInvitesHint: string;
}> = {
  en: {
    allBots: "All bots",
    role: "Role",
    bots: "Bots",
    botsHint: "Limit them to some bots, or leave it on all of them. Limited admins can’t change workspace-wide settings.",
    sendLink: "Send them this link",
    invite: "Invite someone",
    passIt: (email) => `Pass it to ${email} by any channel you trust. It works once, for seven days, and isn’t shown again.`,
    nothingEmailed: "Nothing is e-mailed: you get a link to pass on, and they choose their name and password when they open it.",
    copied: "Link copied",
    cantCopy: "Couldn’t copy. Select the link and copy it yourself.",
    lostIt: "Lost it? Withdraw the invite below and make a new one: the old link stops working.",
    done: "Done",
    email: "E-mail",
    emailHint: "They sign in with this address.",
    cancel: "Cancel",
    makeLink: "Make the link",
    change: (name) => `Change ${name}`,
    changeFallback: "Change",
    changeHint: "It counts at once: their next click already uses the new role and bots.",
    isNow: (name, role) => `${name} is now ${role.toLowerCase()}`,
    save: "Save",
    confirm: {
      remove: {
        title: (name) => `Remove ${name}?`,
        text: "They’re signed out at once and can’t sign in again. What they did stays in the audit log.",
        button: "Remove",
        done: (name) => `${name} was removed`,
      },
      "sign-out": {
        title: (name) => `Sign ${name} out everywhere?`,
        text: "Every browser they’re signed in on is signed out. They can sign in again with their password.",
        button: "Sign out",
        done: (name) => `${name} was signed out`,
      },
      "two-step": {
        title: (name) => `Turn off ${name}’s two-step sign-in?`,
        text: "For a lost phone: they sign in with their password alone, then turn it on again with a new key. They’re signed out everywhere now.",
        button: "Turn it off",
        done: () => "Two-step sign-in is off for them",
      },
    },
    you: "You",
    locked: "Locked",
    on: "On",
    off: "Off",
    never: "Never",
    sessions: (n) => (n === 0 ? "Signed out" : n === 1 ? "1 browser" : `${n} browsers`),
    actionsFor: (name) => `Actions for ${name}`,
    menu: { change: "Change role or bots", signOut: "Sign out everywhere", twoStep: "Turn off two-step sign-in", remove: "Remove from the team" },
    by: (name) => `By ${name}, `,
    ends: (when) => `Ends ${when}`,
    withdraw: "Withdraw",
    withdrawn: "Invite withdrawn",
    members: (n) => (n === 1 ? "1 member" : `${n} members`),
    title: "Team",
    description: "Who can sign in to this panel, what each person can do, and in which bots. People join through a link you pass on.",
    inviteSomeone: "Invite someone",
    head: { person: "Person", role: "Role", twoStep: "Two-step", lastSignIn: "Last sign-in", actions: "Actions", invited: "Invited", link: "Link", spacer: "Spacer" },
    openInvites: "Open invites",
    openInvitesHint: "Links not used yet. Each works once and ends after seven days.",
  },
  fa: {
    allBots: "همهٔ ربات‌ها",
    role: "نقش",
    bots: "ربات‌ها",
    botsHint: "دسترسی را به چند ربات محدود کنید، یا روی همه بگذارید. مدیرهای محدود نمی‌توانند تنظیمات کل فضای کاری را تغییر دهند.",
    sendLink: "این لینک را برایش بفرستید",
    invite: "دعوت از کسی",
    passIt: (email) => `آن را از هر راه مطمئنی به ${ltr(email)} برسانید. یک بار و تا هفت روز کار می‌کند، و دوباره نشان داده نمی‌شود.`,
    nothingEmailed: "ایمیلی فرستاده نمی‌شود: لینکی می‌گیرید که به او می‌دهید، و او هنگام باز کردنش نام و رمز عبورش را انتخاب می‌کند.",
    copied: "لینک کپی شد",
    cantCopy: "کپی نشد. لینک را انتخاب کنید و خودتان کپی کنید.",
    lostIt: "گمش کردید؟ دعوت را پایین پس بگیرید و یکی تازه بسازید: لینک قبلی دیگر کار نمی‌کند.",
    done: "تمام",
    email: "ایمیل",
    emailHint: "با این آدرس وارد می‌شود.",
    cancel: "انصراف",
    makeLink: "ساخت لینک",
    change: (name) => `تغییر ${name}`,
    changeFallback: "تغییر",
    changeHint: "فوراً اعمال می‌شود: کلیک بعدی‌اش با نقش و ربات‌های تازه است.",
    isNow: (name, role) => `${name} حالا ${role} است`,
    save: "ذخیره",
    confirm: {
      remove: {
        title: (name) => `${name} حذف شود؟`,
        text: "همان لحظه از پنل خارج می‌شود و دیگر نمی‌تواند وارد شود. کارهایی که کرده در گزارش رویدادها می‌ماند.",
        button: "حذف",
        done: (name) => `${name} حذف شد`,
      },
      "sign-out": {
        title: (name) => `${name} از همه‌جا خارج شود؟`,
        text: "از همهٔ مرورگرهایی که در آن‌ها وارد شده خارج می‌شود. می‌تواند دوباره با رمز عبورش وارد شود.",
        button: "خروج",
        done: (name) => `${name} خارج شد`,
      },
      "two-step": {
        title: (name) => `ورود دومرحله‌ای ${name} خاموش شود؟`,
        text: "برای گوشی گم‌شده: فقط با رمز عبورش وارد می‌شود و بعد آن را با کلیدی تازه دوباره روشن می‌کند. همین حالا از همه‌جا خارج می‌شود.",
        button: "خاموشش کن",
        done: () => "ورود دومرحله‌ای او خاموش شد",
      },
    },
    you: "شما",
    locked: "قفل‌شده",
    on: "روشن",
    off: "خاموش",
    never: "هرگز",
    sessions: (n) => (n === 0 ? "خارج‌شده" : `${n} مرورگر`),
    actionsFor: (name) => `کارها برای ${name}`,
    menu: { change: "تغییر نقش یا ربات‌ها", signOut: "خروج از همه‌جا", twoStep: "خاموش کردن ورود دومرحله‌ای", remove: "حذف از تیم" },
    by: (name) => `توسط ${name}، `,
    ends: (when) => `${when} تمام می‌شود`,
    withdraw: "پس گرفتن",
    withdrawn: "دعوت پس گرفته شد",
    members: (n) => `${n} عضو`,
    title: "تیم",
    description: "چه کسانی می‌توانند وارد این پنل شوند، هر کس چه کاری می‌تواند بکند، و در کدام ربات‌ها. افراد با لینکی که به آن‌ها می‌دهید عضو می‌شوند.",
    inviteSomeone: "دعوت از کسی",
    head: { person: "فرد", role: "نقش", twoStep: "دومرحله‌ای", lastSignIn: "آخرین ورود", actions: "کارها", invited: "دعوت‌شده", link: "لینک", spacer: "فاصله" },
    openInvites: "دعوت‌های باز",
    openInvitesHint: "لینک‌هایی که هنوز استفاده نشده‌اند. هر کدام یک بار کار می‌کند و بعد از هفت روز تمام می‌شود.",
  },
};

const roleTones: Record<Role, "violet" | "blue" | "green" | "neutral"> = {
  owner: "violet",
  admin: "blue",
  operator: "green",
  viewer: "neutral",
};

function Bots({ bots }: { bots: BotRef[] }) {
  const t = COPY[useLang()];
  if (bots.length === 0) return <span className="text-[12.5px] text-muted-foreground">{t.allBots}</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {bots.map((b) => (
        <span key={b.id} dir="ltr" className="rounded-full border border-border px-2 py-px font-mono text-[11.5px] text-muted-foreground">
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
  const lang = useLang();
  const t = COPY[lang];
  return (
    <>
      <Field label={t.role} error={errors.role}>
        <div role="radiogroup" aria-label={t.role} className="grid gap-2">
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
                  "focus-ring flex items-start gap-3 rounded-xl border px-3.5 py-3 text-start transition-colors",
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
                  <span className="block text-[13.5px] font-medium">{roleLabel(r, lang)}</span>
                  <span className="block text-[12.5px] text-muted-foreground">{roleDescription(r, lang)}</span>
                </span>
              </button>
            );
          })}
        </div>
      </Field>
      {all.length > 0 && (
        <Field label={t.bots} hint={t.botsHint} error={errors.bots}>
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
              {t.allBots} {bots.length === 0 && <Check className="size-3.5" strokeWidth={3} />}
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
                    "focus-ring inline-flex h-9 items-center gap-2 rounded-full border pe-3 ps-1 text-[13px] transition-colors",
                    on ? "border-foreground bg-foreground text-background" : "border-border bg-card text-muted-foreground hover:text-foreground",
                  )}
                >
                  <BotAvatar bot={bot} size={26} className="rounded-full" />
                  <span dir="ltr" className="font-mono text-[12px]">
                    @{bot.username}
                  </span>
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
  const t = COPY[useLang()];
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
      <DialogContent title={made ? t.sendLink : t.invite} description={made ? t.passIt(made.email) : t.nothingEmailed}>
        {made ? (
          <>
            <button
              type="button"
              onClick={() =>
                navigator.clipboard.writeText(made.link).then(
                  () => toast.success(t.copied),
                  () => toast.error(t.cantCopy),
                )
              }
              className="focus-ring flex w-full items-start gap-2.5 rounded-xl border border-border bg-muted/40 px-3.5 py-3 text-start font-mono text-[12.5px] break-all hover:border-border-strong"
            >
              <LinkIcon className="mt-0.5 size-3.5 shrink-0 text-subtle" />
              <span dir="ltr" className="flex-1 text-start">
                {made.link}
              </span>
              <Copy className="mt-0.5 size-3.5 shrink-0 text-subtle" />
            </button>
            <p className="mt-3 text-[12.5px] text-muted-foreground">{t.lostIt}</p>
            <DialogFooter>
              <Button onClick={close}>{t.done}</Button>
            </DialogFooter>
          </>
        ) : (
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (!role) return;
              invite.mutate({ email, role, bots }, { onSuccess: (r) => setMade({ email: r.invite.email, link: joinLink(r.token) }) });
            }}
          >
            <div className="grid gap-5">
              <Field label={t.email} hint={t.emailHint} error={errors.email}>
                <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" autoFocus />
              </Field>
              <AccessFields actor={actor} role={role} setRole={setRole} bots={bots} setBots={setBots} all={list?.bots ?? []} errors={errors} />
            </div>
            {banner && (
              <p role="alert" className="mt-4 text-[13px] text-rose-text">
                {banner}
              </p>
            )}
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={close}>
                {t.cancel}
              </Button>
              <Button type="submit" loading={invite.isPending} disabled={!email.trim() || !role}>
                <MailPlus /> {t.makeLink}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ChangeDialog({ member, onClose, actor }: { member: Member | null; onClose: () => void; actor: Role }) {
  const lang = useLang();
  const t = COPY[lang];
  const { data: list } = useBots();
  const action = useTeamAction();
  const [role, setRole] = React.useState<Role | null>(member?.role ?? null);
  const [bots, setBots] = React.useState<string[]>(member?.bots.map((b) => b.id) ?? []);
  const errors = action.error instanceof ApiError ? action.error.fields : {};
  const banner = action.error && !(action.error instanceof ApiError && action.error.code === "invalid") ? errorMessage(action.error) : null;

  return (
    <Dialog open={member !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent title={member ? t.change(member.name) : t.changeFallback} description={t.changeHint}>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (!member || !role) return;
            action.mutate(
              { path: `/${member.id}`, method: "PUT", body: { role, bots } },
              {
                onSuccess: () => {
                  toast.success(t.isNow(member.name, roleLabel(role, lang)));
                  onClose();
                },
              },
            );
          }}
        >
          <div className="grid gap-5">
            <AccessFields actor={actor} role={role} setRole={setRole} bots={bots} setBots={setBots} all={list?.bots ?? []} errors={errors} />
          </div>
          {banner && (
            <p role="alert" className="mt-4 text-[13px] text-rose-text">
              {banner}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose}>
              {t.cancel}
            </Button>
            <Button type="submit" loading={action.isPending} disabled={!role}>
              {t.save}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type Confirm = { kind: ConfirmKind; member: Member };

function ConfirmDialog({ confirm, onClose }: { confirm: Confirm | null; onClose: () => void }) {
  const t = COPY[useLang()];
  const action = useTeamAction();
  const copy = confirm ? t.confirm[confirm.kind] : null;
  return (
    <Dialog open={confirm !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent title={confirm && copy ? copy.title(confirm.member.name) : ""} description={copy?.text}>
        {action.error && (
          <p role="alert" className="text-[13px] text-rose-text">
            {errorMessage(action.error)}
          </p>
        )}
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            {t.cancel}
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
                    toast.success(copy.done(member.name));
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

function MemberRow({ member, timeZone, now, onChange, onConfirm }: { member: Member; timeZone: string; now: number; onChange: () => void; onConfirm: (kind: ConfirmKind) => void }) {
  const lang = useLang();
  const t = COPY[lang];
  return (
    <TRow>
      <TD>
        <span className="flex items-center gap-3">
          <Avatar name={member.name} size={34} />
          <span className="min-w-0 max-w-[calc(100vw-170px)] sm:max-w-none">
            <span className="flex items-center gap-2">
              <span className="truncate font-medium">
                <bdi>{member.name}</bdi>
              </span>
              {member.you && <Badge tone="outline">{t.you}</Badge>}
              {member.lockedUntil && (
                <Badge tone="amber">
                  <Lock /> {t.locked}
                </Badge>
              )}
            </span>
            <span className="block truncate text-[12.5px] text-muted-foreground">
              <span dir="ltr">{member.email}</span>
            </span>
            <span className="mt-1.5 flex flex-wrap items-center gap-1.5 sm:hidden">
              <Badge tone={roleTones[member.role]} dot>
                {roleLabel(member.role, lang)}
              </Badge>
              <Bots bots={member.bots} />
            </span>
          </span>
        </span>
      </TD>
      <TD className="hidden sm:table-cell">
        <span className="grid gap-1.5">
          <Badge tone={roleTones[member.role]} dot className="justify-self-start">
            {roleLabel(member.role, lang)}
          </Badge>
          <Bots bots={member.bots} />
        </span>
      </TD>
      <TD className="hidden md:table-cell">
        {member.twoStep ? (
          <span className="inline-flex items-center gap-1.5 text-[13px] text-green-text">
            <ShieldCheck className="size-4" /> {t.on}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-[13px] text-muted-foreground">
            <ShieldOff className="size-4" /> {t.off}
          </span>
        )}
      </TD>
      <TD className="hidden text-[13px] whitespace-nowrap lg:table-cell">
        {member.lastSignInAt ? (
          <span title={dateTime(member.lastSignInAt, timeZone, lang)}>{relativeTime(member.lastSignInAt, now, lang)}</span>
        ) : (
          <span className="text-subtle">{t.never}</span>
        )}
        <span className="block text-[12px] text-muted-foreground">{t.sessions(member.sessions)}</span>
      </TD>
      <TD align="right">
        {member.canChange ? (
          <Menu>
            <MenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={t.actionsFor(member.name)}>
                <MoreHorizontal />
              </Button>
            </MenuTrigger>
            <MenuContent align="end" className="w-[232px]">
              <MenuItem onSelect={onChange}>
                <Pencil /> {t.menu.change}
              </MenuItem>
              <MenuItem onSelect={() => onConfirm("sign-out")} disabled={member.sessions === 0}>
                <LogOut /> {t.menu.signOut}
              </MenuItem>
              {member.twoStep && (
                <MenuItem onSelect={() => onConfirm("two-step")}>
                  <ShieldOff /> {t.menu.twoStep}
                </MenuItem>
              )}
              <MenuSeparator />
              <MenuItem tone="danger" onSelect={() => onConfirm("remove")}>
                <Trash2 /> {t.menu.remove}
              </MenuItem>
            </MenuContent>
          </Menu>
        ) : null}
      </TD>
    </TRow>
  );
}

function InviteRow({ invite, now, canWithdraw }: { invite: Invite; now: number; canWithdraw: boolean }) {
  const lang = useLang();
  const t = COPY[lang];
  const action = useTeamAction();
  return (
    <TRow>
      <TD>
        <span className="block max-w-[calc(100vw-170px)] truncate font-medium sm:max-w-none">
          <span dir="ltr">{invite.email}</span>
        </span>
        <span className="block text-[12.5px] text-muted-foreground">
          {invite.invitedBy ? t.by(invite.invitedBy) : ""}
          {relativeTime(invite.createdAt, now, lang)}
        </span>
        <span className="mt-1.5 flex flex-wrap items-center gap-1.5 sm:hidden">
          <Badge tone={roleTones[invite.role]} dot>
            {roleLabel(invite.role, lang)}
          </Badge>
          <Bots bots={invite.bots} />
        </span>
      </TD>
      <TD className="hidden sm:table-cell">
        <span className="grid gap-1.5">
          <Badge tone={roleTones[invite.role]} dot className="justify-self-start">
            {roleLabel(invite.role, lang)}
          </Badge>
          <Bots bots={invite.bots} />
        </span>
      </TD>
      <TD className="hidden text-[13px] text-muted-foreground md:table-cell">{t.ends(fromNow(invite.expiresAt, now, lang))}</TD>
      <TD className="hidden lg:table-cell" />
      <TD align="right">
        {canWithdraw && (
          <Button
            variant="ghost"
            size="sm"
            loading={action.isPending}
            onClick={() =>
              action.mutate({ path: `/invites/${invite.id}`, method: "DELETE" }, { onSuccess: () => toast.success(t.withdrawn), onError: (e) => toast.error(errorMessage(e)) })
            }
          >
            <X /> {t.withdraw}
          </Button>
        )}
      </TD>
    </TRow>
  );
}

export function TeamView() {
  const t = COPY[useLang()];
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
        eyebrow={team ? <Badge tone="outline">{t.members(team.members.length)}</Badge> : undefined}
        title={t.title}
        description={t.description}
        actions={
          <Button onClick={() => setInviting(true)}>
            <UserPlus /> {t.inviteSomeone}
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
                <TH>{t.head.person}</TH>
                <TH className="hidden sm:table-cell">{t.head.role}</TH>
                <TH className="hidden md:table-cell">{t.head.twoStep}</TH>
                <TH className="hidden lg:table-cell">{t.head.lastSignIn}</TH>
                <TH align="right">
                  <span className="sr-only">{t.head.actions}</span>
                </TH>
              </THead>
              <tbody>
                {team.members.map((m) => (
                  <MemberRow key={m.id} member={m} timeZone={timeZone} now={now} onChange={() => setChanging(m)} onConfirm={(kind) => setConfirm({ kind, member: m })} />
                ))}
              </tbody>
            </Table>
          )}
        </div>
      </PageSection>

      {team && team.invites.length > 0 && (
        <PageSection className="pt-0">
          <SectionTitle title={t.openInvites} description={t.openInvitesHint} />
          <div className="relative border border-border">
            <Corners />
            <Table>
              <THead>
                <TH>{t.head.invited}</TH>
                <TH className="hidden sm:table-cell">{t.head.role}</TH>
                <TH className="hidden md:table-cell">{t.head.link}</TH>
                <TH className="hidden lg:table-cell">
                  <span className="sr-only">{t.head.spacer}</span>
                </TH>
                <TH align="right">
                  <span className="sr-only">{t.head.actions}</span>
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
