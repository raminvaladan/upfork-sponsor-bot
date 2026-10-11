"use client";

import { Direction } from "radix-ui";
import * as React from "react";
import { DIR, LANG_COOKIE, LANG_COOKIE_MAX_AGE, type Lang } from "@/lib/i18n";

const LangContext = React.createContext<Lang>("en");

/**
 * The page's language for everything under it (app/layout.tsx reads it from the cookie), and its direction for
 * Radix's menus, selects and tooltips, which then open and move the right way in Persian.
 */
export function LangProvider({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  return (
    <LangContext value={lang}>
      <Direction.Provider dir={DIR[lang]}>{children}</Direction.Provider>
    </LangContext>
  );
}

/** The language this page is in. */
export function useLang(): Lang {
  return React.useContext(LangContext);
}

/**
 * Keeps a language for this browser and draws the page again in it, direction and all. The bots' default texts follow:
 * whoever may manage bots switches them too (texts rewritten by hand stay); for anyone else that call is refused, quietly.
 */
export async function setLang(lang: Lang) {
  try {
    await fetch("/api/bots/language", {
      method: "PUT",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ language: lang }),
    });
  } catch {
    // Offline or refused: the panel still switches; the bots keep their language.
  }
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${LANG_COOKIE}=${lang}; Path=/; Max-Age=${LANG_COOKIE_MAX_AGE}; SameSite=Lax${secure}`;
  window.location.reload();
}
