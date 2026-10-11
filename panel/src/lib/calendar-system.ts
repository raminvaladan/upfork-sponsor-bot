import { CALENDAR, LOCALE, digits, type Lang } from "@/lib/i18n";

/*
 * The month grids people pick days from, in the page's calendar (CALENDAR in lib/i18n.ts): Gregorian, Monday first in
 * English and Saturday first in Persian; or, with CALENDAR.fa = "persian", the Solar Hijri calendar in Persian (months
 * from Farvardin to Esfand). Days are always handed in and out as Gregorian dates, so nothing outside the grid changes;
 * the Persian months come from the browser's own calendar data (Intl's "persian" calendar), so leap years are its
 * business, not ours.
 */

/** A day of the Gregorian calendar, as the rest of the panel keeps days. */
export interface GDay {
  year: number;
  month: number;
  day: number;
}

/** A month in the grid's own calendar. */
export interface MonthView {
  year: number;
  month: number;
}

export interface CalendarSystem {
  /** The month, in this calendar, that a Gregorian day falls in. */
  monthOf(day: GDay): MonthView;
  /** A Gregorian day's date in this calendar. */
  dateOf(day: GDay): GDay;
  /** Every day of a month in order, as Gregorian days. */
  days(view: MonthView): GDay[];
  shift(view: MonthView, step: number): MonthView;
  /** "October 2026", "مهر 1405". */
  title(view: MonthView): string;
  /** The weekday letters across the grid's top, from the week's first day. */
  weekdays: string[];
  /** The weekday a week starts on (0 is Sunday, 6 Saturday). */
  firstWeekday: number;
  /** A day's number as printed in the grid. */
  dayNumber(index: number): string;
}

const DAY_MS = 86_400_000;
const utc = (d: GDay) => Date.UTC(d.year, d.month - 1, d.day);
const fromUtc = (ms: number): GDay => {
  const date = new Date(ms);
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
};

/** How many empty cells come before a month's first day in a grid whose weeks start on `firstWeekday`. */
export function leadingBlanks(system: CalendarSystem, first: GDay) {
  return (new Date(utc(first)).getUTCDay() - system.firstWeekday + 7) % 7;
}

function shiftMonths(view: MonthView, step: number, months: number): MonthView {
  const index = view.year * months + (view.month - 1) + step;
  return { year: Math.floor(index / months), month: (index % months) + 1 };
}

function gregorian(lang: Lang): CalendarSystem {
  const locale = LOCALE[lang];
  const fa = lang === "fa";
  return {
    monthOf: (day) => ({ year: day.year, month: day.month }),
    dateOf: (day) => day,
    days: (view) => {
      const length = new Date(Date.UTC(view.year, view.month, 0)).getUTCDate();
      return Array.from({ length }, (_, i) => ({ year: view.year, month: view.month, day: i + 1 }));
    },
    shift: (view, step) => shiftMonths(view, step, 12),
    title: (view) =>
      new Date(Date.UTC(view.year, view.month - 1, 1)).toLocaleDateString(locale, { month: "long", year: "numeric", timeZone: "UTC" }),
    weekdays: fa ? ["ش", "ی", "د", "س", "چ", "پ", "ج"] : ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"],
    firstWeekday: fa ? 6 : 1,
    dayNumber: (index) => digits(lang, index + 1),
  };
}

/** The Persian date of a Gregorian day, read from Intl in Western digits. */
const persianParts = new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn", {
  timeZone: "UTC",
  year: "numeric",
  month: "numeric",
  day: "numeric",
});
function toPersian(ms: number) {
  const parts = persianParts.formatToParts(new Date(ms));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { year: get("year"), month: get("month"), day: get("day") };
}

/** The Gregorian day a Persian month starts on: an estimate from Nowruz, then a few days' search. */
function persianMonthStart(view: MonthView): number {
  const offset = view.month <= 7 ? (view.month - 1) * 31 : 186 + (view.month - 7) * 30;
  let ms = Date.UTC(view.year + 621, 2, 21) + offset * DAY_MS;
  for (let i = 0; i < 6; i++) {
    const p = toPersian(ms);
    const ahead = (p.year - view.year) * 12 + (p.month - view.month);
    if (ahead === 0 && p.day === 1) return ms;
    // Within a day or two of the start: step back to the 1st, or forward into the month.
    ms += ahead < 0 ? (32 - p.day) * DAY_MS : ahead > 0 ? -p.day * DAY_MS : -(p.day - 1) * DAY_MS;
  }
  return ms;
}

const persian: CalendarSystem = {
  monthOf: (day) => {
    const p = toPersian(utc(day));
    return { year: p.year, month: p.month };
  },
  dateOf: (day) => toPersian(utc(day)),
  days: (view) => {
    const start = persianMonthStart(view);
    const days: GDay[] = [];
    for (let ms = start; toPersian(ms).month === view.month && days.length < 31; ms += DAY_MS) days.push(fromUtc(ms));
    return days;
  },
  shift: (view, step) => shiftMonths(view, step, 12),
  // "مهر 1405", the month first, as Persian calendars head their months.
  title: (view) => {
    const first = new Date(persianMonthStart(view));
    const month = new Intl.DateTimeFormat("fa-IR", { month: "long", timeZone: "UTC" }).format(first);
    return `${month} ${digits("fa", view.year)}`;
  },
  weekdays: ["ش", "ی", "د", "س", "چ", "پ", "ج"],
  firstWeekday: 6,
  dayNumber: (index) => digits("fa", index + 1),
};

/** The grid's calendar for a language (CALENDAR in lib/i18n.ts). */
export function calendarFor(lang: Lang): CalendarSystem {
  return CALENDAR[lang] === "persian" ? persian : gregorian(lang);
}
