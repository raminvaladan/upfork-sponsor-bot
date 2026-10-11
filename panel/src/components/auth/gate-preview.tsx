"use client";

import { Check, Clock3, Film, Lock } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import * as React from "react";
import { LogoMark } from "@/components/brand/logo";
import { useLang } from "@/components/i18n/lang-provider";
import type { Copy } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** The made-up bot, sponsors and film, in the page's language. */
const COPY: Copy<{
  bot: string;
  kind: string;
  sponsors: string[];
  title: string;
  lead: string;
  film: string;
  tail: string;
  join: string;
  joined: string;
  done: string;
  size: string;
  expires: string;
}> = {
  en: {
    bot: "Night Owl Films",
    kind: "bot",
    sponsors: ["Cinema Club", "Daily Trailers", "Film Facts"],
    title: "One step before the film",
    lead: "Join our sponsors to watch",
    film: "Interstellar (2014)",
    tail: ", then tap “I’ve joined”.",
    join: "Join",
    joined: "Joined",
    done: "I’ve joined",
    size: "2.1 GB · protected",
    expires: "This file deletes itself in 59:41",
  },
  fa: {
    bot: "فیلم‌های جغد شب",
    kind: "ربات",
    sponsors: ["باشگاه سینما", "تریلر روزانه", "دانستنی‌های فیلم"],
    title: "یک قدم تا تماشای فیلم",
    lead: "برای تماشای",
    film: "میان‌ستاره‌ای (۲۰۱۴)",
    tail: " در کانال‌های اسپانسر عضو شوید، بعد «عضو شدم» را بزنید.",
    join: "عضویت",
    joined: "عضو شدید",
    done: "عضو شدم",
    size: "۲٫۱ گیگابایت · محافظت‌شده",
    expires: "این فایل تا ۵۹:۴۱ دیگر خودش پاک می‌شود",
  },
};

/**
 * The product in one loop: a visitor arrives from a channel post, joins the sponsors one by one, taps "I've joined",
 * and gets the film. Drawn as a generic chat, not any app's real interface.
 */
export function GatePreview() {
  const reduced = useReducedMotion();
  const t = COPY[useLang()];
  // 0–2: sponsors joined so far · 3: all joined · 4: "I've joined" pressed · 5: delivered
  const [step, setStep] = React.useState(reduced ? 5 : 0);

  React.useEffect(() => {
    if (reduced) return;
    const delays = [1300, 1100, 1100, 900, 700, 3800];
    const id = setTimeout(() => setStep((s) => (s + 1) % 6), delays[step]);
    return () => clearTimeout(id);
  }, [step, reduced]);

  const joined = Math.min(step, 3);
  const delivered = step === 5;

  return (
    <div className="w-full max-w-[380px] overflow-hidden rounded-2xl border border-border bg-card shadow-lift">
      <div className="flex items-center gap-3 border-b border-border px-4 py-3">
        <LogoMark size={34} />
        <div className="min-w-0 flex-1">
          <div className="text-[14px] font-semibold">{t.bot}</div>
          <div className="text-[12px] text-muted-foreground">{t.kind}</div>
        </div>
        <span dir="ltr" className="rounded-full bg-muted px-2 py-0.5 font-mono text-[10.5px] text-muted-foreground">
          /start interstellar
        </span>
      </div>

      <div className="relative min-h-[300px] bg-[radial-gradient(var(--border)_1px,transparent_1px)] [background-size:14px_14px] p-4">
        <AnimatePresence mode="wait" initial={false}>
          {!delivered ? (
            <motion.div
              key="gate"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8, filter: "blur(3px)" }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="w-[92%] rounded-2xl rounded-ss-md border border-border bg-card p-3.5 shadow-soft"
            >
              <div className="flex items-center gap-2 text-[13.5px] font-medium">
                <Lock className="size-3.5 text-amber-text" /> {t.title}
              </div>
              <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
                {t.lead} <span className="font-medium text-foreground">{t.film}</span>
                {t.tail}
              </p>
              <div className="mt-3 grid gap-1.5">
                {t.sponsors.map((name, i) => {
                  const done = i < joined;
                  return (
                    <motion.div
                      key={name}
                      layout
                      className={cn(
                        "flex h-9 items-center justify-center gap-2 rounded-lg border text-[13px] font-medium transition-colors duration-300",
                        done ? "border-green/30 bg-green-soft text-green-text" : "border-border bg-muted/60 text-foreground",
                      )}
                    >
                      {done ? <Check className="size-3.5" strokeWidth={2.75} /> : null}
                      {done ? t.joined : t.join} · {name}
                    </motion.div>
                  );
                })}
                <motion.div
                  animate={step === 4 ? { scale: [1, 0.96, 1] } : { scale: 1 }}
                  transition={{ duration: 0.35 }}
                  className={cn(
                    "mt-1 flex h-9 items-center justify-center gap-2 rounded-lg text-[13px] font-medium transition-colors duration-300",
                    joined === 3 ? "bg-foreground text-background" : "bg-muted text-subtle",
                  )}
                >
                  <Check className="size-3.5" strokeWidth={2.75} /> {t.done}
                </motion.div>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="file"
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              className="w-[92%] rounded-2xl rounded-ss-md border border-border bg-card p-3.5 shadow-soft"
            >
              <div className="flex items-center gap-3">
                <span className="grid size-11 place-items-center rounded-xl bg-blue-soft text-blue-text">
                  <Film className="size-5" />
                </span>
                <div className="min-w-0">
                  <div dir="ltr" className="truncate text-start text-[13.5px] font-medium rtl:text-end">
                    Interstellar.2014.1080p.mkv
                  </div>
                  <div className="font-mono text-[11.5px] text-muted-foreground">{t.size}</div>
                </div>
              </div>
              <div className="mt-3 flex items-center gap-2 rounded-lg bg-amber-soft px-2.5 py-1.5 text-[12px] text-amber-text">
                <Clock3 className="size-3.5" /> {t.expires}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
