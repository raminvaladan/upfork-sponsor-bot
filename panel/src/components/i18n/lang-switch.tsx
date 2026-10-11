"use client";

import { Languages } from "lucide-react";
import { Tooltip } from "@/components/ui/tooltip";
import { LANG_NAME, type Lang } from "@/lib/i18n";
import { setLang, useLang } from "./lang-provider";

/**
 * The other language, one click away: "فارسی" on an English page, "English" on a Persian one. For the pages before
 * signing in; inside the panel the choice is in the user menu and Settings → Appearance.
 */
export function LangSwitch() {
  const lang = useLang();
  const other: Lang = lang === "fa" ? "en" : "fa";
  return (
    <Tooltip content={other === "fa" ? "نمایش پنل به فارسی" : "Show the panel in English"} side="bottom">
      <button
        type="button"
        lang={other}
        onClick={() => setLang(other)}
        className="focus-ring flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <Languages className="size-4" />
        {LANG_NAME[other]}
      </button>
    </Tooltip>
  );
}
