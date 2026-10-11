"use client";

import { AlertTriangle, ArrowUpRight, Ban, CalendarClock, Image as ImageIcon, Megaphone, Pencil, Pin, Plus } from "lucide-react";
import { useSearchParams } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { useLang } from "@/components/i18n/lang-provider";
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
import { cancelPost, postStatusLabel, postStatusTones, useChannelPosts, usePostMutation, type ChannelPost, type PostTab } from "@/lib/channel-posts";
import { ltr, type Copy } from "@/lib/i18n";
import { useMe } from "@/lib/session";
import { dateTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { PostDialog } from "./post-dialog";

const COPY: Copy<{
  empties: Record<PostTab, string>;
  title: string;
  description: string;
  newPost: string;
  show: string;
  tabs: Record<PostTab, string>;
  none: string;
  nothingHere: string;
  head: { post: string; channel: string; when: string; status: string };
  open: string;
  change: string;
  cancel: string;
  cancelled: string;
}> = {
  en: {
    empties: {
      all: "Post a content to one of your channels with a Watch button, now or at a set time. Each post’s link carries a source tag, so Statistics show what it brought.",
      scheduled: "Nothing waits to go up.",
      posted: "Posts that went up show here with their link.",
      failed: "Nothing failed or was cancelled.",
    },
    title: "Channel posts",
    description: "Posts in your own channels with a Watch button that opens a content in your bot: now, or at the time you pick, pinned if you like.",
    newPost: "New post",
    show: "Show",
    tabs: { all: "All", scheduled: "Scheduled", posted: "Posted", failed: "Failed or cancelled" },
    none: "No posts yet",
    nothingHere: "Nothing here",
    head: { post: "Post", channel: "Channel", when: "When", status: "Status" },
    open: "Open",
    change: "Change it",
    cancel: "Cancel it",
    cancelled: "Cancelled",
  },
  fa: {
    empties: {
      all: "یک محتوا را با دکمهٔ Watch در یکی از کانال‌هایتان پست کنید، همین حالا یا در زمانی مشخص. لینک هر پست یک برچسب منبع دارد، تا آمار نشان دهد چه آورده.",
      scheduled: "چیزی منتظر انتشار نیست.",
      posted: "پست‌های منتشرشده اینجا با لینکشان دیده می‌شوند.",
      failed: "چیزی ناموفق یا لغو نشده.",
    },
    title: "پست‌های کانال",
    description: "پست در کانال‌های خودتان با دکمهٔ Watch که یک محتوا را در ربات شما باز می‌کند: همین حالا، یا در زمانی که انتخاب می‌کنید، و اگر بخواهید سنجاق‌شده.",
    newPost: "پست جدید",
    show: "نمایش",
    tabs: { all: "همه", scheduled: "زمان‌بندی‌شده", posted: "منتشرشده", failed: "ناموفق یا لغوشده" },
    none: "هنوز پستی نیست",
    nothingHere: "اینجا چیزی نیست",
    head: { post: "پست", channel: "کانال", when: "زمان", status: "وضعیت" },
    open: "باز کردن",
    change: "تغییر",
    cancel: "لغو",
    cancelled: "لغو شد",
  },
};

function ChannelPostsPage() {
  const lang = useLang();
  const t = COPY[lang];
  const params = useSearchParams();
  const { data: me } = useMe();
  const { botId } = useBotScope();
  const [tab, setTab] = React.useState<PostTab>("all");
  const { data, isLoading, isPlaceholderData } = useChannelPosts(tab, botId);
  const canManage = !!me?.user.can.operate;
  const timeZone = me?.workspace.timeZone ?? "UTC";
  // The content page's "Post to a channel" opens the dialog with its content picked.
  const [creating, setCreating] = React.useState(() => params.get("new") === "1");
  const start = params.get("content") && params.get("bot") ? { contentId: params.get("content")!, botId: params.get("bot")! } : undefined;
  const [editing, setEditing] = React.useState<ChannelPost | null>(null);
  const cancel = usePostMutation((id: string) => cancelPost(id));

  return (
    <>
      <PageHeader
        title={t.title}
        description={t.description}
        actions={
          canManage ? (
            <Button onClick={() => setCreating(true)}>
              <Plus /> {t.newPost}
            </Button>
          ) : undefined
        }
      />
      <PageSection>
        <div className="mb-5 max-w-full overflow-x-auto">
          <Segmented<PostTab>
            label={t.show}
            value={tab}
            onChange={setTab}
            options={(["all", "scheduled", "posted", "failed"] as const).map((value) => ({ value, label: t.tabs[value] }))}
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
              title={tab === "all" ? t.none : t.nothingHere}
              description={t.empties[tab]}
              action={
                canManage && tab === "all" ? (
                  <Button onClick={() => setCreating(true)}>
                    <Plus /> {t.newPost}
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <Table>
              <THead>
                <TH>{t.head.post}</TH>
                <TH className="hidden md:table-cell">{t.head.channel}</TH>
                <TH className="hidden sm:table-cell">{t.head.when}</TH>
                <TH>{t.head.status}</TH>
                <TH />
              </THead>
              <tbody>
                {data.map((p) => (
                  <TRow key={p.id} onClick={p.status === "scheduled" && canManage ? () => setEditing(p) : p.link ? () => window.open(p.link!, "_blank", "noreferrer") : undefined}>
                    <TD className="max-w-[300px]">
                      <span className="flex items-center gap-2">
                        <span className="truncate font-medium">
                          <bdi>{p.contentTitle}</bdi>
                        </span>
                        {p.hasCover && <ImageIcon className="size-3.5 shrink-0 text-subtle" />}
                        {p.pin && <Pin className="size-3.5 shrink-0 text-subtle" />}
                      </span>
                      <span className="mt-0.5 block truncate font-mono text-[11.5px] text-muted-foreground">
                        <span dir="ltr">
                          {p.contentCode}
                          {p.source ? `-${p.source}` : ""} · @{p.botUsername}
                        </span>
                      </span>
                    </TD>
                    <TD className="hidden md:table-cell">
                      <span className="block truncate">
                        <bdi>{p.chatTitle}</bdi>
                      </span>
                      {p.chatUsername && <span className="block text-[12px] text-muted-foreground">{lang === "fa" ? ltr(`@${p.chatUsername}`) : `@${p.chatUsername}`}</span>}
                    </TD>
                    <TD className="hidden text-[12.5px] whitespace-nowrap sm:table-cell">
                      {p.status === "scheduled" ? (
                        <span className="inline-flex items-center gap-1.5 text-blue-text">
                          <CalendarClock className="size-3.5" /> {dateTime(p.postAt, timeZone, lang)}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">{dateTime(p.postedAt ?? p.postAt, timeZone, lang)}</span>
                      )}
                    </TD>
                    <TD>
                      <span className="grid justify-items-start gap-1">
                        <Badge tone={postStatusTones[p.status]} dot pulse={p.status === "sending"}>
                          {postStatusLabel(p.status, lang)}
                        </Badge>
                        {p.problem && (
                          <Tooltip content={p.problem}>
                            <span className="inline-flex max-w-[28ch] items-center gap-1 truncate text-[11.5px] text-amber-text">
                              <AlertTriangle className="size-3 shrink-0" /> <bdi>{p.problem}</bdi>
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
                              {t.open} <ArrowUpRight />
                            </a>
                          </Button>
                        )}
                        {canManage && p.status === "scheduled" && (
                          <>
                            <Button size="icon-sm" variant="ghost" aria-label={t.change} onClick={() => setEditing(p)}>
                              <Pencil />
                            </Button>
                            <Button
                              size="icon-sm"
                              variant="danger-ghost"
                              aria-label={t.cancel}
                              loading={cancel.isPending && cancel.variables === p.id}
                              onClick={() =>
                                cancel.mutate(p.id, {
                                  onSuccess: () => toast.success(t.cancelled),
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
