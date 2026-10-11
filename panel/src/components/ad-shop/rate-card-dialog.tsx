"use client";

import { ArrowUpRight, Check, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";
import { BotAvatar } from "@/components/bots/bot-avatar";
import { ChatPreview } from "@/components/bots/chat-preview";
import { ChannelAvatar } from "@/components/channels/channel-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Combobox } from "@/components/ui/select";
import { Checkbox, Switch } from "@/components/ui/toggle";
import { Tooltip } from "@/components/ui/tooltip";
import { api, ApiError, errorMessage } from "@/lib/api";
import {
  cardAsks,
  cardTerms,
  kindLabels,
  kindLines,
  needLabels,
  useAdShopMutation,
  usdt,
  type AdKind,
  type AdQuestion,
  type Need,
  type PostChannel,
  type RateCard,
  type RateCardInput,
} from "@/lib/ad-shop";
import type { BotSummary } from "@/lib/bots";
import { cn } from "@/lib/utils";
import { kindIcons, kindTones, PickChips } from "./parts";

const kinds: AdKind[] = ["channelPost", "gateSponsorship", "broadcast"];
const stayChoices = ["stays", "6", "12", "24", "47", "custom"] as const;
type StayChoice = (typeof stayChoices)[number];

const tileTones = {
  blue: "text-blue-text bg-blue-soft",
  violet: "text-violet-text bg-violet-soft",
  green: "text-green-text bg-green-soft",
} as const;

function Section({ title, hint, children, aside }: { title: string; hint?: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section className="grid gap-3 border-t border-border pt-5 first:border-t-0 first:pt-0">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h3 className="font-mono text-[11px] tracking-wide text-subtle uppercase">{title}</h3>
          {hint && <p className="mt-1 text-[12.5px] text-muted-foreground">{hint}</p>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

function NeedRow({ label, value, onChange, children, error }: { label: string; value: Need; onChange: (v: Need) => void; children?: React.ReactNode; error?: string }) {
  return (
    <div className="grid gap-2 rounded-xl border border-border px-3.5 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[13.5px] font-medium">{label}</span>
        <Segmented<Need>
          label={label}
          size="sm"
          value={value}
          onChange={onChange}
          options={(["required", "optional", "none"] as const).map((n) => ({ value: n, label: needLabels[n] }))}
        />
      </div>
      {value !== "none" && children}
      {error && <p className="text-[12.5px] text-rose-text">{error}</p>}
    </div>
  );
}

/** Text for the preview: Telegram HTML with the owner's words escaped (and no braces taken for variables). */
function esc(text: string) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\{/g, "&#123;");
}

const numberOrNull = (text: string) => (text.trim() === "" ? null : Number(text));

/**
 * New or changed rate card: what it sells, its price, which bots sell it, what the advertiser hands over, and the
 * owner's own questions. The right side shows the card as the bot's ad shop will list it.
 */
export function RateCardDialog({
  open,
  onOpenChange,
  editing,
  startKind,
  bots,
  channels,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: RateCard | null;
  startKind?: AdKind;
  bots: BotSummary[];
  channels: PostChannel[];
}) {
  const [loaded, setLoaded] = React.useState<string | null>(null);
  const [kind, setKind] = React.useState<AdKind>("channelPost");
  const [name, setName] = React.useState("");
  const [price, setPrice] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [botIds, setBotIds] = React.useState<string[]>([]);
  const [channelId, setChannelId] = React.useState<string | null>(null);
  const [stay, setStay] = React.useState<StayChoice>("24");
  const [stayCustom, setStayCustom] = React.useState("");
  const [pinned, setPinned] = React.useState(false);
  const [pinHours, setPinHours] = React.useState("6");
  const [by, setBy] = React.useState<"days" | "joins">("days");
  const [amount, setAmount] = React.useState("7");
  const [textNeed, setTextNeed] = React.useState<Need>("required");
  const [textLimit, setTextLimit] = React.useState("1024");
  const [mediaNeed, setMediaNeed] = React.useState<Need>("optional");
  const [allowPhoto, setAllowPhoto] = React.useState(true);
  const [allowVideo, setAllowVideo] = React.useState(true);
  const [linkNeed, setLinkNeed] = React.useState<Need>("optional");
  const [questions, setQuestions] = React.useState<AdQuestion[]>([]);
  const [active, setActive] = React.useState(true);

  const usable = channels.filter((c) => c.canPost);
  const key = open ? `${editing?.id ?? "new"}:${startKind ?? ""}` : null;
  if (key !== loaded) {
    setLoaded(key);
    if (key) {
      const c = editing;
      setKind(c?.kind ?? startKind ?? "channelPost");
      setName(c?.name ?? "");
      setPrice(c ? String(c.price) : "");
      setDescription(c?.description ?? "");
      setBotIds(c?.bots ?? bots.filter((b) => b.status === "active").map((b) => b.id));
      setChannelId(c?.channelId ?? usable[0]?.channelId ?? null);
      const stays = c?.staysHours ?? (c ? null : 24);
      setStay(stays === null ? "stays" : (["6", "12", "24", "47"] as const).find((s) => Number(s) === stays) ?? "custom");
      setStayCustom(stays === null ? "" : String(stays));
      setPinned(!!c?.pinHours);
      setPinHours(String(c?.pinHours ?? 6));
      setBy(c?.joins ? "joins" : "days");
      setAmount(String(c?.joins ?? c?.days ?? 7));
      setTextNeed(c && c.kind !== "gateSponsorship" ? c.textNeed : "required");
      setTextLimit(String(c && c.kind !== "gateSponsorship" ? c.textLimit : 1024));
      setMediaNeed(c && c.kind !== "gateSponsorship" ? c.mediaNeed : "optional");
      setAllowPhoto(c && c.mediaNeed !== "none" ? c.allowPhoto : true);
      setAllowVideo(c && c.mediaNeed !== "none" ? c.allowVideo : true);
      setLinkNeed(c && c.kind !== "gateSponsorship" ? c.linkNeed : "optional");
      setQuestions(c?.questions ?? []);
      setActive(c?.active ?? true);
    }
  }

  const save = useAdShopMutation<RateCardInput, RateCard>((body) =>
    editing ? api<RateCard>(`/ad-shop/cards/${editing.id}`, { method: "PUT", body }) : api<RateCard>("/ad-shop/cards", { method: "POST", body }),
  );
  const remove = useAdShopMutation<void, void>(() => api<void>(`/ad-shop/cards/${editing?.id}`, { method: "DELETE" }));
  const fields = save.error instanceof ApiError ? save.error.fields : {};
  const generalError = save.error && Object.keys(fields).length === 0 ? errorMessage(save.error) : null;

  const staysHours = kind !== "channelPost" || stay === "stays" ? null : stay === "custom" ? numberOrNull(stayCustom) : Number(stay);
  const input: RateCardInput = {
    name: name.trim(),
    description: description.trim() || null,
    price: numberOrNull(price),
    kind,
    bots: botIds,
    channelId: kind === "channelPost" ? channelId : null,
    staysHours,
    pinHours: kind === "channelPost" && pinned ? numberOrNull(pinHours) : null,
    days: kind === "gateSponsorship" && by === "days" ? numberOrNull(amount) : null,
    joins: kind === "gateSponsorship" && by === "joins" ? numberOrNull(amount) : null,
    textNeed,
    textLimit: Number(textLimit || 0),
    mediaNeed,
    allowPhoto,
    allowVideo,
    linkNeed,
    questions: questions.filter((q) => q.label.trim() || q.id),
    active,
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    save.mutate(input, {
      onSuccess: (card) => {
        toast.success(editing ? "Rate card saved" : `${card.name} is ${card.active ? "in the shop" : "saved, switched off"}`, {
          description: editing || card.slotsAhead > 0 ? undefined : "Next, give it times in the calendar.",
        });
        onOpenChange(false);
      },
    });
  };

  const selected = channels.find((c) => c.channelId === channelId);
  const previewBot = bots.find((b) => botIds.includes(b.id)) ?? bots[0];
  const terms = cardTerms({
    kind,
    chatTitle: selected?.title ?? null,
    chatUsername: selected?.username ?? null,
    staysHours,
    pinHours: input.pinHours,
    days: input.days,
    joins: input.joins,
  });
  const asks = cardAsks({ ...input, questions: input.questions.filter((q) => q.label.trim()) });
  const priceText = input.price ? usdt(input.price) : "— USDT";
  const listing = [
    `<b>${esc(name.trim() || kindLabels[kind])}</b>`,
    `<b>${esc(priceText)}</b>`,
    ...terms.map((t) => `• ${esc(t)}`),
    ...(description.trim() ? ["", esc(description.trim())] : []),
  ].join("\n");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-[1080px]"
        title={editing ? "Rate card" : "New rate card"}
        description={editing ? `${kindLabels[editing.kind]} · ${usdt(editing.price)}` : "Something advertisers can buy in your bot, at a price in USDT."}
      >
        <div className="-mx-6 grid max-h-[70vh] grid-cols-[minmax(0,1fr)] overflow-y-auto lg:grid-cols-[minmax(0,1fr)_360px] lg:overflow-visible">
          <form id="rate-card" noValidate onSubmit={submit} className="grid grid-cols-[minmax(0,1fr)] content-start gap-5 px-6 pb-2 lg:max-h-[70vh] lg:overflow-y-auto">
            <Section title="What it sells">
              <div className="grid gap-2 sm:grid-cols-3">
                {kinds.map((k) => {
                  const Icon = kindIcons[k];
                  const on = kind === k;
                  const locked = !!editing && editing.kind !== k;
                  return (
                    <Tooltip key={k} content={locked ? "Make a new card to sell something else" : kindLines[k]}>
                      <button
                        type="button"
                        aria-pressed={on}
                        disabled={locked}
                        onClick={() => setKind(k)}
                        className={cn(
                          "focus-ring relative grid gap-2.5 rounded-xl border p-3.5 text-start transition-[border-color,box-shadow,opacity]",
                          on ? "border-foreground shadow-soft" : "border-border hover:border-border-strong",
                          locked && "opacity-40",
                        )}
                      >
                        <span className={cn("grid size-8 place-items-center rounded-lg [&_svg]:size-4", tileTones[kindTones[k]])}>
                          <Icon />
                        </span>
                        <span className="text-[13.5px] font-medium">{kindLabels[k]}</span>
                        {on && (
                          <span className="absolute top-3 inset-e-3 grid size-5 place-items-center rounded-full bg-foreground text-background">
                            <Check className="size-3" strokeWidth={3} />
                          </span>
                        )}
                      </button>
                    </Tooltip>
                  );
                })}
              </div>
              {fields.kind && <p className="text-[12.5px] text-rose-text">{fields.kind}</p>}
            </Section>

            <Section title="The card">
              <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_160px]">
                <Field label="Name" error={fields.name} aside={<span className="font-mono">{name.trim().length}/60</span>}>
                  <Input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={60}
                    autoFocus={!editing}
                    placeholder={kind === "channelPost" ? "Post in @yourchannel, 24 h" : kind === "gateSponsorship" ? "Gate sponsor, one week" : "Message to every user"}
                  />
                </Field>
                <Field label="Price" error={fields.price}>
                  <Input value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" placeholder="0" trailing={<span className="pe-2 font-mono text-[11.5px] text-muted-foreground">USDT</span>} />
                </Field>
              </div>
              <Field label="Description" error={fields.description} hint="One or two lines advertisers read before they book." aside={<span className="font-mono">{description.trim().length}/400</span>}>
                <Textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={400} className="min-h-20" placeholder="Who sees it, and why it works." />
              </Field>
              <Field label="Sold in" error={fields.bots} hint={kind === "gateSponsorship" ? "It runs in the gates of these bots." : kind === "broadcast" ? "It goes to the people who started these bots." : "The ad shop of these bots lists it."}>
                <PickChips
                  value={botIds}
                  onChange={setBotIds}
                  options={bots.map((b) => ({
                    value: b.id,
                    label: <span className="font-mono text-[12px]">@{b.username}</span>,
                    icon: <BotAvatar bot={b} size={24} className="rounded-full" />,
                    muted: b.status !== "active",
                  }))}
                />
              </Field>
            </Section>

            {kind === "channelPost" && (
              <Section title="The post" hint="Posted by your bot at the time the advertiser books.">
                {channels.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border-strong px-4 py-4 text-[13px] text-muted-foreground">
                    No channels of your own yet.{" "}
                    <Link href="/channels" className="font-medium text-blue-text hover:underline">
                      Add one on the Channels page
                    </Link>{" "}
                    and make your bot an admin there with “Post messages”.
                  </div>
                ) : (
                  <Field label="Channel" error={fields.channelId}>
                    <Combobox
                      value={channelId ?? undefined}
                      onValueChange={setChannelId}
                      placeholder="Pick one of your channels"
                      searchPlaceholder="Search your channels…"
                      options={channels.map((c) => ({
                        value: c.channelId,
                        label: c.title,
                        hint: c.canPost ? `@${c.botUsername}` : "can’t post",
                        icon: <ChannelAvatar channel={{ id: c.channelId, title: c.title, hasPhoto: c.hasPhoto }} size={22} />,
                      }))}
                    />
                    {selected?.problem && !fields.channelId && <p className="text-[12.5px] leading-snug text-amber-text">{selected.problem}</p>}
                  </Field>
                )}
                <Field label="How long it stays" error={fields.staysHours}>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="max-w-full overflow-x-auto">
                    <Segmented<StayChoice>
                      label="How long it stays"
                      value={stay}
                      onChange={setStay}
                      options={stayChoices.map((s) => ({ value: s, label: s === "stays" ? "For good" : s === "custom" ? "Other" : `${s} h` }))}
                    />
                    </div>
                    {stay === "custom" && (
                      <div className="w-[120px]">
                        <Input value={stayCustom} onChange={(e) => setStayCustom(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="1–47" trailing={<span className="pe-2 text-[12px] text-muted-foreground">h</span>} />
                      </div>
                    )}
                  </div>
                </Field>
                <div className="grid gap-2 rounded-xl border border-border px-3.5 py-3">
                  <label className="flex items-center justify-between gap-3 text-[13.5px]">
                    <span>
                      <span className="font-medium">Pin it</span>
                      <span className="block text-[12.5px] text-muted-foreground">Your bot needs “Edit messages of others” (or pin rights) in the channel.</span>
                    </span>
                    <Switch checked={pinned} onCheckedChange={setPinned} />
                  </label>
                  {pinned && (
                    <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
                      for
                      <div className="w-[110px]">
                        <Input value={pinHours} onChange={(e) => setPinHours(e.target.value.replace(/\D/g, ""))} inputMode="numeric" trailing={<span className="pe-2 text-[12px]">h</span>} />
                      </div>
                      {staysHours ? `of its ${staysHours} hours` : "then unpinned"}
                    </div>
                  )}
                  {pinned && selected && !selected.canPin && (
                    <p className="text-[12.5px] leading-snug text-amber-text">
                      @{selected.botUsername} can’t pin in {selected.title} yet. Give it “Edit messages of others” there, or don’t pin.
                    </p>
                  )}
                  {fields.pinHours && <p className="text-[12.5px] text-rose-text">{fields.pinHours}</p>}
                </div>
              </Section>
            )}

            {kind === "gateSponsorship" && (
              <Section title="The sponsorship" hint="Their channel joins your gate as a campaign: its own invite link, every join counted, a report page for them.">
                <Field label="Runs for" error={fields.days ?? fields.joins}>
                  <div className="flex flex-wrap items-center gap-2">
                    <Segmented<"days" | "joins">
                      label="Runs for"
                      value={by}
                      onChange={(v) => {
                        setBy(v);
                        setAmount(v === "days" ? "7" : "500");
                      }}
                      options={[
                        { value: "days", label: "Days" },
                        { value: "joins", label: "Joins" },
                      ]}
                    />
                    <div className="w-[150px]">
                      <Input value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} inputMode="numeric" trailing={<span className="pe-2 text-[12px] text-muted-foreground">{by}</span>} />
                    </div>
                  </div>
                </Field>
              </Section>
            )}

            {kind === "broadcast" && (
              <Section title="The broadcast">
                <p className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-[13px] leading-relaxed text-muted-foreground">
                  Sent at the booked time to everyone who started the bots above and hasn’t blocked them, a few a second, always behind gate replies so
                  visitors never wait.
                </p>
              </Section>
            )}

            {kind !== "gateSponsorship" && (
              <Section title="What they send" hint="The bot asks for these, one step at a time, and checks each.">
                <NeedRow label="Text" value={textNeed} onChange={setTextNeed} error={fields.textNeed ?? fields.textLimit}>
                  <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
                    up to
                    <div className="w-[120px]">
                      <Input value={textLimit} onChange={(e) => setTextLimit(e.target.value.replace(/\D/g, ""))} inputMode="numeric" className="h-9" />
                    </div>
                    characters {mediaNeed !== "none" && <span className="text-subtle">(1,024 at most with a picture)</span>}
                  </div>
                </NeedRow>
                <NeedRow label="Photo or video" value={mediaNeed} onChange={setMediaNeed} error={fields.mediaNeed}>
                  <div className="flex gap-5 text-[13px]">
                    <label className="inline-flex items-center gap-2">
                      <Checkbox checked={allowPhoto} onCheckedChange={(v) => setAllowPhoto(v === true)} /> Photos
                    </label>
                    <label className="inline-flex items-center gap-2">
                      <Checkbox checked={allowVideo} onCheckedChange={(v) => setAllowVideo(v === true)} /> Videos
                    </label>
                  </div>
                </NeedRow>
                <NeedRow label="A link (shown as a button)" value={linkNeed} onChange={setLinkNeed} />
              </Section>
            )}

            <Section
              title="Your questions"
              hint="Anything else you need to know before you approve: their channel, a date that matters, a contact."
              aside={
                questions.length < 8 && (
                  <Button size="sm" variant="ghost" onClick={() => setQuestions((q) => [...q, { id: "", label: "", required: true, long: false }])}>
                    <Plus /> Add a question
                  </Button>
                )
              }
            >
              {questions.length === 0 ? (
                <p className="text-[13px] text-subtle">None yet.</p>
              ) : (
                <ol className="grid gap-2">
                  {questions.map((q, i) => (
                    <li key={i} className="flex flex-wrap items-center gap-2 rounded-xl border border-border px-3 py-2.5">
                      <span className="w-5 font-mono text-[11px] text-subtle">{i + 1}.</span>
                      <div className="min-w-[180px] flex-1">
                        <Input
                          value={q.label}
                          onChange={(e) => setQuestions((all) => all.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
                          maxLength={120}
                          placeholder="Your question"
                          className="h-9"
                        />
                      </div>
                      <label className="inline-flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
                        <Checkbox checked={q.required} onCheckedChange={(v) => setQuestions((all) => all.map((x, j) => (j === i ? { ...x, required: v === true } : x)))} />
                        Required
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
                        <Checkbox checked={q.long} onCheckedChange={(v) => setQuestions((all) => all.map((x, j) => (j === i ? { ...x, long: v === true } : x)))} />
                        Long answer
                      </label>
                      <button
                        type="button"
                        aria-label="Remove the question"
                        onClick={() => setQuestions((all) => all.filter((_, j) => j !== i))}
                        className="focus-ring grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-rose-soft hover:text-rose-text"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </li>
                  ))}
                </ol>
              )}
              {fields.questions && <p className="text-[12.5px] text-rose-text">{fields.questions}</p>}
            </Section>

            <Section title="In the shop">
              <label className="flex items-start gap-3 rounded-xl border border-border px-3.5 py-3 text-[13.5px]">
                <Switch checked={active} onCheckedChange={setActive} className="mt-0.5" />
                <span>
                  <span className="font-medium">Listed in the shop</span>
                  <span className="block text-[12.5px] text-muted-foreground">Off keeps the card, its slots and its bookings, but nobody can order it.</span>
                </span>
              </label>
            </Section>
            {generalError && <p className="text-[13px] text-rose-text">{generalError}</p>}
          </form>

          <aside className="border-t border-border bg-muted/30 px-6 py-6 lg:-my-5 lg:border-t-0 lg:border-s lg:py-6">
            <div className="lg:sticky lg:top-0">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="font-mono text-[11px] tracking-wide text-subtle uppercase">In your bot’s shop</h3>
                <Badge tone="outline">/ads</Badge>
              </div>
              {previewBot ? (
                <ChatPreview
                  bot={previewBot}
                  className="shadow-soft"
                  messages={[
                    { key: "ask", from: "user", text: "/ads" },
                    { key: "card", from: "bot", html: listing, buttons: [{ key: "book", text: `Book · ${priceText}` }] },
                  ]}
                />
              ) : (
                <p className="text-[13px] text-muted-foreground">Connect a bot to see the preview.</p>
              )}
              <div className="mt-5 grid gap-1.5">
                <div className="font-mono text-[11px] tracking-wide text-subtle uppercase">They’ll be asked for</div>
                <ul className="grid gap-1.5 text-[13px]">
                  {asks.length === 0 ? (
                    <li className="text-subtle">Nothing yet.</li>
                  ) : (
                    asks.map((a, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className={cn("mt-[7px] size-1.5 shrink-0 rounded-full", a.need === "required" ? "bg-foreground" : "bg-border-strong")} />
                        <span className="min-w-0 flex-1 break-words">{a.label}</span>
                        <span className="shrink-0 text-[11.5px] text-subtle">{a.need === "required" ? "required" : "optional"}</span>
                      </li>
                    ))
                  )}
                </ul>
              </div>
            </div>
          </aside>
        </div>

        <DialogFooter className="items-center">
          {editing && (
            <Button
              variant="danger-ghost"
              className="me-auto"
              loading={remove.isPending}
              onClick={() =>
                remove.mutate(undefined, {
                  onSuccess: () => {
                    toast.success(`${editing.name} deleted`);
                    onOpenChange(false);
                  },
                  onError: (e) => toast.error(errorMessage(e)),
                })
              }
            >
              <Trash2 /> Delete
            </Button>
          )}
          <DialogClose asChild>
            <Button variant="ghost">Cancel</Button>
          </DialogClose>
          <Button type="submit" form="rate-card" loading={save.isPending}>
            {editing ? "Save" : "Add the card"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** A link to the calendar, filtered to one card. */
export function CalendarLink({ cardId, children }: { cardId: string; children: React.ReactNode }) {
  return (
    <Link href={`/ad-shop/calendar?card=${cardId}`} className="inline-flex items-center gap-1 font-medium text-blue-text hover:underline">
      {children} <ArrowUpRight className="size-3.5" />
    </Link>
  );
}
