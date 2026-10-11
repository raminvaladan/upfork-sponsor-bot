import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { LANG_COOKIE, parseLang, preferredLang, type Lang } from "@/lib/i18n";

/** The language to draw this page in: the person's choice (the cookie), else what their browser asks for. */
export async function getLang(): Promise<Lang> {
  const chosen = parseLang((await cookies()).get(LANG_COOKIE)?.value);
  if (chosen) return chosen;
  const accept = (await headers()).get("accept-language") ?? "";
  return preferredLang(accept.split(","));
}

/** A page's title in the reader's language, for a page's generateMetadata. */
export async function pageTitle(en: string, fa: string): Promise<Metadata> {
  return { title: (await getLang()) === "fa" ? fa : en };
}
