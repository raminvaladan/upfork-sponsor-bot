"use client";

import { ArrowLeft, Ban, Copy, MessageSquareText, ShieldCheck, UserX } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";
import { PageHeader, PageSection } from "@/components/shell/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar, EmptyState, Stat } from "@/components/ui/data";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { HtmlEditor, htmlProblem } from "@/components/ui/html-editor";
import { Textarea } from "@/components/ui/input";
import { Corners } from "@/components/ui/marks";
import { Reveal } from "@/components/ui/reveal";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TD, TH, THead, TRow } from "@/components/ui/table";
import { Switch } from "@/components/ui/toggle";
import { Tooltip } from "@/components/ui/tooltip";
import { usdt } from "@/lib/ad-shop";
import { ApiError, errorMessage } from "@/lib/api";
import { count, plural } from "@/lib/format";
import { orderStatusTones, statusLabel } from "@/lib/orders";
import { useMe } from "@/lib/session";
import { TelegramText } from "@/lib/telegram-html";
import { dateTime } from "@/lib/time";
import { banUser, displayName, messageUser, unbanUser, useUserMutation, useUserProfile, type UserProfile } from "@/lib/users";
import { cn } from "@/lib/utils";
import { cameFrom, UserBadges } from "./users-view";

function copy(text: string, what: string) {
  navigator.clipboard.writeText(text).then(
    () => toast.success(`${what} copied`),
    () => toast.error("Couldn't copy; select it and copy by hand."),
  );
}

function Cell({ title, aside, children, flush, className }: { title: string; aside?: React.ReactNode; children: React.ReactNode; flush?: boolean; className?: string }) {
  return (
    <section className={cn("min-w-0 bg-background", flush ? "pt-6 pb-2" : "px-6 py-6 sm:px-7", className)}>
      <div className={cn("mb-4 flex min-h-8 flex-wrap items-center justify-between gap-3", flush && "px-6 sm:px-7")}>
        <h2 className="font-mono text-xs tracking-wide text-subtle uppercase">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Quiet({ children }: { children: React.ReactNode }) {
  return <p className="px-6 pt-1 pb-6 text-[13px] leading-relaxed text-muted-foreground sm:px-7">{children}</p>;
}

/** The last 30 days as a strip of squares: filled where they used the bot. */
function ActivityStrip({ days }: { days: UserProfile["activity"] }) {
  const label = (day: string) =>
    new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  return (
    <div>
      <div className="grid grid-cols-[repeat(30,minmax(0,1fr))] gap-[3px]">
        {days.map((d) => (
          <Tooltip key={d.day} content={`${label(d.day)}: ${d.count ? "used the bot" : "not around"}`}>
            <span className={cn("h-8 rounded-[3px]", d.count ? "bg-blue" : "bg-muted")} />
          </Tooltip>
        ))}
      </div>
      <div className="mt-2 flex justify-between font-mono text-[10.5px] text-subtle">
        <span>{days.length ? label(days[0].day) : ""}</span>
        <span>Today</span>
      </div>
    </div>
  );
}

function BanDialog({ profile, open, onOpenChange }: { profile: UserProfile; open: boolean; onOpenChange: (open: boolean) => void }) {
  const { user } = profile;
  const [reason, setReason] = React.useState("");
  const [everywhere, setEverywhere] = React.useState(false);
  const ban = useUserMutation(() => banUser(user.botId, user.userId, reason, everywhere));
  const name = displayName(user);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={`Ban ${name}?`}
        description={`@${user.botUsername} stops answering them: a /start gets only the “Banned” text (you can change it on the bot’s Messages page), and broadcasts leave them out.`}
      >
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            ban.mutate(undefined, {
              onSuccess: () => {
                toast.success(`${name} is banned`);
                onOpenChange(false);
              },
              onError: (error) => toast.error(errorMessage(error)),
            });
          }}
        >
          <Field label="Reason" hint="Only you and your team see it." error={ban.error instanceof ApiError ? ban.error.fields.reason : undefined}>
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={300} placeholder="What happened" />
          </Field>
          {profile.otherBots.length > 0 && (
            <label className="flex items-center justify-between gap-4 rounded-xl border border-border px-4 py-3">
              <span>
                <span className="block text-[13.5px] font-medium">In every bot</span>
                <span className="block text-[12.5px] text-muted-foreground">
                  They also use {profile.otherBots.map((b) => `@${b.username}`).join(", ")}.
                </span>
              </span>
              <Switch checked={everywhere} onCheckedChange={setEverywhere} aria-label="Ban in every bot" />
            </label>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" loading={ban.isPending}>
              <Ban /> Ban
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function MessageDialog({ profile, open, onOpenChange }: { profile: UserProfile; open: boolean; onOpenChange: (open: boolean) => void }) {
  const { user } = profile;
  const [text, setText] = React.useState("");
  const send = useUserMutation(() => messageUser(user.botId, user.userId, text));
  const serverError = send.error instanceof ApiError ? send.error.fields.text : undefined;
  const problem = htmlProblem(text, 4096, ["first_name"]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent wide title={`Message ${displayName(user)}`} description={`From @${user.botUsername}, now. Only they get it.`}>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            send.mutate(undefined, {
              onSuccess: () => {
                toast.success("On its way");
                setText("");
                onOpenChange(false);
              },
              onError: (error) => {
                if (!(error instanceof ApiError && error.fields.text)) toast.error(errorMessage(error));
              },
            });
          }}
        >
          <HtmlEditor
            label="Message"
            value={text}
            onChange={setText}
            limit={4096}
            variables={["first_name"]}
            error={serverError}
            placeholder="Hi {first_name}, …"
            hint="{first_name} becomes their first name."
          />
          {text.trim() && !problem && (
            <div className="rounded-xl border border-border bg-muted px-4 py-3 text-[13.5px] leading-relaxed whitespace-pre-wrap">
              <TelegramText template={text} values={{ first_name: user.firstName }} />
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="blue" disabled={!text.trim() || !!problem} loading={send.isPending}>
              <MessageSquareText /> Send
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function UserProfileView({ botId, userId }: { botId: string; userId: string }) {
  const { data: me } = useMe();
  const { data: profile, isLoading, error } = useUserProfile(botId, userId);
  const [banning, setBanning] = React.useState(false);
  const [writing, setWriting] = React.useState(false);
  const unban = useUserMutation((everywhere: boolean) => unbanUser(botId, Number(userId), everywhere));
  const canManage = me?.user.role === "owner" || me?.user.role === "admin";
  const timeZone = me?.workspace.timeZone ?? "UTC";

  if (isLoading || (!profile && !error))
    return (
      <PageSection>
        <Skeleton className="mb-6 h-24 w-2/3" />
        <Skeleton className="h-64" />
      </PageSection>
    );
  if (!profile)
    return (
      <PageSection>
        <div className="relative border border-border">
          <Corners />
          <EmptyState
            icon={<UserX />}
            title="Not found"
            description={errorMessage(error)}
            action={
              <Button asChild variant="secondary">
                <Link href="/users">
                  <ArrowLeft /> All users
                </Link>
              </Button>
            }
          />
        </div>
      </PageSection>
    );

  const { user, numbers } = profile;
  const name = displayName(user);
  const came = cameFrom(user);
  const bannedElsewhere = profile.otherBots.some((b) => b.bannedAt);

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <Link href="/users" className="inline-flex items-center gap-1.5 hover:text-foreground">
              <ArrowLeft className="size-3.5" /> Users
            </Link>
            <span className="text-border-strong">/</span>
            <Badge tone="outline">@{user.botUsername}</Badge>
            <UserBadges user={user} />
          </>
        }
        title={
          <span className="flex items-center gap-4">
            <Avatar name={name} size={52} className="hidden sm:grid" />
            <span dir="auto">{name}</span>
          </span>
        }
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[13px]">
            {user.username && (
              <a href={`https://t.me/${user.username}`} target="_blank" rel="noreferrer" className="hover:text-blue-text">
                @{user.username}
              </a>
            )}
            <button type="button" onClick={() => copy(String(user.userId), "Telegram id")} className="inline-flex items-center gap-1 hover:text-foreground" title="Copy the Telegram id">
              id {user.userId} <Copy className="size-3" />
            </button>
            {user.language && <span>{user.language}</span>}
          </span>
        }
        actions={
          canManage ? (
            <>
              <Button variant="secondary" disabled={!!user.blockedAt || !!user.bannedAt} onClick={() => setWriting(true)} title={user.blockedAt ? "They blocked the bot" : undefined}>
                <MessageSquareText /> Message
              </Button>
              {user.bannedAt ? (
                <Button
                  variant="secondary"
                  loading={unban.isPending}
                  onClick={() =>
                    unban.mutate(bannedElsewhere, {
                      onSuccess: () => toast.success(`${name} can use the bot again`),
                      onError: (e) => toast.error(errorMessage(e)),
                    })
                  }
                >
                  <ShieldCheck /> Unban
                </Button>
              ) : (
                <Button variant="danger-ghost" onClick={() => setBanning(true)}>
                  <Ban /> Ban
                </Button>
              )}
            </>
          ) : undefined
        }
      />

      {user.bannedAt && (
        <PageSection className="pb-0">
          <div className="flex items-start gap-3 rounded-xl border border-rose/25 bg-rose-soft px-5 py-3.5 text-[13.5px] text-rose-text">
            <Ban className="mt-0.5 size-4 shrink-0" />
            <span>
              <span className="font-medium">
                Banned {dateTime(user.bannedAt, timeZone)}
                {profile.bannedBy ? ` by ${profile.bannedBy}` : ""}.
              </span>{" "}
              {profile.banReason ? `“${profile.banReason}”` : "No reason given."}
              {bannedElsewhere ? " Banned in their other bots too." : ""}
            </span>
          </div>
        </PageSection>
      )}

      <PageSection className="pb-0">
        <div className="relative grid grid-cols-2 border border-border xl:grid-cols-4">
          <Corners />
          {[
            { label: "Content taken", value: count(numbers.deliveries), hint: `${plural(numbers.contents, "different one")}`, tone: "blue" as const },
            { label: "Gate passed", value: count(numbers.gatesPassed), hint: `${plural(numbers.channelJoins, "channel")} joined through it`, tone: "green" as const },
            { label: "Sponsor joins", value: count(numbers.sponsorJoins), hint: "Campaigns they joined", tone: "amber" as const },
            { label: "Days around", value: count(numbers.activeDays), hint: `${plural(user.starts, "start")} in all`, tone: "neutral" as const },
          ].map((stat, i) => (
            <Reveal key={stat.label} delay={i * 0.05} className={cn("min-w-0 border-border px-5 py-6 sm:px-8", ["border-r border-b xl:border-b-0", "border-b xl:border-r xl:border-b-0", "border-r", ""][i])}>
              <Stat label={stat.label} value={stat.value} hint={stat.hint} tone={stat.tone} />
            </Reveal>
          ))}
        </div>
      </PageSection>

      <PageSection className="pb-0">
        <div className="relative">
          <Corners />
          <div className="grid grid-cols-1 gap-px border border-border bg-border lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <Cell title="The last 30 days">
              <ActivityStrip days={profile.activity} />
              <p className="mt-4 text-[12.5px] text-muted-foreground">
                {plural(profile.activity.filter((d) => d.count).length, "day")} with @{user.botUsername} this month.
              </p>
            </Cell>
            <Cell title="Who they are">
              <dl className="grid gap-2.5 text-[13px]">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Came from</dt>
                  <dd className={came.mono ? "font-mono text-[12.5px]" : undefined}>{came.text}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">First seen</dt>
                  <dd>{dateTime(user.firstSeenAt, timeZone)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Last seen</dt>
                  <dd>{dateTime(user.lastSeenAt, timeZone)}</dd>
                </div>
                {user.blockedAt && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Blocked the bot</dt>
                    <dd className="text-amber-text">{dateTime(user.blockedAt, timeZone)}</dd>
                  </div>
                )}
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Also uses</dt>
                  <dd className="text-right">
                    {profile.otherBots.length === 0
                      ? "No other bot"
                      : profile.otherBots.map((b) => (
                          <Link key={b.botId} href={`/users/${b.botId}/${user.userId}`} className="block hover:text-blue-text">
                            @{b.username}
                            {b.bannedAt ? " · banned" : b.blockedAt ? " · blocked" : ""}
                          </Link>
                        ))}
                  </dd>
                </div>
              </dl>
            </Cell>
          </div>
        </div>
      </PageSection>

      <PageSection className="pb-0">
        <div className="relative">
          <Corners />
          <div className="grid grid-cols-1 gap-px border border-border bg-border lg:grid-cols-2">
            <Cell title="Content taken" flush>
              {profile.content.length === 0 ? (
                <Quiet>Nothing yet.</Quiet>
              ) : (
                <Table>
                  <THead>
                    <TH>Content</TH>
                    <TH className="hidden sm:table-cell">Link</TH>
                    <TH align="right">When</TH>
                  </THead>
                  <tbody>
                    {profile.content.map((c, i) => (
                      <TRow key={`${c.contentId}-${i}`} href={c.removed ? undefined : `/content/${c.contentId}`}>
                        <TD className="max-w-[240px]">
                          <span className={cn("block truncate font-medium", c.removed && "font-normal text-muted-foreground")}>{c.title}</span>
                        </TD>
                        <TD className="hidden font-mono text-[12px] text-muted-foreground sm:table-cell">{c.source ?? "no tag"}</TD>
                        <TD align="right" className="text-[12.5px] whitespace-nowrap text-muted-foreground">{dateTime(c.at, timeZone)}</TD>
                      </TRow>
                    ))}
                  </tbody>
                </Table>
              )}
            </Cell>
            <Cell title="Channels joined" flush>
              {profile.channels.length === 0 && profile.campaigns.length === 0 ? (
                <Quiet>No channel joins counted for them.</Quiet>
              ) : (
                <Table>
                  <THead>
                    <TH>Channel</TH>
                    <TH className="hidden sm:table-cell">How</TH>
                    <TH align="right">When</TH>
                  </THead>
                  <tbody>
                    {profile.channels.map((c, i) => (
                      <TRow key={`g-${c.channelId}-${i}`}>
                        <TD className="max-w-[220px]">
                          <span className="block truncate font-medium">{c.title}</span>
                          {c.username && <span className="block text-[12px] text-muted-foreground">@{c.username}</span>}
                        </TD>
                        <TD className="hidden text-[12.5px] text-muted-foreground sm:table-cell">Through the gate</TD>
                        <TD align="right" className="text-[12.5px] whitespace-nowrap text-muted-foreground">{dateTime(c.at, timeZone)}</TD>
                      </TRow>
                    ))}
                    {profile.campaigns.map((c) => (
                      <TRow key={`c-${c.campaignId}`} href={`/campaigns/${c.campaignId}`}>
                        <TD className="max-w-[220px]">
                          <span className="block truncate font-medium">{c.chatTitle}</span>
                          <span className="block truncate text-[12px] text-muted-foreground">{c.name}</span>
                        </TD>
                        <TD className="hidden text-[12.5px] text-muted-foreground sm:table-cell">
                          Sponsor{c.leftAt ? <span className="text-amber-text"> · left again</span> : ""}
                        </TD>
                        <TD align="right" className="text-[12.5px] whitespace-nowrap text-muted-foreground">{dateTime(c.joinedAt, timeZone)}</TD>
                      </TRow>
                    ))}
                  </tbody>
                </Table>
              )}
            </Cell>
          </div>
        </div>
      </PageSection>

      <PageSection>
        <div className="relative">
          <Corners />
          <div className="grid grid-cols-1 gap-px border border-border bg-border">
            <Cell title="Ad orders" aside={numbers.paid > 0 ? <span className="font-mono text-[12px] text-muted-foreground">{usdt(numbers.paid)} paid</span> : undefined} flush>
              {profile.orders.length === 0 ? (
                <Quiet>They haven’t ordered an ad.</Quiet>
              ) : (
                <Table>
                  <THead>
                    <TH>Order</TH>
                    <TH className="hidden sm:table-cell">Rate card</TH>
                    <TH align="right">Total</TH>
                    <TH className="hidden md:table-cell">Status</TH>
                  </THead>
                  <tbody>
                    {profile.orders.map((o) => (
                      <TRow key={o.id} href={`/ad-shop/orders/${o.id}`}>
                        <TD>
                          <span className="font-mono text-[12.5px]">#{o.number}</span>
                          <span className="block text-[12px] text-muted-foreground">{dateTime(o.createdAt, timeZone)}</span>
                        </TD>
                        <TD className="hidden max-w-[260px] truncate sm:table-cell">{o.cardName}</TD>
                        <TD align="right" className="font-display tabular text-[17px] whitespace-nowrap">{usdt(o.total)}</TD>
                        <TD className="hidden md:table-cell">
                          <Badge tone={orderStatusTones[o.status]} dot>
                            {statusLabel(o)}
                          </Badge>
                        </TD>
                      </TRow>
                    ))}
                  </tbody>
                </Table>
              )}
            </Cell>
          </div>
        </div>
      </PageSection>

      {canManage && <BanDialog profile={profile} open={banning} onOpenChange={setBanning} />}
      {canManage && <MessageDialog profile={profile} open={writing} onOpenChange={setWriting} />}
    </>
  );
}
