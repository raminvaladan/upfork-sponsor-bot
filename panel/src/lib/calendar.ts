import { calendarFor, leadingBlanks, type MonthView } from "./calendar-system";
import { LOCALE, digits, pageLang, type Lang } from "./i18n";
import { wallClock, zonedInstant } from "./time";

/**
 * Calendar arithmetic in the workspace's time zone. A Day is a date on the workspace's wall calendar (not the
 * browser's); instants go in and out through the zone, so "Monday 10:00" means 10:00 where the workspace is.
 *
 * Days are Gregorian dates everywhere in code. What people see follows their language (lib/calendar-system.ts): weeks
 * from Monday in English, from Saturday in Persian, in the language's calendar (Gregorian for both today; CALENDAR in
 * lib/i18n.ts). Weekdays are ISO numbers (1 for Monday through 7 for Sunday), as the server keeps them; only their
 * order on screen changes.
 */
export interface Day {
  year: number;
  month: number;
  day: number;
}

const WEEKDAYS: Record<Lang, { short: string[]; letter: string[] }> = {
  en: {
    short: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
    letter: ["M", "T", "W", "T", "F", "S", "S"],
  },
  fa: {
    short: ["دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه", "شنبه", "یکشنبه"],
    letter: ["د", "س", "چ", "پ", "ج", "ش", "ی"],
  },
};

/** A weekday's name (1 is Monday): "Tue" or "سه‌شنبه"; "T" or "س" as a letter. */
export function weekdayName(weekday: number, lang: Lang = pageLang(), style: "short" | "letter" = "short") {
  return WEEKDAYS[lang][style][weekday - 1];
}

/** The weekdays in the order a week runs on screen: Monday first in English, Saturday first in Persian. */
export function weekOrder(lang: Lang = pageLang()) {
  return lang === "fa" ? [6, 7, 1, 2, 3, 4, 5] : [1, 2, 3, 4, 5, 6, 7];
}

/** Quick picks for a week's days: every day, then the working week and the weekend as each language's readers keep them. */
export function weekdayPresets(lang: Lang = pageLang()) {
  return lang === "fa"
    ? [
        { label: "هر روز", days: [1, 2, 3, 4, 5, 6, 7] },
        { label: "شنبه تا چهارشنبه", days: [1, 2, 3, 6, 7] },
        { label: "پنجشنبه و جمعه", days: [4, 5] },
      ]
    : [
        { label: "Every day", days: [1, 2, 3, 4, 5, 6, 7] },
        { label: "Weekdays", days: [1, 2, 3, 4, 5] },
        { label: "Weekends", days: [6, 7] },
      ];
}

const utc = (d: Day) => Date.UTC(d.year, d.month - 1, d.day);

export function fromUtc(ms: number): Day {
  const date = new Date(ms);
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

export function addDays(d: Day, n: number): Day {
  return fromUtc(utc(d) + n * 86_400_000);
}

/** The first day of the month `n` months from d's, in the language's calendar. */
export function addMonths(d: Day, n: number, lang: Lang = pageLang()): Day {
  const system = calendarFor(lang);
  return system.days(system.shift(system.monthOf(d), n))[0];
}

/** Days from a to b (b − a). */
export function daysBetween(a: Day, b: Day) {
  return Math.round((utc(b) - utc(a)) / 86_400_000);
}

export function dayKey(d: Day) {
  return `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;
}

export function parseDayKey(key: string): Day {
  const [year, month, day] = key.split("-").map(Number);
  return { year, month, day };
}

export function sameDay(a: Day, b: Day) {
  return a.year === b.year && a.month === b.month && a.day === b.day;
}

export function compareDays(a: Day, b: Day) {
  return utc(a) - utc(b);
}

/** 1 for Monday through 7 for Sunday. */
export function isoWeekday(d: Day) {
  return ((new Date(utc(d)).getUTCDay() + 6) % 7) + 1;
}

/** The first day of d's week: its Monday in English, its Saturday in Persian. */
export function startOfWeek(d: Day, lang: Lang = pageLang()) {
  return addDays(d, -weekOrder(lang).indexOf(isoWeekday(d)));
}

/** The month, in the language's calendar, that a day falls in. */
export function monthOf(d: Day, lang: Lang = pageLang()): MonthView {
  return calendarFor(lang).monthOf(d);
}

export function sameMonth(a: MonthView, b: MonthView) {
  return a.year === b.year && a.month === b.month;
}

/** "October 2026", "مهر 1405". */
export function monthTitle(view: MonthView, lang: Lang = pageLang()) {
  return calendarFor(lang).title(view);
}

/** The six weeks a month view shows, from the week its first day falls in. */
export function monthGrid(view: MonthView, lang: Lang = pageLang()) {
  const system = calendarFor(lang);
  const first = system.days(view)[0];
  const start = addDays(first, -leadingBlanks(system, first));
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

/** A day's number in its month, in the language's calendar: 11 for October 11, 19 for 19 Mehr. */
export function monthDay(d: Day, lang: Lang = pageLang()) {
  return calendarFor(lang).dateOf(d).day;
}

export function dayOf(instant: Date | string, timeZone: string): Day {
  const w = wallClock(timeZone, typeof instant === "string" ? new Date(instant) : instant);
  return { year: w.year, month: w.month, day: w.day };
}

/** Minutes after the workspace's midnight. */
export function minutesOf(instant: Date | string, timeZone: string) {
  const w = wallClock(timeZone, typeof instant === "string" ? new Date(instant) : instant);
  return w.hour * 60 + w.minute;
}

/** The instant a wall-clock time on a day stands for. */
export function at(d: Day, minutes: number, timeZone: string) {
  return zonedInstant(timeZone, { ...d, hour: Math.floor(minutes / 60), minute: minutes % 60 });
}

export function dayStart(d: Day, timeZone: string) {
  return at(d, 0, timeZone);
}

/** "10:00" (10:00). */
export function clockLabel(minutes: number, lang: Lang = pageLang()) {
  return digits(lang, `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`);
}

/** Times of day in order, joined: "10:00, 14:00, 21:00" (10:00، 14:00، 21:00). */
export function clockList(times: number[], lang: Lang = pageLang()) {
  return [...times].sort((a, b) => a - b).map((t) => clockLabel(t, lang)).join(lang === "fa" ? "، " : ", ");
}

/** Reads "10:00" back: always Western digits, as the time pickers' values keep them. */
export function parseClock(text: string) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(text.trim());
  if (!match) return null;
  const minutes = Number(match[1]) * 60 + Number(match[2]);
  return minutes >= 0 && minutes < 1440 ? minutes : null;
}

/** A day in the language's calendar and digits. */
export function formatDay(d: Day, options: Intl.DateTimeFormatOptions, lang: Lang = pageLang()) {
  return new Date(utc(d)).toLocaleDateString(LOCALE[lang], { ...options, timeZone: "UTC" });
}

/** "Mon, Oct 12" (یکشنبه 19 مهر). */
export function dayLabel(d: Day, lang: Lang = pageLang()) {
  return lang === "fa" ? formatDay(d, { weekday: "long", month: "long", day: "numeric" }, lang) : formatDay(d, { weekday: "short", month: "short", day: "numeric" }, lang);
}

/** A day's day, month and year in the language's calendar, as printed: "19", "مهر", "1405". */
function partsOf(d: Day, lang: Lang) {
  const parts = new Intl.DateTimeFormat(LOCALE[lang], { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" }).formatToParts(new Date(utc(d)));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return { day: get("day"), month: get("month"), year: get("year") };
}

/** "Oct 12 – 18", "Oct 26 – Nov 1", "Dec 28, 2026 – Jan 3, 2027" ("19 تا 25 مهر", "28 مهر تا 4 آبان"). */
export function rangeLabel(a: Day, b: Day, lang: Lang = pageLang()) {
  if (lang === "fa") {
    const x = partsOf(a, lang);
    const y = partsOf(b, lang);
    if (x.year !== y.year) return `${x.day} ${x.month} ${x.year} تا ${y.day} ${y.month} ${y.year}`;
    if (x.month !== y.month) return `${x.day} ${x.month} تا ${y.day} ${y.month}`;
    return `${x.day} تا ${y.day} ${y.month}`;
  }
  if (a.year !== b.year) return `${formatDay(a, { month: "short", day: "numeric", year: "numeric" }, lang)} – ${formatDay(b, { month: "short", day: "numeric", year: "numeric" }, lang)}`;
  if (a.month !== b.month) return `${formatDay(a, { month: "short", day: "numeric" }, lang)} – ${formatDay(b, { month: "short", day: "numeric" }, lang)}`;
  return `${formatDay(a, { month: "short", day: "numeric" }, lang)} – ${b.day}`;
}

/** "Every day", "Weekdays", "Weekends", or "Mon, Wed, Fri" ("هر روز", "شنبه تا چهارشنبه", "شنبه، دوشنبه و چهارشنبه"). */
export function weekdaysLabel(days: number[], lang: Lang = pageLang()) {
  const set = [...new Set(days)].sort();
  const preset = weekdayPresets(lang).find((p) => [...p.days].sort().join() === set.join());
  if (preset) return preset.label;
  if (lang === "en") return set.map((d) => weekdayName(d, lang)).join(", ");
  // Persian: in the week's own order, a run of three or more as "from … to …", else the names with "and" before the last.
  const order = weekOrder(lang).filter((d) => set.includes(d));
  const positions = order.map((d) => weekOrder(lang).indexOf(d));
  const run = order.length >= 3 && positions.every((p, i) => i === 0 || p === positions[i - 1] + 1);
  const names = order.map((d) => weekdayName(d, lang));
  if (run) return `${names[0]} تا ${names[names.length - 1]}`;
  return names.length > 1 ? `${names.slice(0, -1).join("، ")} و ${names[names.length - 1]}` : names[0] ?? "";
}

/** Every time of day in steps, as options for a themed select: values in Western digits, labels in the page's. */
export function timeOptions(step = 15, lang: Lang = pageLang()) {
  return Array.from({ length: 1440 / step }, (_, i) => ({ value: clockLabel(i * step, "en"), label: clockLabel(i * step, lang) }));
}
