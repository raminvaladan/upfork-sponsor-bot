"use client";

import { ArrowUpRight, Check, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";
import { BotAvatar } from "@/components/bots/bot-avatar";
import { ChatPreview } from "@/components/bots/chat-preview";
import { ChannelAvatar } from "@/components/channels/channel-avatar";
import { useLang } from "@/components/i18n/lang-provider";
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
  botCardTerms,
  coinName,
  inCoin,
  kindLabel,
  kindLine,
  needLabel,
  useAdShopMutation,
  type AdKind,
  type AdQuestion,
  type Need,
  type PayCoin,
  type PostChannel,
  type RateCard,
  type RateCardInput,
} from "@/lib/ad-shop";
import type { BotSummary } from "@/lib/bots";
import { digits, ltr, type Copy } from "@/lib/i18n";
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

const COPY: Copy<{
  saved: string;
  added: (name: string, active: boolean) => string;
  nextTimes: string;
  title: string;
  newTitle: string;
  newDescription: string;
  whatItSells: string;
  locked: string;
  theCard: string;
  name: string;
  namePlaceholder: Record<AdKind, string>;
  price: string;
  pricedIn: string;
  trxHint: string;
  description: string;
  descriptionHint: string;
  descriptionPlaceholder: string;
  soldIn: string;
  soldInHint: Record<AdKind, string>;
  thePost: string;
  thePostHint: string;
  noChannels: string;
  addOne: string;
  makeAdmin: string;
  channel: string;
  pickChannel: string;
  searchChannels: string;
  cantPost: string;
  howLong: string;
  forGood: string;
  other: string;
  hours: (h: string) => string;
  h: string;
  pin: string;
  pinHint: string;
  pinFor: string;
  ofItsHours: (h: number) => string;
  thenUnpinned: string;
  cantPin: (bot: string, channel: string) => React.ReactNode;
  sponsorship: string;
  sponsorshipHint: string;
  runsFor: string;
  days: string;
  joins: string;
  unit: Record<"days" | "joins", string>;
  perBlock: string;
  byBlock: string;
  byBlockHint: (joins: string) => string;
  upTo: string;
  blocks: string;
  most: (joins: string) => string;
  broadcast: string;
  broadcastText: string;
  whatTheySend: string;
  whatTheySendHint: string;
  text: string;
  characters: string;
  withPicture: string;
  photoOrVideo: string;
  photos: string;
  videos: string;
  link: string;
  questions: string;
  questionsHint: string;
  addQuestion: string;
  noneYet: string;
  yourQuestion: string;
  required: string;
  longAnswer: string;
  removeQuestion: string;
  inShop: string;
  listed: string;
  listedHint: string;
  inBotShop: string;
  connectBot: string;
  askedFor: string;
  nothingYet: string;
  needs: Record<"required" | "optional", string>;
  deleted: (name: string) => string;
  delete: string;
  cancel: string;
  save: string;
  addCard: string;
}> = {
  en: {
    saved: "Rate card saved",
    added: (name, active) => `${name} is ${active ? "in the shop" : "saved, switched off"}`,
    nextTimes: "Next, give it times in the calendar.",
    title: "Rate card",
    newTitle: "New rate card",
    newDescription: "Something advertisers can buy in your bot, at a price in USDT or TRX.",
    whatItSells: "What it sells",
    locked: "Make a new card to sell something else",
    theCard: "The card",
    name: "Name",
    namePlaceholder: { channelPost: "Post in @yourchannel, 24 h", gateSponsorship: "Gate sponsor, one week", broadcast: "Message to every user" },
    price: "Price",
    pricedIn: "Priced in",
    trxHint: "Suits small prices: a TRX transfer costs next to nothing. Orders count and refund in TRX.",
    description: "Description",
    descriptionHint: "One or two lines advertisers read before they book.",
    descriptionPlaceholder: "Who sees it, and why it works.",
    soldIn: "Sold in",
    soldInHint: {
      channelPost: "The ad shop of these bots lists it.",
      gateSponsorship: "It runs in the gates of these bots.",
      broadcast: "It goes to the people who started these bots.",
    },
    thePost: "The post",
    thePostHint: "Posted by your bot at the time the advertiser books.",
    noChannels: "No channels of your own yet.",
    addOne: "Add one on the Channels page",
    makeAdmin: "and make your bot an admin there with “Post messages”.",
    channel: "Channel",
    pickChannel: "Pick one of your channels",
    searchChannels: "Search your channels…",
    cantPost: "can’t post",
    howLong: "How long it stays",
    forGood: "For good",
    other: "Other",
    hours: (h) => `${h} h`,
    h: "h",
    pin: "Pin it",
    pinHint: "Your bot needs “Edit messages of others” (or pin rights) in the channel.",
    pinFor: "for",
    ofItsHours: (h) => `of its ${h} hours`,
    thenUnpinned: "then unpinned",
    cantPin: (bot, channel) => (
      <>
        @{bot} can’t pin in {channel} yet. Give it “Edit messages of others” there, or don’t pin.
      </>
    ),
    sponsorship: "The sponsorship",
    sponsorshipHint: "Their channel joins your gate as a campaign: its own invite link, every join counted, a report page for them.",
    runsFor: "Runs for",
    days: "Days",
    joins: "Joins",
    unit: { days: "days", joins: "joins" },
    perBlock: "joins a block",
    byBlock: "Sell it by the block",
    byBlockHint: (joins) =>
      `Advertisers pick how many blocks of ${joins} joins they want. The price above is per block, and the campaign closes once they’ve all joined.`,
    upTo: "up to",
    blocks: "blocks",
    most: (joins) => `so ${joins} joins at most in one order`,
    broadcast: "The broadcast",
    broadcastText:
      "Sent at the booked time to everyone who started the bots above and hasn’t blocked them, a few a second, always behind gate replies so visitors never wait.",
    whatTheySend: "What they send",
    whatTheySendHint: "The bot asks for these, one step at a time, and checks each.",
    text: "Text",
    characters: "characters",
    withPicture: "(1,024 at most with a picture)",
    photoOrVideo: "Photo or video",
    photos: "Photos",
    videos: "Videos",
    link: "A link (shown as a button)",
    questions: "Your questions",
    questionsHint: "Anything else you need to know before you approve: their channel, a date that matters, a contact.",
    addQuestion: "Add a question",
    noneYet: "None yet.",
    yourQuestion: "Your question",
    required: "Required",
    longAnswer: "Long answer",
    removeQuestion: "Remove the question",
    inShop: "In the shop",
    listed: "Listed in the shop",
    listedHint: "Off keeps the card, its slots and its bookings, but nobody can order it.",
    inBotShop: "In your bot’s shop",
    connectBot: "Connect a bot to see the preview.",
    askedFor: "They’ll be asked for",
    nothingYet: "Nothing yet.",
    needs: { required: "required", optional: "optional" },
    deleted: (name) => `${name} deleted`,
    delete: "Delete",
    cancel: "Cancel",
    save: "Save",
    addCard: "Add the card",
  },
  fa: {
    saved: "تعرفه ذخیره شد",
    added: (name, active) => (active ? `${name} در فروشگاه است` : `${name} ذخیره شد، خاموش`),
    nextTimes: "قدم بعد: در تقویم برایش زمان بگذارید.",
    title: "تعرفه",
    newTitle: "تعرفهٔ جدید",
    newDescription: "چیزی که تبلیغ‌دهنده‌ها در ربات شما می‌خرند، با قیمتی به USDT یا TRX.",
    whatItSells: "چه می‌فروشد",
    locked: "برای فروش چیز دیگری یک تعرفهٔ تازه بسازید",
    theCard: "تعرفه",
    name: "نام",
    namePlaceholder: {
      channelPost: `پست در ${ltr("@yourchannel")}، 24 ساعت`,
      gateSponsorship: "اسپانسر قفل عضویت، یک هفته",
      broadcast: "پیام به همهٔ کاربران",
    },
    price: "قیمت",
    pricedIn: "ارز قیمت",
    trxHint: "برای قیمت‌های کم مناسب است: کارمزد انتقال TRX تقریباً هیچ است. سفارش‌ها به TRX حساب و برگردانده می‌شوند.",
    description: "توضیح",
    descriptionHint: "یکی دو خطی که تبلیغ‌دهنده‌ها پیش از رزرو می‌خوانند.",
    descriptionPlaceholder: "چه کسانی آن را می‌بینند، و چرا جواب می‌دهد.",
    soldIn: "فروش در",
    soldInHint: {
      channelPost: "فروشگاه تبلیغات این ربات‌ها آن را فهرست می‌کند.",
      gateSponsorship: "در قفل عضویت این ربات‌ها اجرا می‌شود.",
      broadcast: "برای کسانی فرستاده می‌شود که این ربات‌ها را استارت کرده‌اند.",
    },
    thePost: "پست",
    thePostHint: "ربات شما آن را در زمانی که تبلیغ‌دهنده رزرو می‌کند منتشر می‌کند.",
    noChannels: "هنوز کانالی از خودتان ندارید.",
    addOne: "در صفحهٔ کانال‌ها یکی اضافه کنید",
    makeAdmin: "و ربات‌تان را آنجا با دسترسی «Post messages» ادمین کنید.",
    channel: "کانال",
    pickChannel: "یکی از کانال‌هایتان را انتخاب کنید",
    searchChannels: "جستجو در کانال‌های شما…",
    cantPost: "نمی‌تواند پست بگذارد",
    howLong: "چقدر می‌ماند",
    forGood: "برای همیشه",
    other: "دیگر",
    hours: (h) => `${digits("fa", h)} ساعت`,
    h: "ساعت",
    pin: "سنجاقش کن",
    pinHint: "ربات شما در کانال به «Edit messages of others» (یا دسترسی سنجاق) نیاز دارد.",
    pinFor: "به مدت",
    ofItsHours: (h) => `از ${digits("fa", h)} ساعت ماندنش`,
    thenUnpinned: "بعد از سنجاق برداشته می‌شود",
    cantPin: (bot, channel) => (
      <>
        {ltr(`@${bot}`)} هنوز نمی‌تواند در {channel} سنجاق کند. آنجا به آن «Edit messages of others» بدهید، یا سنجاق نکنید.
      </>
    ),
    sponsorship: "اسپانسری",
    sponsorshipHint: "کانال آن‌ها به‌عنوان یک کمپین به قفل عضویت شما می‌پیوندد: با لینک دعوت خودش، شمارش هر عضویت، و یک صفحهٔ گزارش برای آن‌ها.",
    runsFor: "مدت اجرا",
    days: "روز",
    joins: "عضویت",
    unit: { days: "روز", joins: "عضویت" },
    perBlock: "عضو هر بسته",
    byBlock: "فروش بسته‌ای",
    byBlockHint: (joins) =>
      `تبلیغ‌دهنده انتخاب می‌کند چند بستهٔ ${joins} عضوی بخرد. قیمت بالا برای هر بسته است، و کمپین وقتی همه عضو شدند بسته می‌شود.`,
    upTo: "تا",
    blocks: "بسته",
    most: (joins) => `یعنی حداکثر ${joins} عضو در یک سفارش`,
    broadcast: "ارسال همگانی",
    broadcastText:
      "در زمان رزروشده برای همهٔ کسانی فرستاده می‌شود که ربات‌های بالا را استارت کرده‌اند و مسدودشان نکرده‌اند، چند پیام در ثانیه، همیشه پشت پاسخ‌های قفل عضویت تا بازدیدکننده‌ها هیچ‌وقت منتظر نمانند.",
    whatTheySend: "آنچه می‌فرستند",
    whatTheySendHint: "ربات این‌ها را قدم به قدم می‌پرسد و هر کدام را بررسی می‌کند.",
    text: "متن",
    characters: "کاراکتر",
    withPicture: "(با تصویر حداکثر 1,024)",
    photoOrVideo: "عکس یا ویدیو",
    photos: "عکس",
    videos: "ویدیو",
    link: "یک لینک (به‌شکل دکمه)",
    questions: "سؤال‌های شما",
    questionsHint: "هر چیز دیگری که پیش از تأیید باید بدانید: کانالشان، تاریخی که مهم است، راه تماس.",
    addQuestion: "افزودن سؤال",
    noneYet: "هنوز هیچ.",
    yourQuestion: "سؤال شما",
    required: "الزامی",
    longAnswer: "پاسخ بلند",
    removeQuestion: "حذف سؤال",
    inShop: "در فروشگاه",
    listed: "در فروشگاه فهرست شود",
    listedHint: "خاموش، تعرفه و جایگاه‌ها و رزروهایش را نگه می‌دارد، اما کسی نمی‌تواند سفارشش بدهد.",
    inBotShop: "در فروشگاه ربات شما",
    connectBot: "برای دیدن پیش‌نمایش یک ربات وصل کنید.",
    askedFor: "از آن‌ها خواسته می‌شود",
    nothingYet: "هنوز هیچ.",
    needs: { required: "الزامی", optional: "اختیاری" },
    deleted: (name) => `${name} حذف شد`,
    delete: "حذف",
    cancel: "انصراف",
    save: "ذخیره",
    addCard: "افزودن تعرفه",
  },
};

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
  const lang = useLang();
  return (
    <div className="grid gap-2 rounded-xl border border-border px-3.5 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[13.5px] font-medium">{label}</span>
        <Segmented<Need>
          label={label}
          size="sm"
          value={value}
          onChange={onChange}
          options={(["required", "optional", "none"] as const).map((n) => ({ value: n, label: needLabel(n, lang) }))}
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
 * owner's own questions. The right side shows the card as the bot's ad shop will list it (in the bot's words, which
 * are English: AdShopText.cs).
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
  const lang = useLang();
  const t = COPY[lang];
  const [loaded, setLoaded] = React.useState<string | null>(null);
  const [kind, setKind] = React.useState<AdKind>("channelPost");
  const [name, setName] = React.useState("");
  const [price, setPrice] = React.useState("");
  const [coin, setCoin] = React.useState<PayCoin>("usdt");
  const [description, setDescription] = React.useState("");
  const [botIds, setBotIds] = React.useState<string[]>([]);
  const [channelId, setChannelId] = React.useState<string | null>(null);
  const [stay, setStay] = React.useState<StayChoice>("24");
  const [stayCustom, setStayCustom] = React.useState("");
  const [pinned, setPinned] = React.useState(false);
  const [pinHours, setPinHours] = React.useState("6");
  const [by, setBy] = React.useState<"days" | "joins">("days");
  const [amount, setAmount] = React.useState("7");
  const [blocks, setBlocks] = React.useState(false);
  const [maxBlocks, setMaxBlocks] = React.useState("10");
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
      setCoin(c?.coin ?? "usdt");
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
      setBlocks((c?.maxBlocks ?? 0) > 1);
      setMaxBlocks(String(c?.maxBlocks ?? 10));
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
    coin,
    maxBlocks: kind === "gateSponsorship" && by === "joins" && blocks ? numberOrNull(maxBlocks) : null,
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
        toast.success(editing ? t.saved : t.added(card.name, card.active), {
          description: editing || card.slotsAhead > 0 ? undefined : t.nextTimes,
        });
        onOpenChange(false);
      },
    });
  };

  const selected = channels.find((c) => c.channelId === channelId);
  const previewBot = bots.find((b) => botIds.includes(b.id)) ?? bots[0];
  const termsInput = {
    kind,
    chatTitle: selected?.title ?? null,
    chatUsername: selected?.username ?? null,
    staysHours,
    pinHours: input.pinHours,
    days: input.days,
    joins: input.joins,
    maxBlocks: input.maxBlocks,
  };
  const block = input.maxBlocks && input.joins ? input.joins : null;
  const joinsText = (n: number, l: "en" | "fa") => (l === "fa" ? digits("fa", n.toLocaleString("en-US")) : n.toLocaleString("en-US"));
  const asks = cardAsks({ ...input, questions: input.questions.filter((q) => q.label.trim()) }, lang);
  // The bot's own listing, in its words and language (the ads_card text's defaults).
  const botLang = previewBot?.language ?? "en";
  const priceText = input.price ? inCoin(input.price, coin, "en") : `— ${coinName(coin)}`;
  const unit = block ? (botLang === "fa" ? `هر ${block.toLocaleString("en-US")} عضو` : `per ${block.toLocaleString("en-US")} joins`) : botLang === "fa" ? "هر جایگاه" : "a slot";
  const listing = [
    `<b>${esc(name.trim() || kindLabel(kind, botLang))}</b>`,
    botLang === "fa" ? `قیمت ${unit}: <b>${esc(priceText)}</b>` : `<b>${esc(priceText)}</b> ${unit}`,
    "",
    ...botCardTerms(termsInput, botLang).map((term) => `• ${esc(term)}`),
    ...(description.trim() ? ["", esc(description.trim())] : []),
  ].join("\n");
  // Sold by the block: the step that asks how many, with the bot's choices (AdShopText.BlockChoices).
  const most = Number(input.maxBlocks ?? 0);
  const blockChoices = block && most > 1 ? [...new Set([1, 2, 3, 5, 10, 20, 50, 100].filter((n) => n < most).concat(most))].slice(0, 8) : [];
  // Each choice with what it comes to in the text; the buttons carry just the number (ads_ask_blocks).
  const choiceList = blockChoices
    .map((n) => `• ${((block ?? 0) * n).toLocaleString("en-US")} ${botLang === "fa" ? "عضو" : "joins"}: ${inCoin((input.price ?? 0) * n, coin, "en")}`)
    .join("\n");
  const howMany =
    block && input.price
      ? botLang === "fa"
        ? `<b>چند عضو؟</b>\n\nهر ${block.toLocaleString("en-US")} عضو <b>${esc(priceText)}</b>:\n\n${choiceList}\n\nتعداد را از دکمه‌های زیر انتخاب کنید.`
        : `<b>How many joins?</b>\n\nEvery ${block.toLocaleString("en-US")} joins cost <b>${esc(priceText)}</b>:\n\n${choiceList}\n\nPick how many below.`
      : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-[1080px]"
        title={editing ? t.title : t.newTitle}
        description={editing ? `${kindLabel(editing.kind, lang)} · ${inCoin(editing.price, editing.coin, lang)}` : t.newDescription}
      >
        <div className="-mx-6 grid max-h-[70vh] grid-cols-[minmax(0,1fr)] overflow-y-auto lg:grid-cols-[minmax(0,1fr)_360px] lg:overflow-visible">
          <form id="rate-card" noValidate onSubmit={submit} className="grid grid-cols-[minmax(0,1fr)] content-start gap-5 px-6 pb-2 lg:max-h-[70vh] lg:overflow-y-auto">
            <Section title={t.whatItSells}>
              <div className="grid gap-2 sm:grid-cols-3">
                {kinds.map((k) => {
                  const Icon = kindIcons[k];
                  const on = kind === k;
                  const locked = !!editing && editing.kind !== k;
                  return (
                    <Tooltip key={k} content={locked ? t.locked : kindLine(k, lang)}>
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
                        <span className="text-[13.5px] font-medium">{kindLabel(k, lang)}</span>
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

            <Section title={t.theCard}>
              <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_240px]">
                <Field label={t.name} error={fields.name} aside={<span className="font-mono">{digits(lang, `${name.trim().length}/60`)}</span>}>
                  <Input dir="auto" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoFocus={!editing} placeholder={t.namePlaceholder[kind]} />
                </Field>
                <Field label={t.price} error={fields.price ?? fields.coin}>
                  <div className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <Input value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" placeholder="0" trailing={<span className="pe-2 font-mono text-[11.5px] text-muted-foreground">{coinName(coin)}</span>} />
                    </div>
                    <Segmented<PayCoin>
                      label={t.pricedIn}
                      size="sm"
                      value={coin}
                      onChange={setCoin}
                      options={[
                        { value: "usdt", label: "USDT" },
                        { value: "trx", label: "TRX" },
                      ]}
                    />
                  </div>
                </Field>
              </div>
              {coin === "trx" && <p className="-mt-2 text-[12.5px] text-muted-foreground">{t.trxHint}</p>}
              <Field label={t.description} error={fields.description} hint={t.descriptionHint} aside={<span className="font-mono">{digits(lang, `${description.trim().length}/400`)}</span>}>
                <Textarea dir="auto" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={400} className="min-h-20" placeholder={t.descriptionPlaceholder} />
              </Field>
              <Field label={t.soldIn} error={fields.bots} hint={t.soldInHint[kind]}>
                <PickChips
                  value={botIds}
                  onChange={setBotIds}
                  options={bots.map((b) => ({
                    value: b.id,
                    label: (
                      <span dir="ltr" className="font-mono text-[12px]">
                        @{b.username}
                      </span>
                    ),
                    icon: <BotAvatar bot={b} size={24} className="rounded-full" />,
                    muted: b.status !== "active",
                  }))}
                />
              </Field>
            </Section>

            {kind === "channelPost" && (
              <Section title={t.thePost} hint={t.thePostHint}>
                {channels.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border-strong px-4 py-4 text-[13px] text-muted-foreground">
                    {t.noChannels}{" "}
                    <Link href="/channels" className="font-medium text-blue-text hover:underline">
                      {t.addOne}
                    </Link>{" "}
                    {t.makeAdmin}
                  </div>
                ) : (
                  <Field label={t.channel} error={fields.channelId}>
                    <Combobox
                      value={channelId ?? undefined}
                      onValueChange={setChannelId}
                      placeholder={t.pickChannel}
                      searchPlaceholder={t.searchChannels}
                      options={channels.map((c) => ({
                        value: c.channelId,
                        label: c.title,
                        hint: c.canPost ? (lang === "fa" ? ltr(`@${c.botUsername}`) : `@${c.botUsername}`) : t.cantPost,
                        icon: <ChannelAvatar channel={{ id: c.channelId, title: c.title, hasPhoto: c.hasPhoto }} size={22} />,
                      }))}
                    />
                    {selected?.problem && !fields.channelId && (
                      <p className="text-[12.5px] leading-snug text-amber-text">
                        <bdi>{selected.problem}</bdi>
                      </p>
                    )}
                  </Field>
                )}
                <Field label={t.howLong} error={fields.staysHours}>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="max-w-full overflow-x-auto">
                    <Segmented<StayChoice>
                      label={t.howLong}
                      value={stay}
                      onChange={setStay}
                      options={stayChoices.map((s) => ({ value: s, label: s === "stays" ? t.forGood : s === "custom" ? t.other : t.hours(s) }))}
                    />
                    </div>
                    {stay === "custom" && (
                      <div className="w-[120px]">
                        <Input value={stayCustom} onChange={(e) => setStayCustom(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder={digits(lang, "1–47")} trailing={<span className="pe-2 text-[12px] text-muted-foreground">{t.h}</span>} />
                      </div>
                    )}
                  </div>
                </Field>
                <div className="grid gap-2 rounded-xl border border-border px-3.5 py-3">
                  <label className="flex items-center justify-between gap-3 text-[13.5px]">
                    <span>
                      <span className="font-medium">{t.pin}</span>
                      <span className="block text-[12.5px] text-muted-foreground">{t.pinHint}</span>
                    </span>
                    <Switch checked={pinned} onCheckedChange={setPinned} />
                  </label>
                  {pinned && (
                    <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
                      {t.pinFor}
                      <div className="w-[110px]">
                        <Input value={pinHours} onChange={(e) => setPinHours(e.target.value.replace(/\D/g, ""))} inputMode="numeric" trailing={<span className="pe-2 text-[12px]">{t.h}</span>} />
                      </div>
                      {staysHours ? t.ofItsHours(staysHours) : t.thenUnpinned}
                    </div>
                  )}
                  {pinned && selected && !selected.canPin && <p className="text-[12.5px] leading-snug text-amber-text">{t.cantPin(selected.botUsername, selected.title)}</p>}
                  {fields.pinHours && <p className="text-[12.5px] text-rose-text">{fields.pinHours}</p>}
                </div>
              </Section>
            )}

            {kind === "gateSponsorship" && (
              <Section title={t.sponsorship} hint={t.sponsorshipHint}>
                <Field label={t.runsFor} error={fields.days ?? fields.joins}>
                  <div className="flex flex-wrap items-center gap-2">
                    <Segmented<"days" | "joins">
                      label={t.runsFor}
                      value={by}
                      onChange={(v) => {
                        setBy(v);
                        setAmount(v === "days" ? "7" : "500");
                      }}
                      options={[
                        { value: "days", label: t.days },
                        { value: "joins", label: t.joins },
                      ]}
                    />
                    <div className={by === "joins" && blocks ? "w-[190px]" : "w-[150px]"}>
                      <Input
                        value={amount}
                        onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))}
                        inputMode="numeric"
                        trailing={<span className="pe-2 text-[12px] whitespace-nowrap text-muted-foreground">{by === "joins" && blocks ? t.perBlock : t.unit[by]}</span>}
                      />
                    </div>
                  </div>
                </Field>
                {by === "joins" && (
                  <div className="grid gap-2 rounded-xl border border-border px-3.5 py-3">
                    <label className="flex items-center justify-between gap-3 text-[13.5px]">
                      <span>
                        <span className="font-medium">{t.byBlock}</span>
                        <span className="block text-[12.5px] text-muted-foreground">{t.byBlockHint(joinsText(Number(amount || 0), lang))}</span>
                      </span>
                      <Switch
                        checked={blocks}
                        onCheckedChange={(on) => {
                          setBlocks(on);
                          if (on && amount === "500") setAmount("1000");
                        }}
                      />
                    </label>
                    {blocks && (
                      <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
                        {t.upTo}
                        <div className="w-[110px]">
                          <Input value={maxBlocks} onChange={(e) => setMaxBlocks(e.target.value.replace(/\D/g, ""))} inputMode="numeric" trailing={<span className="pe-2 text-[12px]">{t.blocks}</span>} />
                        </div>
                        {Number(maxBlocks) > 1 && Number(amount) > 0 && <span>{t.most(joinsText(Number(amount) * Number(maxBlocks), lang))}</span>}
                      </div>
                    )}
                    {fields.maxBlocks && <p className="text-[12.5px] text-rose-text">{fields.maxBlocks}</p>}
                  </div>
                )}
              </Section>
            )}

            {kind === "broadcast" && (
              <Section title={t.broadcast}>
                <p className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-[13px] leading-relaxed text-muted-foreground">{t.broadcastText}</p>
              </Section>
            )}

            {kind !== "gateSponsorship" && (
              <Section title={t.whatTheySend} hint={t.whatTheySendHint}>
                <NeedRow label={t.text} value={textNeed} onChange={setTextNeed} error={fields.textNeed ?? fields.textLimit}>
                  <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
                    {t.upTo}
                    <div className="w-[120px]">
                      <Input value={textLimit} onChange={(e) => setTextLimit(e.target.value.replace(/\D/g, ""))} inputMode="numeric" className="h-9" />
                    </div>
                    {t.characters} {mediaNeed !== "none" && <span className="text-subtle">{t.withPicture}</span>}
                  </div>
                </NeedRow>
                <NeedRow label={t.photoOrVideo} value={mediaNeed} onChange={setMediaNeed} error={fields.mediaNeed}>
                  <div className="flex gap-5 text-[13px]">
                    <label className="inline-flex items-center gap-2">
                      <Checkbox checked={allowPhoto} onCheckedChange={(v) => setAllowPhoto(v === true)} /> {t.photos}
                    </label>
                    <label className="inline-flex items-center gap-2">
                      <Checkbox checked={allowVideo} onCheckedChange={(v) => setAllowVideo(v === true)} /> {t.videos}
                    </label>
                  </div>
                </NeedRow>
                <NeedRow label={t.link} value={linkNeed} onChange={setLinkNeed} />
              </Section>
            )}

            <Section
              title={t.questions}
              hint={t.questionsHint}
              aside={
                questions.length < 8 && (
                  <Button size="sm" variant="ghost" onClick={() => setQuestions((q) => [...q, { id: "", label: "", required: true, long: false }])}>
                    <Plus /> {t.addQuestion}
                  </Button>
                )
              }
            >
              {questions.length === 0 ? (
                <p className="text-[13px] text-subtle">{t.noneYet}</p>
              ) : (
                <ol className="grid gap-2">
                  {questions.map((q, i) => (
                    <li key={i} className="flex flex-wrap items-center gap-2 rounded-xl border border-border px-3 py-2.5">
                      <span className="w-5 font-mono text-[11px] text-subtle">{digits(lang, i + 1)}.</span>
                      <div className="min-w-[180px] flex-1">
                        <Input
                          value={q.label}
                          onChange={(e) => setQuestions((all) => all.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
                          maxLength={120}
                          placeholder={t.yourQuestion}
                          className="h-9"
                        />
                      </div>
                      <label className="inline-flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
                        <Checkbox checked={q.required} onCheckedChange={(v) => setQuestions((all) => all.map((x, j) => (j === i ? { ...x, required: v === true } : x)))} />
                        {t.required}
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
                        <Checkbox checked={q.long} onCheckedChange={(v) => setQuestions((all) => all.map((x, j) => (j === i ? { ...x, long: v === true } : x)))} />
                        {t.longAnswer}
                      </label>
                      <button
                        type="button"
                        aria-label={t.removeQuestion}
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

            <Section title={t.inShop}>
              <label className="flex items-start gap-3 rounded-xl border border-border px-3.5 py-3 text-[13.5px]">
                <Switch checked={active} onCheckedChange={setActive} className="mt-0.5" />
                <span>
                  <span className="font-medium">{t.listed}</span>
                  <span className="block text-[12.5px] text-muted-foreground">{t.listedHint}</span>
                </span>
              </label>
            </Section>
            {generalError && <p className="text-[13px] text-rose-text">{generalError}</p>}
          </form>

          <aside className="border-t border-border bg-muted/30 px-6 py-6 lg:-my-5 lg:max-h-[calc(70vh+2.5rem)] lg:overflow-y-auto lg:border-t-0 lg:border-s lg:py-6">
            <div className="lg:sticky lg:top-0">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="font-mono text-[11px] tracking-wide text-subtle uppercase">{t.inBotShop}</h3>
                <Badge tone="outline">/ads</Badge>
              </div>
              {previewBot ? (
                <ChatPreview
                  bot={previewBot}
                  botLang={botLang}
                  className="shadow-soft"
                  messages={[
                    { key: "ask", from: "user", text: "/ads" },
                    { key: "card", from: "bot", html: listing, values: {}, buttons: [{ key: "book", text: botLang === "fa" ? "رزرو" : "Book" }] },
                    ...(howMany && block
                      ? [
                          {
                            key: "blocks",
                            from: "bot" as const,
                            html: howMany,
                            values: {},
                            buttons: blockChoices.map((n) => ({ key: `b${n}`, text: (block * n).toLocaleString("en-US") })),
                          },
                        ]
                      : []),
                  ]}
                />
              ) : (
                <p className="text-[13px] text-muted-foreground">{t.connectBot}</p>
              )}
              <div className="mt-5 grid gap-1.5">
                <div className="font-mono text-[11px] tracking-wide text-subtle uppercase">{t.askedFor}</div>
                <ul className="grid gap-1.5 text-[13px]">
                  {asks.length === 0 ? (
                    <li className="text-subtle">{t.nothingYet}</li>
                  ) : (
                    asks.map((a, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className={cn("mt-[7px] size-1.5 shrink-0 rounded-full", a.need === "required" ? "bg-foreground" : "bg-border-strong")} />
                        <span className="min-w-0 flex-1 break-words">
                          <bdi>{a.label}</bdi>
                        </span>
                        <span className="shrink-0 text-[11.5px] text-subtle">{a.need === "required" ? t.needs.required : t.needs.optional}</span>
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
                    toast.success(t.deleted(editing.name));
                    onOpenChange(false);
                  },
                  onError: (e) => toast.error(errorMessage(e)),
                })
              }
            >
              <Trash2 /> {t.delete}
            </Button>
          )}
          <DialogClose asChild>
            <Button variant="ghost">{t.cancel}</Button>
          </DialogClose>
          <Button type="submit" form="rate-card" loading={save.isPending}>
            {editing ? t.save : t.addCard}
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
