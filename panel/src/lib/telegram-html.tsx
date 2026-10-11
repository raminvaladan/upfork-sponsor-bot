import * as React from "react";
import { digits, ltr, pageLang, type Copy, type Lang } from "./i18n";

/**
 * The bot texts' format in the browser: Telegram's HTML subset with {variables}, rendered for previews and checked
 * with the same rules as the server (backend/src/SponsorBot.Core/Bots/MessageTexts.cs), so mistakes show while typing.
 */

/** Stand-ins for variables in previews, the same the server checks lengths with (an English bot's). */
export const samples: Record<string, string> = {
  first_name: "Sara",
  last_name: "Ahmadi",
  username: "sara_a",
  bot: "night_owl_bot",
  title: "Interstellar (2014)",
  count: "2",
  channel: "Cinema Club",
  missing: "Cinema Club, Film Facts",
  duration: "30 minutes",
  card: "Post in @cinema_club, 24 h",
  price: "15",
  terms: "• Posted in @cinema_club\n• Up for 24 h, then deleted\n• Pinned for 6 h",
  description: "Your ad in front of 52,000 film fans for a full day.",
  limit: "1,024",
  media: "photo or video",
  question: "Which product is this for?",
  number: "1",
  max: "3",
  most: "10,000",
  block: "1,000",
  bots: "@night_owl_bot",
  choices: "• 1,000 joins: 30 TRX\n• 2,000 joins: 60 TRX\n• 5,000 joins: 150 TRX",
  coin: "USDT",
  unit: "a slot",
  zone: "Asia/Tehran",
  picked: "• Wed, Oct 14 · 10:00\n• Thu, Oct 15 · 21:00",
  total: "45",
  slots: "• Wed, Oct 14 · 10:00\n• Thu, Oct 15 · 21:00\n• Fri, Oct 16 · 14:00",
  order: "1042",
  hours: "24",
  reason: "These dates are taken by a launch of ours. Any week in November works.",
  orders: "#1042 · Post in @cinema_club, 24 h\n⏳ In review",
  problem: "@night_owl_bot isn’t an admin there yet.",
  length: "1,180",
  amount: "45",
  or_coin: " or 150.51 TRX",
  coins: "USDT or TRX",
  address: "TQ5cJ7Xq3fTmRvB2pW8nLk4sYzH6dGa9eU",
  network: "TRON",
  deadline: "Wed, Oct 14 · 10:15",
  left: "15 minutes",
  paid: "20",
  due: "25",
  txid: "7c1f0e9a5b3d2c4e6f8a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e",
  to: "TGzz8gjYiYRqpfmDwnLxfgPuLVNmpCswVp",
  note: "Sent back in transaction 9f2c…41ab.",
  link: "https://t.me/cinema_club/1842",
  report: "https://panel.example.com/r/k3Jd9fQ2",
  joins: "1,240",
  sent: "18,412",
  time: "Wed, Oct 14 · 10:00",
};

/** A Persian bot's stand-ins (MessageTexts.Fa.cs): Persian names, dates and durations, Western digits. */
export const samplesFa: Record<string, string> = {
  ...samples,
  first_name: "سارا",
  last_name: "احمدی",
  title: "میان‌ستاره‌ای (2014)",
  channel: "باشگاه سینما",
  missing: "باشگاه سینما، دانستنی‌های فیلم",
  duration: "30 دقیقه",
  card: "پست کانال سینما، 24 ساعت",
  terms: "• پست در @cinema_club\n• 24 ساعت می‌ماند، بعد پاک می‌شود\n• 6 ساعت سنجاق می‌شود",
  description: "تبلیغ شما یک روز کامل جلوی چشم 52,000 علاقه‌مند به فیلم.",
  media: "عکس یا ویدیو",
  question: "این تبلیغ برای کدام محصول است؟",
  picked: "• چهارشنبه 14 اکتبر · 10:00\n• پنجشنبه 15 اکتبر · 21:00",
  slots: "• چهارشنبه 14 اکتبر · 10:00\n• پنجشنبه 15 اکتبر · 21:00\n• جمعه 16 اکتبر · 14:00",
  reason: "این تاریخ‌ها برای معرفی محصول خودمان گرفته شده است. هر هفته‌ای در نوامبر مشکلی ندارد.",
  orders: "#1042 · پست کانال سینما، 24 ساعت\n⏳ در حال بررسی",
  problem: "ربات @night_owl_bot هنوز آنجا ادمین نیست.",
  network: "شبکهٔ ترون",
  or_coin: " یا 150.51 TRX",
  choices: "• 1,000 عضو: 30 TRX\n• 2,000 عضو: 60 TRX\n• 5,000 عضو: 150 TRX",
  unit: "هر جایگاه",
  coins: "USDT یا TRX",
  deadline: "چهارشنبه 14 اکتبر · 10:15",
  left: "15 دقیقه",
  note: "در تراکنش 9f2c…41ab برگردانده شد.",
  time: "چهارشنبه 14 اکتبر · 10:00",
};

/** The stand-ins of a bot's language. */
export function samplesFor(botLang: Lang) {
  return botLang === "fa" ? samplesFa : samples;
}

/*
 * Right to left, as the server writes a Persian bot's messages (MessageTexts.Fa.cs), so the preview lines up the way
 * Telegram will: a left-to-right mark before a @username or /command after Persian words, and around a value that
 * starts in Latin letters ("Interstellar (2014)") so its signs stay with it.
 */
const LRM = String.fromCharCode(0x200e);
const MENTION = new RegExp(`(?<![A-Za-z0-9_/:.@<${LRM}])([@/])(?=[A-Za-z0-9_])`, "g");

export function settleText(text: string) {
  return text.replace(MENTION, `${LRM}$1`);
}

export function settleValue(value: string) {
  if (!value) return value;
  const settled = settleText(value);
  const first = /\p{L}/u.exec(settled)?.[0];
  if (!first || !/[A-Za-zÀ-ɏ]/.test(first)) return settled;
  const alnum = /[\p{L}\p{N}]/u;
  return (alnum.test(settled[0]) || settled[0] === LRM ? "" : LRM) + settled + (alnum.test(settled[settled.length - 1]) ? "" : LRM);
}

/** Text tokens and values, settled for a Persian bot; as they are for an English one. */
function settled(tokens: Token[], values: Record<string, string>, botLang: Lang) {
  if (botLang !== "fa") return { tokens, values };
  return {
    tokens: tokens.map((token, i) =>
      token.kind !== "text" ? token
        : tokens[i + 1]?.kind === "var" ? { ...token, value: settleText(`${token.value}x`).slice(0, -1) }
        : { ...token, value: settleText(token.value) },
    ),
    values: Object.fromEntries(Object.entries(values).map(([name, value]) => [name, settleValue(value)])),
  };
}

const allowed = new Set(["b", "strong", "i", "em", "u", "ins", "s", "strike", "del", "a", "code", "pre", "blockquote", "tg-spoiler", "span"]);

type Token =
  | { kind: "text"; value: string }
  | { kind: "var"; name: string; raw: string }
  | { kind: "open"; name: string; attr: string; raw: string }
  | { kind: "close"; name: string; raw: string };

function scan(template: string, html: boolean): Token[] {
  const tokens: Token[] = [];
  let text = "";
  const flush = () => {
    if (text) tokens.push({ kind: "text", value: text });
    text = "";
  };
  let i = 0;
  while (i < template.length) {
    const rest = template.slice(i);
    const variable = /^\{([a-z_]{2,24})\}/.exec(rest);
    if (variable) {
      flush();
      tokens.push({ kind: "var", name: variable[1], raw: variable[0] });
      i += variable[0].length;
      continue;
    }
    if (html && template[i] === "<") {
      const tag = /^<(\/?)([A-Za-z][A-Za-z0-9-]*)((?:\s[^<>]*)?)>/.exec(rest);
      if (tag) {
        flush();
        const name = tag[2].toLowerCase();
        tokens.push(tag[1] === "/" ? { kind: "close", name, raw: tag[0] } : { kind: "open", name, attr: tag[3].trim(), raw: tag[0] });
        i += tag[0].length;
        continue;
      }
    }
    text += template[i];
    i++;
  }
  flush();
  return tokens;
}

function decode(text: string) {
  return text.replace(/&(lt|gt|amp|quot|#\d{1,7}|#[xX][0-9A-Fa-f]{1,6});/g, (_, entity: string) => {
    if (entity === "lt") return "<";
    if (entity === "gt") return ">";
    if (entity === "amp") return "&";
    if (entity === "quot") return '"';
    const code = entity[1] === "x" || entity[1] === "X" ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
    try {
      return String.fromCodePoint(code);
    } catch {
      return "";
    }
  });
}

function hrefOf(attr: string) {
  return /^\s*href\s*=\s*(["'])([^"']*)\1\s*$/i.exec(attr)?.[2] ?? null;
}

function fill(text: string, values: Record<string, string>) {
  return text.replace(/\{([a-z_]{2,24})\}/g, (raw, name: string) => values[name] ?? raw);
}

/** The template checker's words: the server's, in English; the same meaning in Persian, with code kept left to right. */
const PROBLEMS: Copy<{
  empty: string;
  noVariables: (name: string) => string;
  unknownVariable: (name: string, names: string) => string;
  oneLine: string;
  tag: (name: string) => string;
  strayClose: (name: string) => string;
  closeFirst: (open: string, name: string) => string;
  linkAddress: string;
  linkScheme: string;
  spoiler: string;
  blockquote: string;
  codeClass: string;
  noAttributes: (name: string) => string;
  unclosed: (name: string) => string;
  tooLong: (limit: number) => string;
}> = {
  en: {
    empty: "Write something, or reset it to the default.",
    noVariables: (name) => `This text takes no variables, so {${name}} would show as it is.`,
    unknownVariable: (name, names) => `There's no {${name}} here. You can use ${names}.`,
    oneLine: "Buttons fit on one line.",
    tag: (name) => `Telegram can't show <${name}>. Use <b>, <i>, <u>, <s>, <a>, <code>, <pre>, <blockquote> or <tg-spoiler>.`,
    strayClose: (name) => `</${name}> closes something that was never opened.`,
    closeFirst: (open, name) => `Close <${open}> before </${name}>.`,
    linkAddress: 'Links need an address: <a href="https://…">text</a>.',
    linkScheme: "Link addresses start with https://, http:// or tg://.",
    spoiler: 'Telegram only takes <span class="tg-spoiler">.',
    blockquote: "<blockquote> takes nothing but “expandable”.",
    codeClass: "<code> takes nothing but a language class.",
    noAttributes: (name) => `<${name}> doesn't take anything after its name.`,
    unclosed: (name) => `<${name}> is never closed. Add </${name}>.`,
    tooLong: (limit) => `Too long: Telegram takes up to ${limit} characters here.`,
  },
  fa: {
    empty: "چیزی بنویسید، یا آن را به متن پیش‌فرض برگردانید.",
    noVariables: (name) => `این متن متغیری نمی‌پذیرد، پس ${ltr(`{${name}}`)} همان‌طور که هست نمایش داده می‌شود.`,
    unknownVariable: (name, names) => `${ltr(`{${name}}`)} اینجا وجود ندارد. می‌توانید از ${names} استفاده کنید.`,
    oneLine: "دکمه‌ها در یک خط جا می‌شوند.",
    tag: (name) => `تلگرام ${ltr(`<${name}>`)} را نشان نمی‌دهد. از ${ltr("<b>, <i>, <u>, <s>, <a>, <code>, <pre>, <blockquote>, <tg-spoiler>")} استفاده کنید.`,
    strayClose: (name) => `${ltr(`</${name}>`)} چیزی را می‌بندد که هیچ‌وقت باز نشده است.`,
    closeFirst: (open, name) => `${ltr(`<${open}>`)} را پیش از ${ltr(`</${name}>`)} ببندید.`,
    linkAddress: `لینک‌ها نشانی لازم دارند: ${ltr('<a href="https://…">text</a>')}.`,
    linkScheme: `نشانی لینک با ${ltr("https://")}، ${ltr("http://")} یا ${ltr("tg://")} شروع می‌شود.`,
    spoiler: `تلگرام فقط ${ltr('<span class="tg-spoiler">')} را می‌پذیرد.`,
    blockquote: `${ltr("<blockquote>")} جز «expandable» چیزی نمی‌پذیرد.`,
    codeClass: `${ltr("<code>")} جز کلاس زبان چیزی نمی‌پذیرد.`,
    noAttributes: (name) => `${ltr(`<${name}>`)} بعد از نامش چیزی نمی‌پذیرد.`,
    unclosed: (name) => `${ltr(`<${name}>`)} هیچ‌وقت بسته نشده است. ${ltr(`</${name}>`)} را اضافه کنید.`,
    tooLong: (limit) => `خیلی طولانی است: تلگرام اینجا حداکثر ${digits("fa", limit)} نویسه می‌پذیرد.`,
  },
};

/** What's wrong with a template, in the same words as the server (or their Persian), or null. */
export function checkTemplate(
  spec: { format: "html" | "plain"; limit: number; variables: { name: string }[] },
  template: string,
  botLang: Lang = "en",
): string | null {
  const lang = pageLang();
  const say = PROBLEMS[lang];
  if (!template.trim()) return say.empty;
  const names = spec.variables.map((v) => v.name);
  const tokens = scan(template, spec.format === "html");
  for (const token of tokens) {
    if (token.kind !== "var" || names.includes(token.name)) continue;
    return names.length === 0
      ? say.noVariables(token.name)
      : say.unknownVariable(token.name, names.map((n) => (lang === "fa" ? ltr(`{${n}}`) : `{${n}}`)).join(lang === "fa" ? "، " : ", "));
  }

  if (spec.format === "plain") {
    if (spec.limit <= 64 && template.includes("\n")) return say.oneLine;
  } else {
    const open: string[] = [];
    for (const token of tokens) {
      if (token.kind !== "open" && token.kind !== "close") continue;
      if (!allowed.has(token.name)) return say.tag(token.name);
      if (token.kind === "close") {
        if (open.length === 0) return say.strayClose(token.name);
        if (open[open.length - 1] !== token.name) return say.closeFirst(open[open.length - 1], token.name);
        open.pop();
        continue;
      }
      const attr = token.attr;
      if (token.name === "a") {
        const href = hrefOf(attr);
        if (href === null) return say.linkAddress;
        if (!/^(https?|tg):\/\//i.test(fill(href, samples))) return say.linkScheme;
      } else if (token.name === "span") {
        if (!/^\s*class\s*=\s*(["'])tg-spoiler\1\s*$/i.test(attr)) return say.spoiler;
      } else if (token.name === "blockquote") {
        if (attr && attr.toLowerCase() !== "expandable") return say.blockquote;
      } else if (token.name === "code") {
        if (attr && !/^\s*class\s*=\s*(["'])language-[A-Za-z0-9_+#-]{1,24}\1\s*$/i.test(attr)) return say.codeClass;
      } else if (attr) {
        return say.noAttributes(token.name);
      }
      open.push(token.name);
    }
    if (open.length > 0) return say.unclosed(open[open.length - 1]);
  }

  if (visibleLength(spec.format, template, samplesFor(botLang)) > spec.limit) return say.tooLong(spec.limit);
  return null;
}

/** How many characters Telegram would count once the variables are filled in. */
export function visibleLength(format: "html" | "plain", template: string, values: Record<string, string> = samples) {
  if (format === "plain") return fill(template, values).length;
  return scan(template, true).reduce((n, t) => {
    if (t.kind === "text") return n + decode(t.value).length;
    if (t.kind === "var") return n + (values[t.name] ?? t.raw).length;
    return n;
  }, 0);
}

/** A plain text (a button, a pop-up) with its variables filled in, as a bot in that language sends it. */
export function renderPlain(template: string, values: Record<string, string> = samples, botLang: Lang = "en") {
  const { tokens, values: filled } = settled(scan(template, false), values, botLang);
  return tokens.map((t) => (t.kind === "var" ? (filled[t.name] ?? t.raw) : t.kind === "text" ? t.value : t.raw)).join("");
}

interface Node {
  tag: string | null;
  attr: string;
  children: (Node | string)[];
}

/**
 * A message in Telegram's HTML as React elements, the way Telegram shows it. Broken markup is shown as text. A
 * Persian bot's message gets the same direction marks the server gives it.
 */
export function TelegramText({ template, values: given = samples, botLang = "en" }: { template: string; values?: Record<string, string>; botLang?: Lang }) {
  const root: Node = { tag: null, attr: "", children: [] };
  const stack: Node[] = [root];
  const { tokens, values } = settled(scan(template, true), given, botLang);
  for (const token of tokens) {
    const top = stack[stack.length - 1];
    if (token.kind === "text") top.children.push(decode(token.value));
    else if (token.kind === "var") top.children.push(values[token.name] ?? token.raw);
    else if (token.kind === "open" && allowed.has(token.name)) {
      const node: Node = { tag: token.name, attr: token.attr, children: [] };
      top.children.push(node);
      stack.push(node);
    } else if (token.kind === "close" && stack.length > 1 && stack[stack.length - 1].tag === token.name) stack.pop();
    else top.children.push(token.raw);
  }
  return <>{root.children.map((child, i) => draw(child, i, values))}</>;
}

function draw(node: Node | string, key: number, values: Record<string, string>): React.ReactNode {
  if (typeof node === "string") return <React.Fragment key={key}>{node}</React.Fragment>;
  const children = node.children.map((child, i) => draw(child, i, values));
  switch (node.tag) {
    case "b":
    case "strong":
      return <strong key={key} className="font-semibold">{children}</strong>;
    case "i":
    case "em":
      return <em key={key}>{children}</em>;
    case "u":
    case "ins":
      return <u key={key}>{children}</u>;
    case "s":
    case "strike":
    case "del":
      return <s key={key}>{children}</s>;
    case "code":
      return <code key={key} className="rounded bg-black/[0.06] px-1 font-mono text-[0.92em] dark:bg-white/10">{children}</code>;
    case "pre":
      return <pre key={key} className="my-1 overflow-x-auto rounded-md bg-black/[0.06] px-2 py-1.5 font-mono text-[0.9em] dark:bg-white/10">{children}</pre>;
    case "blockquote":
      return <span key={key} className="my-0.5 block border-s-[3px] border-(--tg-accent) bg-(--tg-accent-soft) py-0.5 pe-2 ps-2 rounded-e-md">{children}</span>;
    case "a":
      return (
        <span key={key} title={fill(hrefOf(node.attr) ?? "", values)} className="text-(--tg-link) underline-offset-2 hover:underline">
          {children}
        </span>
      );
    case "tg-spoiler":
    case "span":
      return <span key={key} className="rounded-sm bg-current/15 [filter:blur(3px)] transition-[filter] hover:[filter:none]">{children}</span>;
    default:
      return <React.Fragment key={key}>{children}</React.Fragment>;
  }
}
