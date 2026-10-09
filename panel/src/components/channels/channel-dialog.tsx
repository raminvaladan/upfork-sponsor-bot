"use client";

import { ArrowRight, Check, Copy, ExternalLink, Lock, Pin, RefreshCw, Target, Trash2, X } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/toggle";
import { Tooltip } from "@/components/ui/tooltip";
import { api, ApiError, errorMessage } from "@/lib/api";
import { channelState, healthAdvice, healthLabels, useChannel, useGateMutation, type ChannelRow } from "@/lib/channels";
import { count, relativeTime } from "@/lib/format";
import { renderPlain } from "@/lib/telegram-html";
import { cn } from "@/lib/utils";
import { ChannelAvatar } from "./channel-avatar";

function copy(text: string, what: string) {
  navigator.clipboard.writeText(text).then(
    () => toast.success(`${what} copied`),
    () => toast.error("Couldn't copy; select it and copy by hand."),
  );
}

function Right({ ok, label, hint }: { ok: boolean; label: string; hint: string }) {
  return (
    <li className="flex items-start gap-3 py-2.5">
      <span className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full", ok ? "bg-green-soft text-green-text" : "bg-muted text-subtle")}>
        {ok ? <Check className="size-3" strokeWidth={3} /> : <X className="size-3" strokeWidth={3} />}
      </span>
      <div>
        <div className="text-[13.5px] font-medium">{label}</div>
        <div className="text-[12.5px] text-muted-foreground">{hint}</div>
      </div>
    </li>
  );
}

/** Joins through the gate per day: fourteen thin bars, the day's number on hover. */
function JoinBars({ days }: { days: { day: string; count: number }[] }) {
  const max = Math.max(1, ...days.map((d) => d.count));
  return (
    <div className="flex h-16 items-end gap-1">
      {days.map((d) => (
        <Tooltip key={d.day} content={`${d.count} on ${new Date(d.day + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}`}>
          <span className="flex h-full flex-1 items-end">
            <span
              className={cn("w-full rounded-sm transition-[height] duration-500", d.count > 0 ? "bg-blue" : "bg-border")}
              style={{ height: `${Math.max(6, (d.count / max) * 100)}%` }}
            />
          </span>
        </Tooltip>
      ))}
    </div>
  );
}

/** One channel up close: how it's doing, the bot's rights, its join link and button, check and remove. */
export function ChannelDialog({
  channelId,
  onOpenChange,
  canManage,
  defaultButton,
}: {
  channelId: string | null;
  onOpenChange: (open: boolean) => void;
  canManage: boolean;
  /** The bot's own "Join {channel}" text, shown when the channel has none of its own. */
  defaultButton: string;
}) {
  const { data } = useChannel(channelId);
  const channel = data?.channel;
  const [buttonText, setButtonText] = React.useState("");
  const [joinUrl, setJoinUrl] = React.useState("");
  const [loadedFor, setLoadedFor] = React.useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = React.useState(false);

  if (channel && loadedFor !== channel.id) {
    setLoadedFor(channel.id);
    setButtonText(channel.buttonText ?? "");
    setJoinUrl(channel.customJoinUrl ?? "");
    setConfirmRemove(false);
  }

  const save = useGateMutation<Record<string, unknown>, ChannelRow>((body) => api<ChannelRow>(`/channels/${channelId}`, { method: "PUT", body }));
  const check = useGateMutation<void, ChannelRow>(() => api<ChannelRow>(`/channels/${channelId}/check`, { method: "POST" }));
  const remove = useGateMutation<void, void>(() => api<void>(`/channels/${channelId}`, { method: "DELETE" }));
  const fieldError = (name: string) => (save.error instanceof ApiError ? save.error.fields[name] : undefined);
  const dirty = !!channel && (buttonText.trim() !== (channel.buttonText ?? "") || joinUrl.trim() !== (channel.customJoinUrl ?? ""));
  const conversion = channel && channel.shownWeek > 0 ? Math.round((channel.joinsWeek / channel.shownWeek) * 100) : null;
  const advice = channel ? healthAdvice(channel) : null;

  return (
    <Dialog
      open={!!channelId}
      onOpenChange={(open) => {
        onOpenChange(open);
        if (!open) {
          setLoadedFor(null);
          save.reset();
        }
      }}
    >
      <DialogContent
        wide
        title={
          channel ? (
            <span className="flex items-center gap-3">
              <ChannelAvatar channel={channel} size={36} />
              <span className="min-w-0 truncate">{channel.title}</span>
            </span>
          ) : (
            "Channel"
          )
        }
        description={
          channel ? (
            <span className="flex flex-wrap items-center gap-2">
              {channel.username ? <span className="font-mono">@{channel.username}</span> : <span className="inline-flex items-center gap-1"><Lock className="size-3" /> Private</span>}
              <span className="text-border-strong">·</span>
              {channel.memberCount !== null ? `${count(channel.memberCount)} members` : channel.type}
              <span className="text-border-strong">·</span>
              <span className="font-mono">@{channel.botUsername}</span>
              <Badge tone={channelState(channel).tone} dot>{channelState(channel).label}</Badge>
            </span>
          ) : undefined
        }
      >
        {!channel ? (
          <div className="grid gap-3">
            <Skeleton className="h-20" />
            <Skeleton className="h-40" />
          </div>
        ) : (
          <div className="grid gap-6">
            {advice && (
              <div className={cn("rounded-xl border px-4 py-3 text-[13px] leading-relaxed", channel.health === "noJoinLink" ? "border-amber/25 bg-amber-soft text-amber-text" : "border-rose/25 bg-rose-soft text-rose-text")}>
                {advice}
                {channel.healthDetail && <div className="mt-1 font-mono text-[11.5px] opacity-80">Telegram: {channel.healthDetail}</div>}
              </div>
            )}

            <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
              <div>
                <div className="font-mono text-[11px] tracking-wide text-subtle uppercase">Joined through the gate</div>
                <div className="mt-2 flex items-baseline gap-3">
                  <span className="font-display tabular text-[40px] leading-none font-medium">{count(channel.joinsWeek)}</span>
                  <span className="text-[13px] text-muted-foreground">in 7 days</span>
                </div>
                <div className="mt-2 text-[12.5px] text-muted-foreground">
                  {count(channel.joinsToday)} today · {count(channel.joinsTotal)} in all
                  {conversion !== null && (
                    <>
                      {" "}· <span className="text-foreground">{conversion}%</span> of {count(channel.shownWeek)} asked
                    </>
                  )}
                </div>
              </div>
              <div>
                <div className="mb-2 font-mono text-[11px] tracking-wide text-subtle uppercase">Last 14 days</div>
                {data && <JoinBars days={data.joinsByDay} />}
              </div>
            </div>

            <div className="grid gap-x-8 sm:grid-cols-2">
              <div>
                <div className="font-mono text-[11px] tracking-wide text-subtle uppercase">@{channel.botUsername} there</div>
                <ul className="mt-1 divide-y divide-border">
                  <Right ok={channel.botStatus === "administrator" || channel.botStatus === "creator"} label="Admin" hint="Needed to see who joined." />
                  <Right ok={channel.canInviteUsers} label="Invite users" hint="For its own invite link, which counts joins." />
                  {channel.type === "channel" && <Right ok={channel.canPostMessages} label="Post messages" hint="For ads in this channel later." />}
                  <Right ok={channel.canDeleteMessages} label="Delete messages" hint="For ads that end on time." />
                </ul>
                <div className="mt-2 text-[11.5px] text-subtle">Checked {relativeTime(channel.checkedAt)}</div>
              </div>
              <div className="grid content-start gap-4">
                <Field
                  label="Join link"
                  error={fieldError("customJoinUrl")}
                  hint={
                    channel.campaign && channel.campaign.status !== "finished"
                      ? "Empty: the campaign’s own link, which credits its joins."
                      : channel.inviteLink
                        ? "Empty: the bot’s own invite link, which counts its joins."
                        : "Empty: the public link."
                  }
                  aside={
                    channel.joinUrl && (
                      <button type="button" onClick={() => copy(channel.joinUrl!, "Join link")} className="focus-ring inline-flex items-center gap-1 rounded text-[12px] text-muted-foreground hover:text-foreground">
                        <Copy className="size-3" /> Copy
                      </button>
                    )
                  }
                >
                  <Input value={joinUrl} onChange={(e) => setJoinUrl(e.target.value)} placeholder={(channel.customJoinUrl ? null : channel.joinUrl) ?? channel.inviteLink ?? (channel.username ? `https://t.me/${channel.username}` : "https://t.me/+…")} disabled={!canManage} />
                </Field>
                <Field label="Button" error={fieldError("buttonText")} hint="Empty: the bot’s Join text. {channel} is the channel’s name.">
                  <Input value={buttonText} onChange={(e) => setButtonText(e.target.value)} placeholder={renderPlain(defaultButton, { channel: channel.title })} disabled={!canManage} maxLength={64} />
                </Field>
              </div>
            </div>

            {channel.campaign && (
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-muted/30 px-4 py-3">
                <Target className="size-4 text-muted-foreground" />
                <div className="min-w-0 flex-1 text-[13px]">
                  <div className="font-medium">A sponsor’s channel: “{channel.campaign.name}”</div>
                  <div className="text-muted-foreground">
                    {channel.campaign.status === "running"
                      ? "In the gate while its campaign runs, with the campaign’s own invite link."
                      : channel.campaign.status === "finished"
                        ? "Its campaign is over, so nobody is asked to join it."
                        : "In the gate only while its campaign runs."}
                  </div>
                </div>
                {canManage && channel.campaign.status === "finished" && (
                  <Button size="sm" variant="secondary" loading={save.isPending} onClick={() => save.mutate({ detach: true }, { onSuccess: () => toast.success("It’s one of your own channels now", { description: "In the gate for good." }), onError: (e) => toast.error(errorMessage(e)) })}>
                    Keep it in the gate
                  </Button>
                )}
                <Button asChild size="sm" variant="ghost">
                  <Link href={`/campaigns/${channel.campaign.id}`}>
                    Campaign <ArrowRight />
                  </Link>
                </Button>
              </div>
            )}

            {canManage && (
              <div className="flex flex-wrap items-center gap-x-8 gap-y-3 rounded-xl border border-border px-4 py-3">
                <label className="flex items-center gap-3 text-[13.5px]">
                  <Switch checked={channel.inGate} onCheckedChange={(inGate) => save.mutate({ inGate }, { onError: (e) => toast.error(errorMessage(e)) })} />
                  Visitors must join it
                </label>
                <label className="flex items-center gap-3 text-[13.5px]">
                  <Switch checked={channel.pinned} onCheckedChange={(pinned) => save.mutate({ pinned }, { onError: (e) => toast.error(errorMessage(e)) })} />
                  <span className="inline-flex items-center gap-1.5">
                    <Pin className="size-3.5" /> Always show
                  </span>
                </label>
                <Tooltip content="For channels that take join requests: the bot's links ask to join, and asking counts, so people get their file without waiting to be accepted.">
                  <label className="flex items-center gap-3 text-[13.5px]">
                    <Switch
                      checked={channel.countRequests}
                      disabled={save.isPending}
                      onCheckedChange={(countRequests) =>
                        save.mutate({ countRequests }, {
                          onSuccess: () => toast.success(countRequests ? "Join requests count now" : "Only real joins count now", { description: "The bot’s links were made again to match." }),
                          onError: (e) => toast.error(errorMessage(e)),
                        })
                      }
                    />
                    Join requests count
                  </label>
                </Tooltip>
              </div>
            )}
          </div>
        )}

        {channel && canManage && (
          <DialogFooter className="justify-between">
            {confirmRemove ? (
              <div className="flex items-center gap-2">
                <span className="text-[13px] text-muted-foreground">Remove it from @{channel.botUsername}’s gate?</span>
                <Button size="sm" variant="ghost" onClick={() => setConfirmRemove(false)}>
                  Keep
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  loading={remove.isPending}
                  onClick={() =>
                    remove.mutate(undefined, {
                      onSuccess: () => {
                        toast.success(`${channel.title} was removed`, { description: "Its invite link was revoked too." });
                        onOpenChange(false);
                      },
                      onError: (e) => toast.error(errorMessage(e)),
                    })
                  }
                >
                  Remove
                </Button>
              </div>
            ) : (
              <Button variant="ghost" className="text-rose-text" onClick={() => setConfirmRemove(true)}>
                <Trash2 /> Remove
              </Button>
            )}
            <div className="flex gap-2">
              {channel.username && (
                <Tooltip content="Open in Telegram">
                  <Button asChild variant="secondary" size="icon" aria-label="Open in Telegram">
                    <a href={`https://t.me/${channel.username}`} target="_blank" rel="noreferrer">
                      <ExternalLink />
                    </a>
                  </Button>
                </Tooltip>
              )}
              <Button
                variant="secondary"
                loading={check.isPending}
                onClick={() =>
                  check.mutate(undefined, {
                    onSuccess: (row) => toast.success(row.health === "ready" ? "All good" : healthLabels[row.health], { description: healthAdvice(row) ?? `${row.title} is in the gate.` }),
                    onError: (e) => toast.error(errorMessage(e)),
                  })
                }
              >
                <RefreshCw /> Check again
              </Button>
              <Button
                disabled={!dirty}
                loading={save.isPending && dirty}
                onClick={() =>
                  save.mutate({ buttonText: buttonText.trim(), customJoinUrl: joinUrl.trim() }, { onSuccess: () => toast.success("Saved") })
                }
              >
                Save
              </Button>
            </div>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
