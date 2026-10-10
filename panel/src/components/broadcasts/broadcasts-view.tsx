"use client";

import { AlertTriangle, CalendarClock, Image as ImageIcon, Plus, Send, Store } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { PageHeader, PageSection } from "@/components/shell/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/data";
import { Corners } from "@/components/ui/marks";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TD, TH, THead, TRow } from "@/components/ui/table";
import { useBotScope } from "@/lib/bot-scope";
import {
  handled,
  segmentLine,
  statusLabels,
  statusTones,
  useBroadcasts,
  type BroadcastRow,
  type BroadcastTab,
} from "@/lib/broadcasts";
import { count } from "@/lib/format";
import { useMe } from "@/lib/session";
import { dateTime } from "@/lib/time";
import { cn } from "@/lib/utils";

/** Sent, failed or blocked, and still to go, as one bar: green for sent, the rest in their colours, then what's left. */
export function ProgressBar({ row, className }: { row: Pick<BroadcastRow, "audience" | "sent" | "failed" | "blocked" | "skipped" | "status">; className?: string }) {
  const total = Math.max(1, row.audience);
  const parts = [
    { value: row.sent, tone: "bg-green" },
    { value: row.blocked, tone: "bg-amber" },
    { value: row.failed + row.skipped, tone: "bg-rose" },
  ];
  return (
    <div className={cn("relative h-1.5 overflow-hidden rounded-full bg-muted", className)} role="progressbar" aria-valuemin={0} aria-valuemax={row.audience} aria-valuenow={handled(row)}>
      <div className="flex h-full">
        {parts.map((p, i) =>
          p.value > 0 ? (
            <span key={i} className={cn("h-full transition-[width] duration-700 ease-out", p.tone)} style={{ width: `${(p.value / total) * 100}%` }} />
          ) : null,
        )}
      </div>
      {row.status === "sending" && <span className="absolute inset-y-0 right-0 w-1/3 animate-pulse bg-gradient-to-l from-blue/20 to-transparent" />}
    </div>
  );
}

function When({ row, timeZone }: { row: BroadcastRow; timeZone: string }) {
  if (row.status === "scheduled" && row.scheduledAt)
    return (
      <span className="inline-flex items-center gap-1.5 text-blue-text">
        <CalendarClock className="size-3.5" /> {dateTime(row.scheduledAt, timeZone)}
      </span>
    );
  if (row.finishedAt) return <>{dateTime(row.finishedAt, timeZone)}</>;
  if (row.startedAt) return <>Since {dateTime(row.startedAt, timeZone)}</>;
  return <>Edited {dateTime(row.updatedAt, timeZone)}</>;
}

const empties: Record<BroadcastTab, string> = {
  all: "Write once, and every bot you pick sends it to its people, a few a second, always after its replies to people using it.",
  active: "Nothing is going out right now.",
  scheduled: "Nothing waits for a later time.",
  drafts: "No drafts. Start one and come back to it any time.",
  done: "Broadcasts that went out, or were cancelled, show here with their numbers.",
};

export function BroadcastsView() {
  const { data: me } = useMe();
  const { botId } = useBotScope();
  const [tab, setTab] = React.useState<BroadcastTab>("all");
  const { data, isLoading, isPlaceholderData } = useBroadcasts(tab, botId);
  const { data: all } = useBroadcasts("active", botId);
  const canManage = me?.user.role === "owner" || me?.user.role === "admin";
  const timeZone = me?.workspace.timeZone ?? "UTC";
  const sending = all?.filter((b) => b.status === "sending").length ?? 0;

  return (
    <>
      <PageHeader
        eyebrow={
          all ? (
            <Badge tone={sending ? "green" : "outline"} dot={!!sending} pulse={!!sending}>
              {sending ? `${sending} going out now` : "Nothing going out"}
            </Badge>
          ) : undefined
        }
        title="Broadcasts"
        description="Message everyone who started your bots, or just some of them: with their name, a picture or video and link buttons. Pause, resume or cancel while it goes; ad shop broadcasts show here too."
        actions={
          canManage ? (
            <Button asChild>
              <Link href="/broadcasts/new">
                <Plus /> New broadcast
              </Link>
            </Button>
          ) : undefined
        }
      />
      <PageSection>
        <div className="mb-5 max-w-full overflow-x-auto">
          <Segmented<BroadcastTab>
            label="Show"
            value={tab}
            onChange={setTab}
            options={[
              { value: "all", label: "All" },
              { value: "active", label: "Going out" },
              { value: "scheduled", label: "Scheduled" },
              { value: "drafts", label: "Drafts" },
              { value: "done", label: "Sent" },
            ]}
          />
        </div>
        <div className={cn("relative border border-border transition-opacity", isPlaceholderData && "opacity-60")}>
          <Corners />
          {isLoading || !data ? (
            <div className="grid gap-px">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-16 rounded-none" />
              ))}
            </div>
          ) : data.length === 0 ? (
            <EmptyState
              icon={<Send />}
              title={tab === "all" ? "No broadcasts yet" : "Nothing here"}
              description={empties[tab]}
              action={
                canManage && tab === "all" ? (
                  <Button asChild>
                    <Link href="/broadcasts/new">
                      <Plus /> New broadcast
                    </Link>
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <Table>
              <THead>
                <TH>Broadcast</TH>
                <TH className="hidden md:table-cell">Status</TH>
                <TH className="hidden lg:table-cell">Bots</TH>
                <TH className="w-[28%]">Reach</TH>
                <TH className="hidden xl:table-cell">When</TH>
              </THead>
              <tbody>
                {data.map((b) => (
                  <TRow key={b.id} href={`/broadcasts/${b.id}`}>
                    <TD className="max-w-[320px]">
                      <span className="flex items-center gap-2">
                        {b.orderNumber ? <Store className="size-3.5 shrink-0 text-violet-text" /> : null}
                        <span className="truncate font-medium">{b.name}</span>
                        {b.mediaKind && <ImageIcon className="size-3.5 shrink-0 text-subtle" />}
                      </span>
                      <span className="mt-0.5 block truncate text-[12px] text-muted-foreground">
                        {b.orderNumber ? `Ad shop · order #${b.orderNumber}` : segmentLine(b.segment)}
                      </span>
                    </TD>
                    <TD className="hidden md:table-cell">
                      <span className="grid justify-items-start gap-1">
                        <Badge tone={statusTones[b.status]} dot={b.status === "sending"} pulse={b.status === "sending"}>
                          {statusLabels[b.status]}
                        </Badge>
                        {b.problem && (
                          <span className="inline-flex max-w-[26ch] items-center gap-1 truncate text-[11.5px] text-amber-text">
                            <AlertTriangle className="size-3 shrink-0" /> {b.problem}
                          </span>
                        )}
                      </span>
                    </TD>
                    <TD className="hidden text-[12.5px] text-muted-foreground lg:table-cell">
                      {b.bots.map((bot) => `@${bot.username}`).join(", ") || "—"}
                    </TD>
                    <TD>
                      {b.startedAt ? (
                        <span className="grid gap-1.5">
                          <span className="text-[12.5px]">
                            <span className="font-display tabular text-[16px]">{count(b.sent)}</span>
                            <span className="text-muted-foreground"> of {count(b.audience)} sent</span>
                          </span>
                          <ProgressBar row={b} />
                        </span>
                      ) : (
                        <span className="text-[12.5px] text-muted-foreground">{b.status === "draft" ? "Not sent yet" : "Counted when it starts"}</span>
                      )}
                    </TD>
                    <TD className="hidden text-[12.5px] whitespace-nowrap text-muted-foreground xl:table-cell">
                      <When row={b} timeZone={timeZone} />
                    </TD>
                  </TRow>
                ))}
              </tbody>
            </Table>
          )}
        </div>
      </PageSection>
    </>
  );
}
