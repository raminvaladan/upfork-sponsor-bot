import { LOCALE, digits, pageLang, type Lang } from "@/lib/i18n";

/*
 * Numbers and dates in the page's language (lib/i18n.ts): Persian digits and the Persian calendar on a Persian page.
 * `lang` defaults to the page's; pass it where a component already knows it.
 */

/** "just now", "4 min ago", "3 h ago", "2 days ago", then a date ("همین الان", "۴ دقیقه پیش"… in Persian). */
export function relativeTime(value: string | Date | null | undefined, now = Date.now(), lang: Lang = pageLang()) {
  const fa = lang === "fa";
  if (!value) return fa ? "هرگز" : "never";
  const at = typeof value === "string" ? new Date(value).getTime() : value.getTime();
  const seconds = Math.round((now - at) / 1000);
  if (seconds < 45) return fa ? "همین الان" : "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return fa ? digits(lang, `${minutes} دقیقه پیش`) : `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return fa ? digits(lang, `${hours} ساعت پیش`) : `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) {
    if (days === 1) return fa ? "دیروز" : "yesterday";
    return fa ? digits(lang, `${days} روز پیش`) : `${days} days ago`;
  }
  return new Date(at).toLocaleDateString(LOCALE[lang], { month: "short", day: "numeric", year: "numeric" });
}

/** 1,250 or ۱٬۲۵۰. */
export function count(value: number, lang: Lang = pageLang()) {
  return value.toLocaleString(LOCALE[lang]);
}

/** A short date in the workspace's zone: "Oct 9, 2026" (۱۷ مهر ۱۴۰۵). */
export function shortDate(value: string, timeZone: string, lang: Lang = pageLang()) {
  return new Intl.DateTimeFormat(LOCALE[lang], { timeZone, month: "short", day: "numeric", year: "numeric" }).format(new Date(value));
}

/** "3 bots"; Persian keeps the noun as it is after a number ("۳ ربات"), so `one` is the Persian word there. */
export function plural(n: number, one: string, many = `${one}s`, lang: Lang = pageLang()) {
  return `${count(n, lang)} ${n === 1 || lang === "fa" ? one : many}`;
}
