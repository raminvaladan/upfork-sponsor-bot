import type { Metadata } from "next";
import { cookies } from "next/headers";
import { DEFAULT_LANG, LANG_COOKIE, parseLang, type Lang } from "@/lib/i18n";

/** The language to draw this page in: the person's choice (the cookie), else English. */
export async function getLang(): Promise<Lang> {
  return parseLang((await cookies()).get(LANG_COOKIE)?.value) ?? DEFAULT_LANG;
}

/** A page's title in the reader's language, for a page's generateMetadata. */
export async function pageTitle(en: string, fa: string): Promise<Metadata> {
  return { title: (await getLang()) === "fa" ? fa : en };
}
