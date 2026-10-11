"use client";

import { motion, useReducedMotion } from "motion/react";
import { useLang } from "@/components/i18n/lang-provider";
import { count } from "@/lib/format";
import { digits, type Copy } from "@/lib/i18n";
import { percent, type StatsTotals } from "@/lib/statistics";
import { cn } from "@/lib/utils";

const COPY: Copy<{
  opened: string;
  openedNote: string;
  saw: string;
  sawNote: (pct: string) => string;
  joined: string;
  joinedNote: (pct: string) => string;
  got: string;
  gotNote: (pct: string) => string;
  none: string;
  straight: (n: string) => string;
  allGate: string;
}> = {
  en: {
    opened: "Opened a link",
    openedNote: "content links opened while the content was up",
    saw: "Saw the gate",
    sawNote: (pct) => `${pct} still had channels to join`,
    joined: "Joined everything",
    joinedNote: (pct) => `${pct} of them got through`,
    got: "Got the content",
    gotNote: (pct) => `${pct} of opened links delivered`,
    none: "When people open your content links, each step from the post to the file counts here.",
    straight: (n) => `${n} got it straight away, already in every channel; the rest came through the gate.`,
    allGate: "Everyone who got the content came through the gate.",
  },
  fa: {
    opened: "لینک را باز کردند",
    openedNote: "لینک‌های محتوایی که تا محتوا فعال بود باز شدند",
    saw: "قفل عضویت را دیدند",
    sawNote: (pct) => `${pct} هنوز کانالی برای عضویت داشتند`,
    joined: "در همه عضو شدند",
    joinedNote: (pct) => `${pct} از آن‌ها رد شدند`,
    got: "محتوا را گرفتند",
    gotNote: (pct) => `${pct} از لینک‌های بازشده تحویل شد`,
    none: "وقتی مردم لینک‌های محتوای شما را باز کنند، هر قدم از پست تا فایل اینجا شمرده می‌شود.",
    straight: (n) => `${n} نفر همان اول گرفتند، چون در همهٔ کانال‌ها بودند؛ بقیه از قفل عضویت آمدند.`,
    allGate: "همهٔ کسانی که محتوا را گرفتند از قفل عضویت آمدند.",
  },
};

/**
 * The gate funnel: links opened, the gate shown to those missing channels, the ones who joined everything, and the
 * content handed out (to them, and to everyone who was already in). Each bar is drawn against the links opened.
 */
export function Funnel({ totals }: { totals: StatsTotals }) {
  const lang = useLang();
  const t = COPY[lang];
  const reduce = useReducedMotion();
  const { opens, gates, passes, deliveries } = totals;
  const straight = Math.max(0, deliveries - passes);
  const pct = (part: number, whole: number) => {
    const value = percent(part, whole);
    return value === null ? null : digits(lang, `${value}%`);
  };
  const note = (value: string | null, line: (pct: string) => string) => (value === null ? "" : line(value));
  const steps = [
    { label: t.opened, value: opens, bar: "bg-foreground", note: t.openedNote },
    { label: t.saw, value: gates, bar: "bg-amber", note: note(pct(gates, opens), t.sawNote) },
    { label: t.joined, value: passes, bar: "bg-green", note: note(pct(passes, gates), t.joinedNote) },
    { label: t.got, value: deliveries, bar: "bg-blue", note: note(pct(deliveries, opens), t.gotNote) },
  ];
  const max = Math.max(1, opens, deliveries);

  return (
    <div className="grid gap-5">
      <ol className="grid gap-4">
        {steps.map((step, i) => (
          <li key={step.label} className="grid gap-1.5">
            <div className="flex items-baseline justify-between gap-3">
              <span className="flex items-baseline gap-2.5 text-[13.5px]">
                <span className="font-mono text-[11px] text-subtle">{digits(lang, `0${i + 1}`)}</span>
                {step.label}
              </span>
              <span className="font-display tabular text-[22px] leading-none font-medium">{count(step.value, lang)}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted">
              <motion.div
                className={cn("h-full rounded-full", step.bar)}
                initial={reduce ? false : { width: 0 }}
                whileInView={{ width: `${(step.value / max) * 100}%` }}
                viewport={{ once: true }}
                transition={{ duration: 0.9, delay: i * 0.08, ease: [0.16, 1, 0.3, 1] }}
                style={reduce ? { width: `${(step.value / max) * 100}%` } : undefined}
              />
            </div>
            <span className="text-[12px] text-muted-foreground">{step.note || " "}</span>
          </li>
        ))}
      </ol>
      <p className="border-t border-border pt-4 text-[12.5px] leading-relaxed text-muted-foreground">
        {opens === 0 ? t.none : straight > 0 ? t.straight(count(straight, lang)) : t.allGate}
      </p>
    </div>
  );
}
