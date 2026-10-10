"use client";

import { ArrowLeft, Copy, ExternalLink, Lock, Megaphone, MoreHorizontal, Tag, Timer, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { PageHeader, PageSection } from "@/components/shell/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/data";
import { Dialog, DialogClose, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { FieldRow } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Corners, IconTile } from "@/components/ui/marks";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { Segmented } from "@/components/ui/segmented";
import { Combobox, Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/toggle";
import { Tooltip } from "@/components/ui/tooltip";
import { api, ApiError, errorMessage } from "@/lib/api";
import {
  bytes,
  clockDuration,
  itemsLabel,
  maxViewSeconds,
  shortDuration,
  useContentDetail,
  useContentMutation,
  useContentPage,
  type ContentDetail,
  type ContentRow,
  type ViewMode,
} from "@/lib/content";
import { count, relativeTime, shortDate } from "@/lib/format";
import { useMe } from "@/lib/session";
import { cn } from "@/lib/utils";
import { KindIcon, kindTones } from "./kind-icon";

function copy(text: string, what: string) {
  navigator.clipboard.writeText(text).then(
    () => toast.success(`${what} copied`),
    () => toast.error("Couldn't copy; select it and copy by hand."),
  );
}

const presets = [5 * 60, 15 * 60, 30 * 60, 3600, 6 * 3600, 24 * 3600];

const expiryChoices = [
  { value: "keep", label: "" },
  { value: "never", label: "Never" },
  { value: "1", label: "In 1 day" },
  { value: "3", label: "In 3 days" },
  { value: "7", label: "In a week" },
  { value: "30", label: "In 30 days" },
];

function Cell({ title, aside, children, className }: { title: string; aside?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("bg-background px-6 py-6 sm:px-7", className)}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="font-mono text-xs tracking-wide text-subtle uppercase">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Settings({ content, canManage, timeZone }: { content: ContentRow; canManage: boolean; timeZone: string }) {
  const [title, setTitle] = React.useState(content.title);
  const [category, setCategory] = React.useState(content.category ?? "");
  const [mode, setMode] = React.useState<ViewMode>(content.viewMode);
  const [seconds, setSeconds] = React.useState<number>(content.viewSeconds ?? 30 * 60);
  const [custom, setCustom] = React.useState(false);
  const [protect, setProtect] = React.useState(content.protect);
  const [gated, setGated] = React.useState(content.gated);
  const [active, setActive] = React.useState(content.active);
  const [expiry, setExpiry] = React.useState("keep");
  const { data: page } = useContentPage({ bot: content.botId, q: "", category: null, state: "all", page: 1 });

  const save = useContentMutation<void>(() => {
    const body: Record<string, unknown> = { title, category, viewMode: mode, viewSeconds: mode === "timed" ? seconds : null, protect, gated, active };
    if (expiry === "never") body.clearExpiry = true;
    else if (expiry !== "keep") body.expiresAt = new Date(Date.now() + Number(expiry) * 86_400_000).toISOString();
    return api<ContentRow>(`/content/${content.id}`, { method: "PUT", body });
  });
  const errors = save.error instanceof ApiError ? save.error.fields : {};

  const dirty =
    title.trim() !== content.title ||
    (category.trim() || null) !== content.category ||
    mode !== content.viewMode ||
    (mode === "timed" && seconds !== content.viewSeconds) ||
    protect !== content.protect ||
    gated !== content.gated ||
    active !== content.active ||
    expiry !== "keep";

  const categoryOptions = [...new Set([...(page?.categories ?? []), ...(category ? [category] : [])])].map((c) => ({ value: c, label: c }));
  const keepLabel = content.expiresAt ? `Keep: ${shortDate(content.expiresAt, timeZone)}` : "Never";
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.round((seconds % 3600) / 60);

  return (
    <section className="relative border border-border">
      <Corners />
      <div className="border-b border-border px-6 py-5 sm:px-8">
        <h2 className="font-display text-[24px] font-medium">How it&rsquo;s handed out</h2>
        <p className="mt-1 text-[13.5px] text-muted-foreground">Changes apply to everyone who opens the link from now on.</p>
      </div>
      <fieldset disabled={!canManage} className="divide-y divide-border">
        <FieldRow label="Title" description="Shown in the panel and on the post the bot makes for your channel." error={errors.title}>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
        </FieldRow>
        <FieldRow label="Category" description="Group content to filter the library, and later the statistics." error={errors.category}>
          <Combobox
            value={category || undefined}
            onValueChange={setCategory}
            onCreate={setCategory}
            options={categoryOptions}
            placeholder="No category"
            searchPlaceholder="Type a category…"
            emptyText="Type a name to create one."
            disabled={!canManage}
          />
        </FieldRow>
        <FieldRow
          label="Viewing"
          description="Timed views are deleted from the visitor's chat when the time is up. Telegram allows this for up to 48 hours."
          error={errors.viewSeconds}
        >
          <Segmented<ViewMode>
            label="Viewing"
            value={mode}
            onChange={setMode}
            options={[
              { value: "stays", label: "Stays" },
              { value: "timed", label: "Disappears", icon: <Timer /> },
            ]}
          />
          {mode === "timed" && (
            <div className="mt-2 grid gap-3">
              <div className="flex flex-wrap gap-1.5">
                {presets.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => {
                      setSeconds(p);
                      setCustom(false);
                    }}
                    className={cn(
                      "focus-ring h-8 rounded-full border px-3 text-[12.5px] transition-colors",
                      !custom && seconds === p ? "border-foreground bg-foreground text-background" : "border-border hover:bg-muted",
                    )}
                  >
                    {shortDuration(p)}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setCustom(true)}
                  className={cn(
                    "focus-ring h-8 rounded-full border px-3 text-[12.5px] transition-colors",
                    custom || !presets.includes(seconds) ? "border-foreground bg-foreground text-background" : "border-border hover:bg-muted",
                  )}
                >
                  Other…
                </button>
              </div>
              {(custom || !presets.includes(seconds)) && (
                <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
                  <Input
                    type="number"
                    min={0}
                    max={47}
                    value={hours}
                    onChange={(e) => setSeconds(Math.min(maxViewSeconds, Math.max(0, Number(e.target.value)) * 3600 + minutes * 60))}
                    className="w-20"
                    aria-label="Hours"
                  />
                  h
                  <Input
                    type="number"
                    min={0}
                    max={59}
                    value={minutes}
                    onChange={(e) => setSeconds(Math.min(maxViewSeconds, hours * 3600 + Math.min(59, Math.max(0, Number(e.target.value))) * 60))}
                    className="w-20"
                    aria-label="Minutes"
                  />
                  min
                </div>
              )}
            </div>
          )}
        </FieldRow>
        <FieldRow label="Protection" description="Telegram hides Forward and Save for these files. Screenshots are up to the phone.">
          <label className="flex items-center gap-3 text-[13.5px]">
            <Switch checked={protect} onCheckedChange={setProtect} /> Stop forwarding and saving
          </label>
        </FieldRow>
        <FieldRow label="Gate" description="Off for teasers and free samples: anyone who opens the link gets it, without joining.">
          <label className="flex items-center gap-3 text-[13.5px]">
            <Switch checked={gated} onCheckedChange={setGated} /> Visitors join the channels first
          </label>
        </FieldRow>
        <FieldRow label="Link" description="Switched off, the link answers that it isn't active any more.">
          <label className="flex items-center gap-3 text-[13.5px]">
            <Switch checked={active} onCheckedChange={setActive} /> The link is live
          </label>
        </FieldRow>
        <FieldRow label="Ends" description="After this the link stops working by itself.">
          <Select
            value={expiry}
            onValueChange={setExpiry}
            options={expiryChoices.map((c) => (c.value === "keep" ? { ...c, label: keepLabel } : c))}
          />
        </FieldRow>
      </fieldset>
      {canManage && (
        <div className="flex items-center justify-between gap-4 border-t border-border bg-muted/40 px-6 py-3.5 sm:px-8">
          <span className="text-[12.5px] text-muted-foreground">{dirty ? "You have unsaved changes." : "Everything is saved."}</span>
          <Button
            size="sm"
            disabled={!dirty}
            loading={save.isPending}
            onClick={() =>
              save.mutate(undefined, {
                onSuccess: () => {
                  setExpiry("keep");
                  toast.success("Saved");
                },
                onError: (e) => !(e instanceof ApiError && e.code === "invalid") && toast.error(errorMessage(e)),
              })
            }
          >
            Save changes
          </Button>
        </div>
      )}
    </section>
  );
}

function LinkCell({ content }: { content: ContentRow }) {
  const [tag, setTag] = React.useState("");
  const clean = tag.replace(/[^A-Za-z0-9_]/g, "").slice(0, 32);
  const tagged = clean ? `${content.link}-${clean}` : null;
  return (
    <Cell title="Link">
      <button
        type="button"
        onClick={() => copy(content.link, "Link")}
        className="focus-ring group flex w-full items-start gap-3 rounded-xl border border-border bg-muted/40 px-4 py-3 text-left transition-colors hover:bg-muted"
      >
        <span className="min-w-0 flex-1 font-mono text-[13px] break-all">{content.link}</span>
        <Copy className="mt-0.5 size-4 shrink-0 text-muted-foreground group-hover:text-foreground" />
      </button>
      <div className="mt-5 grid gap-2">
        <label htmlFor="source-tag" className="flex items-center gap-2 text-[13px] font-medium">
          <Tag className="size-3.5 text-muted-foreground" /> A link per channel
        </label>
        <Input id="source-tag" value={tag} onChange={(e) => setTag(e.target.value)} placeholder="The channel's name" />
        <p className="text-[12.5px] leading-relaxed text-muted-foreground">
          Add a tag and use that link in one channel: the numbers below then show which channel brings people.
        </p>
        {tagged && (
          <button
            type="button"
            onClick={() => copy(tagged, "Tagged link")}
            className="focus-ring flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-left font-mono text-[12px] break-all hover:bg-muted"
          >
            <span className="min-w-0 flex-1">{tagged}</span>
            <Copy className="size-3.5 shrink-0 text-muted-foreground" />
          </button>
        )}
      </div>
    </Cell>
  );
}

function PostCell({ content }: { content: ContentRow }) {
  const text = `${content.title}\n\n▶️ Watch: ${content.link}`;
  return (
    <Cell
      title="Post for your channel"
      aside={
        <span className="flex gap-1.5">
          <Button size="sm" variant="secondary" className="h-7 px-2.5 text-xs" onClick={() => copy(text, "Post text")}>
            <Copy /> Copy text
          </Button>
          <Button asChild size="sm" className="h-7 px-2.5 text-xs">
            <Link href={`/channel-posts?new=1&content=${content.id}&bot=${content.botId}`}>
              <Megaphone /> Post it
            </Link>
          </Button>
        </span>
      }
    >
      <div className="rounded-2xl bg-[radial-gradient(var(--border)_1px,transparent_1px)] [background-size:14px_14px] p-3">
        <div className="max-w-[320px] overflow-hidden rounded-2xl rounded-bl-md border border-border bg-card shadow-soft">
          <div className="px-3.5 pt-3 pb-2.5">
            <div className="text-[14px] font-semibold">{content.title}</div>
            <div className="mt-1 text-[13px] text-muted-foreground">Tap Watch to get it from @{content.botUsername}.</div>
          </div>
          <div className="border-t border-border px-3 py-2 text-center text-[13px] font-medium text-blue-text">▶️ Watch</div>
        </div>
      </div>
      <p className="mt-3 text-[12.5px] leading-relaxed text-muted-foreground">
        The bot sent this post to the uploader right after the upload: forwarding it keeps the Watch button.
      </p>
    </Cell>
  );
}

function NumbersCell({ detail }: { detail: ContentDetail }) {
  const max = Math.max(1, ...detail.deliveriesByDay.map((d) => d.count));
  return (
    <Cell title="Delivered">
      <div className="flex items-end gap-6">
        <div>
          <div className="font-display tabular text-[44px] leading-none font-medium">{count(detail.content.deliveries)}</div>
          <div className="mt-1.5 text-[12.5px] text-muted-foreground">in all · {count(detail.deliveriesToday)} today</div>
        </div>
        <div className="flex h-12 flex-1 items-end gap-[3px]" aria-label="Deliveries per day, last 14 days">
          {detail.deliveriesByDay.map((d) => (
            <Tooltip key={d.day} content={`${d.count} on ${new Date(`${d.day}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}`}>
              <span
                className={cn("flex-1 rounded-sm", d.count ? "bg-blue" : "bg-border")}
                style={{ height: `${Math.max(8, (d.count / max) * 100)}%` }}
              />
            </Tooltip>
          ))}
        </div>
      </div>
      {detail.timedPending > 0 && (
        <p className="mt-4 flex items-center gap-2 text-[12.5px] text-amber-text">
          <Timer className="size-3.5" /> {count(detail.timedPending)} timed {detail.timedPending === 1 ? "view is" : "views are"} still open
        </p>
      )}
      {detail.sources.length > 0 && (
        <ul className="mt-5 divide-y divide-border border-t border-border">
          {detail.sources.map((s) => (
            <li key={s.source} className="flex items-center justify-between py-2 text-[13px]">
              <span className={cn("font-mono text-[12px]", !s.source && "font-sans text-muted-foreground")}>{s.source || "No tag"}</span>
              <span className="tabular">{count(s.count)}</span>
            </li>
          ))}
        </ul>
      )}
    </Cell>
  );
}

function Items({ detail }: { detail: ContentDetail }) {
  return (
    <section className="relative border border-border">
      <Corners />
      <div className="border-b border-border px-6 py-5 sm:px-8">
        <h2 className="font-display text-[24px] font-medium">What&rsquo;s inside</h2>
        <p className="mt-1 text-[13.5px] text-muted-foreground">Sent in this order. Albums go out as albums.</p>
      </div>
      <ol className="divide-y divide-border">
        {detail.items.map((item) => (
          <li key={item.position} className="flex items-center gap-4 px-6 py-3.5 sm:px-8">
            <span className="w-5 text-right font-mono text-[12px] text-subtle">{item.position + 1}</span>
            <IconTile tone={kindTones[item.kind] ?? "neutral"} className="size-8 [&_svg]:size-4">
              <KindIcon kind={item.kind} />
            </IconTile>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[14px]">
                {item.fileName ?? (item.text ? item.text.split("\n")[0] : itemsLabel(item.kind, 1).replace(/^1 /, "").replace(/^./, (c) => c.toUpperCase()))}
              </div>
              {item.fileName && item.text && <div className="truncate text-[12.5px] text-muted-foreground">{item.text.split("\n")[0]}</div>}
            </div>
            {item.inAlbum && <Badge tone="violet">Album</Badge>}
            <span className="hidden w-16 text-right font-mono text-[12px] text-muted-foreground sm:block">{item.duration ? clockDuration(item.duration) : ""}</span>
            <span className="w-20 text-right font-mono text-[12px] text-muted-foreground">{item.fileSize ? bytes(item.fileSize) : ""}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function ContentDetailView({ id }: { id: string }) {
  const router = useRouter();
  const { data: detail, isLoading, error } = useContentDetail(id);
  const { data: me } = useMe();
  const canManage = me?.user.role === "owner" || me?.user.role === "admin";
  const [removing, setRemoving] = React.useState(false);
  const remove = useContentMutation<void, void>(() => api<void>(`/content/${id}`, { method: "DELETE" }));

  React.useEffect(() => {
    if (detail) document.title = `${detail.content.title} · Sponsor Bot`;
  }, [detail]);

  if (error instanceof ApiError && error.status === 404)
    return (
      <PageSection className="py-24">
        <EmptyState
          icon={<Trash2 />}
          title="This content is gone"
          description="It was deleted. Its link answers that it isn't active any more."
          action={
            <Button asChild variant="secondary">
              <Link href="/content">
                <ArrowLeft /> All content
              </Link>
            </Button>
          }
        />
      </PageSection>
    );

  if (isLoading || !detail || !me)
    return (
      <div className="grid gap-4 px-6 pt-12 sm:px-8 lg:px-10">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-11 w-96" />
        <Skeleton className="h-4 w-80" />
      </div>
    );

  const c = detail.content;
  const state = !c.active ? <Badge tone="neutral" dot>Off</Badge> : !c.available ? <Badge tone="rose" dot>Expired</Badge> : <Badge tone="green" dot>Live</Badge>;

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <Link href="/content" className="focus-ring inline-flex items-center gap-1.5 rounded hover:text-foreground">
              <ArrowLeft className="size-3.5" /> Content
            </Link>
            <span className="text-border-strong">/</span>
            {state}
            {c.viewMode === "timed" && c.viewSeconds ? (
              <Badge tone="amber">
                <Timer /> {shortDuration(c.viewSeconds)}
              </Badge>
            ) : null}
            {c.protect && (
              <Badge tone="outline">
                <Lock /> Protected
              </Badge>
            )}
            {!c.gated && <Badge tone="violet">No gate</Badge>}
          </>
        }
        title={
          <span className="flex items-center gap-4">
            <IconTile tone={kindTones[c.kind] ?? "neutral"} className="size-12 [&_svg]:size-6">
              <KindIcon kind={c.kind} />
            </IconTile>
            <span className="min-w-0">{c.title}</span>
          </span>
        }
        description={
          <>
            <span className="font-mono text-[14px] text-foreground">@{c.botUsername}</span>
            <span className="mx-2 text-border-strong">·</span>
            {itemsLabel(c.kind, c.itemCount)}
            {c.totalBytes > 0 && `, ${bytes(c.totalBytes)}`}
            <span className="mx-2 text-border-strong">·</span>
            uploaded {detail.uploadedByName ? `by ${detail.uploadedByName} ` : ""}
            {relativeTime(c.createdAt)}
          </>
        }
        actions={
          <>
            <Button variant="secondary" onClick={() => copy(c.link, "Link")}>
              <Copy /> Copy link
            </Button>
            <Tooltip content="Opens the bot with this link, as a visitor would">
              <Button asChild variant="secondary">
                <a href={c.link} target="_blank" rel="noreferrer">
                  <ExternalLink /> Try it
                </a>
              </Button>
            </Tooltip>
            {canManage && (
              <Menu>
                <MenuTrigger asChild>
                  <Button variant="secondary" size="icon" aria-label="More actions">
                    <MoreHorizontal />
                  </Button>
                </MenuTrigger>
                <MenuContent align="end">
                  <MenuItem tone="danger" onSelect={() => setRemoving(true)}>
                    <Trash2 /> Delete content
                  </MenuItem>
                </MenuContent>
              </Menu>
            )}
          </>
        }
      />

      <PageSection>
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <div className="grid min-w-0 content-start gap-8">
            <Settings key={`${c.id}-${c.title}-${c.viewMode}-${c.viewSeconds}-${c.protect}-${c.gated}-${c.active}-${c.category}-${c.expiresAt}`} content={c} canManage={canManage} timeZone={me.workspace.timeZone} />
            <Items detail={detail} />
          </div>
          <div className="relative min-w-0 self-start border border-border">
            <Corners />
            <div className="divide-y divide-border">
              <LinkCell content={c} />
              <PostCell content={c} />
              <NumbersCell detail={detail} />
            </div>
          </div>
        </div>
      </PageSection>

      <Dialog open={removing} onOpenChange={setRemoving}>
        <DialogContent
          title="Delete this content?"
          description="Its link stops working at once and answers that it isn't active any more. Files already delivered stay in people's chats, unless their timed view ends them."
        >
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="ghost">Keep it</Button>
            </DialogClose>
            <Button
              variant="danger"
              loading={remove.isPending}
              onClick={() =>
                remove.mutate(undefined, {
                  onSuccess: () => {
                    toast.success("Deleted");
                    router.replace("/content");
                  },
                  onError: (e) => toast.error(errorMessage(e)),
                })
              }
            >
              <Trash2 /> Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
