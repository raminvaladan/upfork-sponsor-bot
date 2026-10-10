"use client";

import { AlertTriangle, ArrowUpRight, Ban, CalendarClock, Image as ImageIcon, Megaphone, Pencil, Pin, Plus } from "lucide-react";
import { useSearchParams } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { PageHeader, PageSection } from "@/components/shell/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/data";
import { Corners } from "@/components/ui/marks";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TD, TH, THead, TRow } from "@/components/ui/table";
import { Tooltip } from "@/components/ui/tooltip";
import { errorMessage } from "@/lib/api";
import { useBotScope } from "@/lib/bot-scope";
import {
  cancelPost,
  postStatusLabels,
  postStatusTones,
  useChannelPosts,
  usePostMutation,
  type ChannelPost,
  type PostTab,
} from "@/lib/channel-posts";
import { useMe } from "@/lib/session";
import { dateTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { PostDialog } from "./post-dialog";

const empties: Record<PostTab, string> = {
  all: "Post a content to one of your channels with a Watch button, now or at a set time. Each post’s link carries a source tag, so Statistics show what it brought.",
  scheduled: "Nothing waits to go up.",
  posted: "Posts that went up show here with their link.",
  failed: "Nothing failed or was cancelled.",
};

function ChannelPostsPage() {
  const params = useSearchParams();
  const { data: me } = useMe();
  const { botId } = useBotScope();
  const [tab, setTab] = React.useState<PostTab>("all");
  const { data, isLoading, isPlaceholderData } = useChannelPosts(tab, botId);
  const canManage = me?.user.role === "owner" || me?.user.role === "admin";
  const timeZone = me?.workspace.timeZone ?? "UTC";
  // The content page's "Post to a channel" opens the dialog with its content picked.
  const [creating, setCreating] = React.useState(() => params.get("new") === "1");
  const start = params.get("content") && params.get("bot") ? { contentId: params.get("content")!, botId: params.get("bot")! } : undefined;
  const [editing, setEditing] = React.useState<ChannelPost | null>(null);
  const cancel = usePostMutation((id: string) => cancelPost(id));

  return (
    <>
      <PageHeader
        title="Channel posts"
        description="Posts in your own channels with a Watch button that opens a content in your bot: now, or at the time you pick, pinned if you like."
        actions={
          canManage ? (
            <Button onClick={() => setCreating(true)}>
              <Plus /> New post
            </Button>
          ) : undefined
        }
      />
      <PageSection>
        <div className="mb-5 max-w-full overflow-x-auto">
          <Segmented<PostTab>
            label="Show"
            value={tab}
            onChange={setTab}
            options={[
              { value: "all", label: "All" },
              { value: "scheduled", label: "Scheduled" },
              { value: "posted", label: "Posted" },
              { value: "failed", label: "Failed or cancelled" },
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
              icon={<Megaphone />}
              title={tab === "all" ? "No posts yet" : "Nothing here"}
              description={empties[tab]}
              action={
                canManage && tab === "all" ? (
                  <Button onClick={() => setCreating(true)}>
                    <Plus /> New post
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <Table>
              <THead>
                <TH>Post</TH>
                <TH className="hidden md:table-cell">Channel</TH>
                <TH className="hidden sm:table-cell">When</TH>
                <TH>Status</TH>
                <TH />
              </THead>
              <tbody>
                {data.map((p) => (
                  <TRow key={p.id} onClick={p.status === "scheduled" && canManage ? () => setEditing(p) : p.link ? () => window.open(p.link!, "_blank", "noreferrer") : undefined}>
                    <TD className="max-w-[300px]">
                      <span className="flex items-center gap-2">
                        <span className="truncate font-medium">{p.contentTitle}</span>
                        {p.hasCover && <ImageIcon className="size-3.5 shrink-0 text-subtle" />}
                        {p.pin && <Pin className="size-3.5 shrink-0 text-subtle" />}
                      </span>
                      <span className="mt-0.5 block truncate font-mono text-[11.5px] text-muted-foreground">
                        {p.contentCode}
                        {p.source ? `-${p.source}` : ""} · @{p.botUsername}
                      </span>
                    </TD>
                    <TD className="hidden md:table-cell">
                      <span className="block truncate">{p.chatTitle}</span>
                      {p.chatUsername && <span className="block text-[12px] text-muted-foreground">@{p.chatUsername}</span>}
                    </TD>
                    <TD className="hidden text-[12.5px] whitespace-nowrap sm:table-cell">
                      {p.status === "scheduled" ? (
                        <span className="inline-flex items-center gap-1.5 text-blue-text">
                          <CalendarClock className="size-3.5" /> {dateTime(p.postAt, timeZone)}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">{dateTime(p.postedAt ?? p.postAt, timeZone)}</span>
                      )}
                    </TD>
                    <TD>
                      <span className="grid justify-items-start gap-1">
                        <Badge tone={postStatusTones[p.status]} dot pulse={p.status === "sending"}>
                          {postStatusLabels[p.status]}
                        </Badge>
                        {p.problem && (
                          <Tooltip content={p.problem}>
                            <span className="inline-flex max-w-[28ch] items-center gap-1 truncate text-[11.5px] text-amber-text">
                              <AlertTriangle className="size-3 shrink-0" /> {p.problem}
                            </span>
                          </Tooltip>
                        )}
                      </span>
                    </TD>
                    <TD align="right">
                      <span className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                        {p.link && (
                          <Button asChild size="sm" variant="ghost">
                            <a href={p.link} target="_blank" rel="noreferrer">
                              Open <ArrowUpRight />
                            </a>
                          </Button>
                        )}
                        {canManage && p.status === "scheduled" && (
                          <>
                            <Button size="icon-sm" variant="ghost" aria-label="Change it" onClick={() => setEditing(p)}>
                              <Pencil />
                            </Button>
                            <Button
                              size="icon-sm"
                              variant="danger-ghost"
                              aria-label="Cancel it"
                              loading={cancel.isPending && cancel.variables === p.id}
                              onClick={() =>
                                cancel.mutate(p.id, {
                                  onSuccess: () => toast.success("Cancelled"),
                                  onError: (e) => toast.error(errorMessage(e)),
                                })
                              }
                            >
                              <Ban />
                            </Button>
                          </>
                        )}
                      </span>
                    </TD>
                  </TRow>
                ))}
              </tbody>
            </Table>
          )}
        </div>
      </PageSection>

      {creating && (
        <PostDialog
          open
          start={start}
          onOpenChange={(open) => {
            setCreating(open);
            if (!open && params.get("new")) window.history.replaceState(null, "", "/channel-posts");
          }}
        />
      )}
      {editing && <PostDialog open post={editing} onOpenChange={(open) => !open && setEditing(null)} />}
    </>
  );
}

export function ChannelPostsView() {
  return (
    <React.Suspense>
      <ChannelPostsPage />
    </React.Suspense>
  );
}
