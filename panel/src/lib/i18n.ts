/*
 * The panel in two languages: English, left to right, and Persian (فارسی), right to left. Each person picks theirs
 * (the language switch in the user menu, Settings → Appearance and the sign-in pages); it's kept in a cookie, so the
 * server draws the page in it from the first byte, `<html lang dir>` included. Until someone picks, the browser's
 * own language decides: Persian for a browser set to Persian, English otherwise.
 *
 * Each component keeps its words in both languages next to its markup: an `en` object and an `fa` one of the same
 * shape (typed so, so a missing translation fails the build), or `t("…", "…")` pairs for lists.
 */

export type Lang = "en" | "fa";

export const LANGS: readonly Lang[] = ["en", "fa"];

/** Each language's writing direction. */
export const DIR: Record<Lang, "ltr" | "rtl"> = { en: "ltr", fa: "rtl" };

/** Each language's own name, as the switch shows it. */
export const LANG_NAME: Record<Lang, string> = { en: "English", fa: "فارسی" };

/** The cookie that keeps the choice: a year, the whole panel. */
export const LANG_COOKIE = "sb_lang";
export const LANG_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** A language from a cookie's value, or null when it isn't one. */
export function parseLang(value: string | null | undefined): Lang | null {
  return value === "fa" || value === "en" ? value : null;
}

/** The language a browser asks for first, of the two: from an Accept-Language header or navigator.languages. */
export function preferredLang(languages: readonly string[]): Lang {
  for (const tag of languages) {
    const primary = tag.trim().toLowerCase().split(/[-;]/)[0];
    if (primary === "fa") return "fa";
    if (primary === "en") return "en";
  }
  return "en";
}

/** What both languages say, as a component keeps it. */
export type Copy<T> = Record<Lang, T>;

/** For words kept in pairs where they're used: `const t = inLang(lang)`, then `t("Bots", "ربات‌ها")`. */
export function inLang(lang: Lang) {
  return <T>(en: T, fa: T): T => (lang === "fa" ? fa : en);
}

/**
 * The calendar each language shows its dates and month grids in. Persian shows Gregorian dates too, with Persian month
 * names ("11 اکتبر 2026"; Ramin's call, 2026-10-11), and weeks from Saturday. Set fa to "persian" for the Solar Hijri
 * calendar ("19 مهر 1405") instead; everything follows (LOCALE, lib/calendar-system.ts, lib/calendar.ts).
 */
export const CALENDAR: Record<Lang, "gregory" | "persian"> = { en: "gregory", fa: "gregory" };

/**
 * The digits each language writes numbers in. Persian pages keep Western digits (0–9) among Persian words: Persian
 * ones broke the panel's rhythm and alignment (Ramin's call, 2026-10-11). Set fa to "arabext" for Persian digits
 * (0–9) everywhere: LOCALE and `digits()` follow.
 */
export const NUMERALS: Record<Lang, "latn" | "arabext"> = { en: "latn", fa: "latn" };

/** The locale each language formats numbers and dates in: its calendar and its digits. */
export const LOCALE: Record<Lang, string> = {
  en: "en-US",
  fa: (() => {
    const keys = [CALENDAR.fa === "persian" ? "" : "ca-gregory", NUMERALS.fa === "latn" ? "nu-latn" : ""].filter(Boolean);
    return keys.length ? `fa-IR-u-${keys.join("-")}` : "fa-IR";
  })(),
};

/** Western digits in Persian ones, for numbers written into Persian copy ("12.5%" → "۱۲٫۵٪"). */
export function persianDigits(text: string): string {
  return text
    .replace(/(\d)\.(?=\d)/g, "$1٫")
    .replace(/(\d)%/g, "$1٪")
    .replace(/[0-9]/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]);
}

/**
 * Text that reads left to right inside a sentence of either direction: a @username, an address, a version. Wrapped in
 * Unicode's left-to-right isolate, so a Persian sentence doesn't carry its "@" to the wrong end.
 */
export function ltr(text: string): string {
  return `${String.fromCharCode(0x2066)}${text}${String.fromCharCode(0x2069)}`;
}

/** The other way round: Persian words inside something laid out left to right (a chart's axis), kept in their order. */
export function rtl(text: string): string {
  return `${String.fromCharCode(0x2067)}${text}${String.fromCharCode(0x2069)}`;
}

/** A number written into copy, in the language's digits (NUMERALS): as it is, unless Persian pages use Persian ones. */
export function digits(lang: Lang, text: string | number): string {
  return NUMERALS[lang] === "arabext" ? persianDigits(String(text)) : String(text);
}

/**
 * The page's language, for code that formats outside React (lib/format.ts, lib/time.ts): what `<html lang>` says.
 * The server draws the panel's data-dependent parts only in the browser (they wait for the API), so on the server
 * this is English, and only the sign-in pages' few numbers are drawn there.
 */
export function pageLang(): Lang {
  return typeof document !== "undefined" && document.documentElement.lang === "fa" ? "fa" : "en";
}
