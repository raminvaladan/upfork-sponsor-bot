import { wallClock, zonedInstant } from "./time";

/**
 * Calendar arithmetic in the workspace's time zone. A Day is a date on the workspace's wall calendar (not the
 * browser's); instants go in and out through the zone, so "Monday 10:00" means 10:00 where the workspace is.
 */
export interface Day {
  year: number;
  month: number;
  day: number;
}

export const weekdayShort = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const weekdayLetters = ["M", "T", "W", "T", "F", "S", "S"];

const utc = (d: Day) => Date.UTC(d.year, d.month - 1, d.day);

export function fromUtc(ms: number): Day {
  const date = new Date(ms);
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

export function addDays(d: Day, n: number): Day {
  return fromUtc(utc(d) + n * 86_400_000);
}

export function addMonths(d: Day, n: number): Day {
  const month = d.month - 1 + n;
  return { year: d.year + Math.floor(month / 12), month: ((month % 12) + 12) % 12 + 1, day: 1 };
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

export function startOfWeek(d: Day) {
  return addDays(d, 1 - isoWeekday(d));
}

/** The six Monday-first weeks a month view shows. */
export function monthGrid(year: number, month: number) {
  const first = startOfWeek({ year, month, day: 1 });
  return Array.from({ length: 42 }, (_, i) => addDays(first, i));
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

/** "10:00". */
export function clockLabel(minutes: number) {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

export function parseClock(text: string) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(text.trim());
  if (!match) return null;
  const minutes = Number(match[1]) * 60 + Number(match[2]);
  return minutes >= 0 && minutes < 1440 ? minutes : null;
}

export function formatDay(d: Day, options: Intl.DateTimeFormatOptions) {
  return new Date(utc(d)).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
}

/** "Mon, Oct 12". */
export function dayLabel(d: Day) {
  return formatDay(d, { weekday: "short", month: "short", day: "numeric" });
}

/** "Oct 12 – 18", "Oct 26 – Nov 1", "Dec 28, 2026 – Jan 3, 2027". */
export function rangeLabel(a: Day, b: Day) {
  if (a.year !== b.year) return `${formatDay(a, { month: "short", day: "numeric", year: "numeric" })} – ${formatDay(b, { month: "short", day: "numeric", year: "numeric" })}`;
  if (a.month !== b.month) return `${formatDay(a, { month: "short", day: "numeric" })} – ${formatDay(b, { month: "short", day: "numeric" })}`;
  return `${formatDay(a, { month: "short", day: "numeric" })} – ${b.day}`;
}

/** "Every day", "Weekdays", "Weekends", or "Mon, Wed, Fri". */
export function weekdaysLabel(days: number[]) {
  const set = [...new Set(days)].sort();
  if (set.length === 7) return "Every day";
  if (set.join() === "1,2,3,4,5") return "Weekdays";
  if (set.join() === "6,7") return "Weekends";
  return set.map((d) => weekdayShort[d - 1]).join(", ");
}

/** Every time of day in steps, as options for a themed select. */
export function timeOptions(step = 15) {
  return Array.from({ length: 1440 / step }, (_, i) => {
    const value = clockLabel(i * step);
    return { value, label: value };
  });
}
