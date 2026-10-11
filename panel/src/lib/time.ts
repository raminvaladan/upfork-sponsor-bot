import { LOCALE, digits, pageLang, type Lang } from "@/lib/i18n";

/**
 * Every time the panel shows is in the workspace's time zone, not the browser's, and in the page's language
 * (lib/i18n.ts). What's read back as numbers (partsIn, wallClock) is always parsed in English.
 */

export function partsIn(timeZone: string, date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
    weekday: "short",
    day: "numeric",
    month: "short",
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return {
    hour: Number(get("hour")),
    minute: Number(get("minute")),
    weekday: get("weekday"),
    day: get("day"),
    month: get("month"),
  };
}

export function greeting(timeZone: string, date = new Date(), lang: Lang = pageLang()) {
  const { hour } = partsIn(timeZone, date);
  const fa = lang === "fa";
  if (hour < 5) return fa ? "شب بخیر" : "Good night";
  if (hour < 12) return fa ? "صبح بخیر" : "Good morning";
  if (hour < 18) return fa ? "عصر بخیر" : "Good afternoon";
  return fa ? "شب بخیر" : "Good evening";
}

/** "14:30" (۱۴:۳۰). */
export function clock(timeZone: string, date = new Date(), lang: Lang = pageLang()) {
  return new Intl.DateTimeFormat(lang === "fa" ? LOCALE.fa : "en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);
}

/** "Sunday, October 11" (یکشنبه ۱۹ مهر). */
export function longDate(timeZone: string, date = new Date(), lang: Lang = pageLang()) {
  return new Intl.DateTimeFormat(LOCALE[lang], { timeZone, weekday: "long", month: "long", day: "numeric" }).format(date);
}

/** A calendar chip's weekday and day of the month in a zone: "Sun" and "11", or "یکشنبه" and "۱۹" (Persian calendar). */
export function chipDay(timeZone: string, date = new Date(), lang: Lang = pageLang()) {
  if (lang === "en") {
    const { weekday, day } = partsIn(timeZone, date);
    return { weekday, day };
  }
  const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(LOCALE[lang], { timeZone, ...options }).format(date);
  return { weekday: format({ weekday: "short" }), day: format({ day: "numeric" }) };
}

/** "UTC+03:30" for a zone right now. */
export function offsetLabel(timeZone: string, date = new Date()) {
  try {
    const name = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" })
      .formatToParts(date)
      .find((p) => p.type === "timeZoneName")?.value;
    if (!name || name === "GMT") return "UTC+00:00";
    return name.replace("GMT", "UTC");
  } catch {
    return "";
  }
}

export function offsetMinutes(timeZone: string, date = new Date()) {
  const label = offsetLabel(timeZone, date);
  const match = /UTC([+-])(\d{2}):(\d{2})/.exec(label);
  if (!match) return 0;
  const minutes = Number(match[2]) * 60 + Number(match[3]);
  return match[1] === "-" ? -minutes : minutes;
}

export interface ZoneOption {
  value: string;
  label: string;
  hint: string;
  offset: number;
}

/** Every IANA zone the browser knows, sorted by offset then name, with "UTC" first. */
export function zoneOptions(): ZoneOption[] {
  const ids: string[] =
    typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : ["UTC"];
  const now = new Date();
  const zones = ids
    .filter((id) => id.includes("/") && !id.startsWith("Etc/"))
    .map((id) => ({
      value: id,
      label: id.replaceAll("_", " ").replace("/", " / "),
      hint: offsetLabel(id, now),
      offset: offsetMinutes(id, now),
    }))
    .sort((a, b) => a.offset - b.offset || a.label.localeCompare(b.label));
  return [{ value: "UTC", label: "UTC", hint: "UTC+00:00", offset: 0 }, ...zones];
}

export function browserZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export interface WallClock {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

/** An instant as the clock on the wall shows it in a zone. */
export function wallClock(timeZone: string, date: Date): WallClock {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return { year: get("year"), month: get("month"), day: get("day"), hour: get("hour"), minute: get("minute") };
}

/** The instant a wall-clock time in a zone stands for (daylight-saving shifts settle in two passes). */
export function zonedInstant(timeZone: string, wall: WallClock) {
  const naive = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute);
  let guess = naive;
  for (let i = 0; i < 2; i++) guess = naive - offsetMinutes(timeZone, new Date(guess)) * 60_000;
  return new Date(guess);
}

/** "Oct 9, 14:30" in a zone, with the year when it isn't this year. */
export function dateTime(value: string | Date, timeZone: string, lang: Lang = pageLang()) {
  const date = typeof value === "string" ? new Date(value) : value;
  const sameYear = wallClock(timeZone, date).year === wallClock(timeZone, new Date()).year;
  return new Intl.DateTimeFormat(LOCALE[lang], {
    timeZone,
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

/** "in 3 days", "in 5 h", "2 days ago": a moment relative to now, coarse ("۳ روز دیگر", "۲ روز پیش"). */
export function fromNow(value: string | Date, now = Date.now(), lang: Lang = pageLang()) {
  const at = typeof value === "string" ? new Date(value).getTime() : value.getTime();
  const minutes = Math.round((at - now) / 60_000);
  const abs = Math.abs(minutes);
  if (lang === "fa") {
    const span = abs < 60 ? `${abs} دقیقه` : abs < 36 * 60 ? `${Math.round(abs / 60)} ساعت` : `${Math.round(abs / 1440)} روز`;
    return digits(lang, minutes >= 0 ? `${span} دیگر` : `${span} پیش`);
  }
  const span = abs < 60 ? `${abs} min` : abs < 36 * 60 ? `${Math.round(abs / 60)} h` : `${Math.round(abs / 1440)} days`;
  return minutes >= 0 ? `in ${span}` : `${span} ago`;
}
