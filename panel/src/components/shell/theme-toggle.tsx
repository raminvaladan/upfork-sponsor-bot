"use client";

import { Moon, Sun } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useTheme } from "next-themes";
import { useLang } from "@/components/i18n/lang-provider";
import { Tooltip } from "@/components/ui/tooltip";
import { useMounted } from "@/lib/hooks";

/** Sun ↔ moon with a small rotate-and-scale crossfade. Flips between light and dark; Settings offers "System". */
export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useMounted();
  const dark = mounted && resolvedTheme === "dark";
  const fa = useLang() === "fa";

  return (
    <Tooltip content={dark ? (fa ? "حالت روشن" : "Switch to light") : fa ? "حالت تیره" : "Switch to dark"} side="bottom">
      <button
        type="button"
        onClick={() => setTheme(dark ? "light" : "dark")}
        className="focus-ring relative grid size-9 place-items-center overflow-hidden rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        aria-label={dark ? (fa ? "رفتن به حالت روشن" : "Switch to light theme") : fa ? "رفتن به حالت تیره" : "Switch to dark theme"}
      >
        <AnimatePresence initial={false} mode="wait">
          <motion.span
            key={dark ? "moon" : "sun"}
            initial={{ opacity: 0, rotate: -60, scale: 0.6 }}
            animate={{ opacity: 1, rotate: 0, scale: 1 }}
            exit={{ opacity: 0, rotate: 60, scale: 0.6 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className="grid place-items-center"
          >
            {dark ? <Moon className="size-[17px]" /> : <Sun className="size-[17px]" />}
          </motion.span>
        </AnimatePresence>
      </button>
    </Tooltip>
  );
}
