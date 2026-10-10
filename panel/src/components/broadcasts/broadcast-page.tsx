"use client";

import { AlertTriangle, ArrowLeft, Ban, Copy, Pause, Play, Send, Store, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { ChatPreview } from "@/components/bots/chat-preview";
import { PageHeader, PageSection } from "@/components/shell/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, Stat } from "@/components/ui/data";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Corners } from "@/components/ui/marks";
import { Reveal } from "@/components/ui/reveal";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TD, TH, THead, TRow } from "@/components/ui/table";
import { errorMessage } from "@/lib/api";
import { useBots } from "@/lib/bots";
import {
  broadcastAction,
  deleteBroadcast,
  mediaLabels,
  segmentLine,
  statusLabels,
  statusTones,
  useBroadcast,
  useBroadcastMutation,
  type BroadcastDetail,
} from "@/lib/broadcasts";
import { count, plural } from "@/lib/format";
import { useMe } from "@/lib/session";
import { clock, dateTime, longDate } from "@/lib/time";
import { cn } from "@/lib/utils";
import { BroadcastEditor } from "./broadcast-editor";
import { ProgressBar } from "./broadcasts-view";

/** "about 3 min", "under a minute": what's left at the broadcast's pace. */
function timeLeft(people: number, perSecond: number) {
  if (people <= 0 || perSecond <= 0) return null;
  const seconds = people / perSecond;
  if (seconds < 60) return "under a minute";
  const minutes = Math.round(seconds / 60);
  return minutes < 90 ? `about ${minutes} min` : `about ${Math.round(minutes / 60)} h`;
}

function Progress({ detail }: { detail: BroadcastDetail }) {
  const router = useRouter();
  const { data: me } = useMe();
  const { data: list } = useBots();
  const b = detail.broadcast;
  const p = detail.progress;
  const timeZone = me?.workspace.timeZone ?? "UTC";
  const canManage = me?.user.role === "owner" || me?.user.role === "admin";
  const [cancelling, setCancelling] = React.useState(false);
  const act = useBroadcastMutation((action: "pause" | "resume" | "cancel" | "duplicate") => broadcastAction(b.id, action));
  const remove = useBroadcastMutation(() => deleteBroadcast(b.id));
  const running = b.bots.filter((x) => x.running).length;
  const left = p.waiting + p.queued;
  const eta = b.status === "sending" ? timeLeft(left, b.rate * Math.max(1, running)) : null;
  const pct = b.audience ? Math.round(((b.sent + b.failed + b.blocked + b.skipped) / b.audience) * 100) : 100;
  const previewBot = list?.bots.find((x) => x.id === b.bots[0]?.id);
  const mediaSrc = detail.media && !b.orderNumber ? `/api/broadcasts/${b.id}/media` : null;

  const run = (action: "pause" | "resume" | "cancel" | "duplicate") =>
    act.mutate(action, {
      onSuccess: (next) => {
        if (action === "duplicate") router.push(`/broadcasts/${next.broadcast.id}`);
        else toast.success(action === "pause" ? "Paused" : action === "resume" ? "Going again" : "Cancelled");
        setCancelling(false);
      },
      onError: (e) => toast.error(errorMessage(e)),
    });

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <Link href="/broadcasts" className="inline-flex items-center gap-1.5 hover:text-foreground">
              <ArrowLeft className="size-3.5" /> Broadcasts
            </Link>
            <span className="text-border-strong">/</span>
            <Badge tone={statusTones[b.status]} dot={b.status === "sending"} pulse={b.status === "sending"}>
              {statusLabels[b.status]}
            </Badge>
            {b.orderId && (
              <Link href={`/ad-shop/orders/${b.orderId}`} className="inline-flex items-center gap-1.5 hover:text-foreground">
                <Store className="size-3.5" /> Order #{b.orderNumber}
              </Link>
            )}
          </>
        }
        title={b.name}
        description={b.orderNumber ? "An ad shop broadcast: the advertiser’s ad, to everyone who started the card’s bots." : `To ${segmentLine(b.segment).toLowerCase()}, through ${b.bots.map((x) => `@${x.username}`).join(", ")}.`}
        actions={
          canManage ? (
            <>
              {b.status === "sending" && (
                <Button variant="secondary" loading={act.isPending && act.variables === "pause"} onClick={() => run("pause")}>
                  <Pause /> Pause
                </Button>
              )}
              {b.status === "paused" && (
                <Button variant="blue" loading={act.isPending && act.variables === "resume"} onClick={() => run("resume")}>
                  <Play /> Resume
                </Button>
              )}
              {(b.status === "sending" || b.status === "paused") && (
                <Button variant="danger-ghost" onClick={() => setCancelling(true)}>
                  <Ban /> Cancel
                </Button>
              )}
              {!b.orderNumber && (
                <Button variant="secondary" loading={act.isPending && act.variables === "duplicate"} onClick={() => run("duplicate")}>
                  <Copy /> Duplicate
                </Button>
              )}
              {!b.orderNumber && (b.status === "done" || b.status === "cancelled") && (
                <Button
                  size="icon"
                  variant="danger-ghost"
                  aria-label="Delete"
                  loading={remove.isPending}
                  onClick={() =>
                    remove.mutate(undefined, {
                      onSuccess: () => router.push("/broadcasts"),
                      onError: (e) => toast.error(errorMessage(e)),
                    })
                  }
                >
                  <Trash2 />
                </Button>
              )}
            </>
          ) : undefined
        }
      />

      {b.problem && (
        <PageSection className="pb-0">
          <div className="flex items-start gap-3 rounded-xl border border-amber/30 bg-amber-soft px-5 py-3.5 text-[13.5px] text-amber-text">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span>
              <span className="font-medium">{b.problem}</span> {b.status === "paused" ? "Resume it once that’s fixed." : ""}
            </span>
          </div>
        </PageSection>
      )}

      <PageSection className="pb-0">
        <div className="relative border border-border">
          <Corners />
          <div className="grid gap-5 px-6 py-7 sm:px-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="font-mono text-xs tracking-wide text-subtle uppercase">
                  {b.status === "sending" ? "Going out" : b.status === "paused" ? "Paused" : b.status === "cancelled" ? "Stopped" : "Done"}
                </div>
                <div className="mt-2 flex items-baseline gap-3">
                  <span className="font-display tabular text-[clamp(44px,6vw,64px)] leading-none font-medium">{count(b.sent)}</span>
                  <span className="text-[15px] text-muted-foreground">of {plural(b.audience, "person", "people")} reached</span>
                </div>
              </div>
              <div className="text-right text-[13px] text-muted-foreground">
                <div className="font-display tabular text-[26px] text-foreground">{pct}%</div>
                {eta ? `${eta} left, ${b.rate} a second per bot` : b.finishedAt ? `Finished ${dateTime(b.finishedAt, timeZone)}` : b.pausedAt ? `Paused ${dateTime(b.pausedAt, timeZone)}` : ""}
              </div>
            </div>
            <ProgressBar row={b} className="h-2.5" />
            <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-[12.5px] text-muted-foreground">
              {[
                { label: "Sent", value: p.sent, tone: "bg-green" },
                { label: "Blocked the bot", value: p.blocked, tone: "bg-amber" },
                { label: "Failed or skipped", value: p.failed + p.skipped, tone: "bg-rose" },
                { label: "In the queue", value: p.queued, tone: "bg-blue" },
                { label: "Still to go", value: p.waiting, tone: "bg-border-strong" },
                ...(p.cancelled ? [{ label: "Cancelled", value: p.cancelled, tone: "bg-muted-strong" }] : []),
              ].map((x) => (
                <span key={x.label} className="inline-flex items-center gap-2">
                  <span className={cn("size-2 rounded-full", x.tone)} />
                  {x.label} <span className="font-mono text-foreground tabular">{count(x.value)}</span>
                </span>
              ))}
            </div>
          </div>
        </div>
      </PageSection>

      <PageSection>
        <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_400px]">
          <div className="grid gap-8">
            <div className="relative grid grid-cols-2 border border-border xl:grid-cols-4">
              <Corners />
              {[
                { label: "Audience", value: count(b.audience), hint: "Worked out when it started", tone: "neutral" as const },
                { label: "Started", value: b.startedAt ? clock(timeZone, new Date(b.startedAt)) : "–", hint: b.startedAt ? longDate(timeZone, new Date(b.startedAt)) : "Not yet", tone: "blue" as const },
                { label: "Speed", value: `${b.rate}/s`, hint: "Per bot, after its replies", tone: "green" as const },
                { label: "Bots", value: String(b.bots.length), hint: running === b.bots.length ? "All running" : `${b.bots.length - running} not running`, tone: running === b.bots.length ? ("neutral" as const) : ("rose" as const) },
              ].map((stat, i) => (
                <Reveal key={stat.label} delay={i * 0.05} className={cn("min-w-0 border-border px-5 py-6 sm:px-7", ["border-r border-b xl:border-b-0", "border-b xl:border-r xl:border-b-0", "border-r", ""][i])}>
                  <Stat label={stat.label} value={stat.value} hint={stat.hint} tone={stat.tone} />
                </Reveal>
              ))}
            </div>

            {detail.perBot.length > 0 && (
              <div className="relative border border-border">
                <Corners />
                <div className="px-6 pt-6 pb-3 font-mono text-xs tracking-wide text-subtle uppercase sm:px-7">By bot</div>
                <Table>
                  <THead>
                    <TH>Bot</TH>
                    <TH align="right">People</TH>
                    <TH align="right">Sent</TH>
                    <TH className="w-[35%]">Progress</TH>
                  </THead>
                  <tbody>
                    {detail.perBot.map((x) => (
                      <TRow key={x.botId} href={`/bots/${x.botId}`}>
                        <TD className="font-medium">@{x.username}</TD>
                        <TD align="right" className="tabular">{count(x.audience)}</TD>
                        <TD align="right" className="tabular">{count(x.sent)}</TD>
                        <TD>
                          <span className="block h-1.5 overflow-hidden rounded-full bg-muted">
                            <span className="block h-full rounded-full bg-green transition-[width] duration-700" style={{ width: `${x.audience ? (x.sent / x.audience) * 100 : 0}%` }} />
                          </span>
                        </TD>
                      </TRow>
                    ))}
                  </tbody>
                </Table>
              </div>
            )}
          </div>

          <aside className="grid gap-3 xl:sticky xl:top-20">
            <div className="font-mono text-xs tracking-wide text-subtle uppercase">The message</div>
            {previewBot && !b.orderNumber ? (
              <ChatPreview
                bot={previewBot}
                messages={[
                  {
                    key: "m",
                    from: "bot",
                    media: mediaSrc ? (
                      detail.media?.kind === "video" ? (
                        <video src={mediaSrc} muted playsInline loop autoPlay />
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element -- served by our API with the session cookie
                        <img src={mediaSrc} alt="" />
                      )
                    ) : undefined,
                    html: b.text ?? undefined,
                    values: { first_name: "Sara" },
                    buttons: detail.buttons.map((x, i) => ({ key: String(i), text: x.text, url: true })),
                  },
                ]}
              />
            ) : (
              <div className="rounded-2xl border border-border bg-card p-5 text-[13.5px] leading-relaxed text-muted-foreground">
                The advertiser’s ad, exactly as on{" "}
                {b.orderId ? (
                  <Link href={`/ad-shop/orders/${b.orderId}`} className="text-blue-text hover:underline">
                    its order’s page
                  </Link>
                ) : (
                  "its order’s page"
                )}
                .
              </div>
            )}
            <p className="text-[12px] text-muted-foreground">
              {detail.media ? `${mediaLabels[detail.media.kind]} · ` : ""}
              {detail.silent ? "Silent · " : ""}
              {detail.protect ? "Protected · " : ""}
              Created {dateTime(b.createdAt, timeZone)}
            </p>
          </aside>
        </div>
      </PageSection>

      <Dialog open={cancelling} onOpenChange={setCancelling}>
        <DialogContent title="Cancel this broadcast?" description={`${plural(left, "person", "people")} haven’t had it yet and won’t. What already went out stays. This can’t be undone; you can duplicate it later.`}>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setCancelling(false)}>
              Keep going
            </Button>
            <Button variant="danger" loading={act.isPending && act.variables === "cancel"} onClick={() => run("cancel")}>
              <Ban /> Cancel it
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/**
 * A broadcast's page: the composer while it's a draft or scheduled, its progress once it has started. A new one keeps
 * the same composer when it's first saved and gets its id, so nothing in it (an upload under way) is lost.
 */
export function BroadcastPage({ id }: { id: string | null }) {
  const [current, setCurrent] = React.useState(id);
  const { data, error } = useBroadcast(current);
  const created = (next: string) => {
    setCurrent(next);
    window.history.replaceState(null, "", `/broadcasts/${next}`);
  };
  const editable = !data || ((data.broadcast.status === "draft" || data.broadcast.status === "scheduled") && !data.broadcast.orderNumber);
  if (id === null && editable) return <BroadcastEditor detail={data} onCreated={created} />;
  if (!data && !error)
    return (
      <PageSection>
        <Skeleton className="mb-6 h-24 w-2/3" />
        <Skeleton className="h-96" />
      </PageSection>
    );
  if (!data)
    return (
      <PageSection>
        <div className="relative border border-border">
          <Corners />
          <EmptyState
            icon={<Send />}
            title="Not found"
            description={errorMessage(error)}
            action={
              <Button asChild variant="secondary">
                <Link href="/broadcasts">
                  <ArrowLeft /> All broadcasts
                </Link>
              </Button>
            }
          />
        </div>
      </PageSection>
    );
  return editable ? <BroadcastEditor detail={data} onCreated={created} /> : <Progress detail={data} />;
}
