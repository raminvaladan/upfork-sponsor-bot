"use client";

import { motion, useReducedMotion } from "motion/react";
import { count } from "@/lib/format";
import { percent, type StatsTotals } from "@/lib/statistics";
import { cn } from "@/lib/utils";

/**
 * The gate funnel: links opened, the gate shown to those missing channels, the ones who joined everything, and the
 * content handed out (to them, and to everyone who was already in). Each bar is drawn against the links opened.
 */
export function Funnel({ totals }: { totals: StatsTotals }) {
  const reduce = useReducedMotion();
  const { opens, gates, passes, deliveries } = totals;
  const straight = Math.max(0, deliveries - passes);
  const steps = [
    { label: "Opened a link", value: opens, bar: "bg-foreground", note: "content links opened while the content was up" },
    { label: "Saw the gate", value: gates, bar: "bg-amber", note: percent(gates, opens) === null ? "" : `${percent(gates, opens)}% still had channels to join` },
    { label: "Joined everything", value: passes, bar: "bg-green", note: percent(passes, gates) === null ? "" : `${percent(passes, gates)}% of them got through` },
    { label: "Got the content", value: deliveries, bar: "bg-blue", note: percent(deliveries, opens) === null ? "" : `${percent(deliveries, opens)}% of opened links delivered` },
  ];
  const max = Math.max(1, opens, deliveries);

  return (
    <div className="grid gap-5">
      <ol className="grid gap-4">
        {steps.map((step, i) => (
          <li key={step.label} className="grid gap-1.5">
            <div className="flex items-baseline justify-between gap-3">
              <span className="flex items-baseline gap-2.5 text-[13.5px]">
                <span className="font-mono text-[11px] text-subtle">0{i + 1}</span>
                {step.label}
              </span>
              <span className="font-display tabular text-[22px] leading-none font-medium">{count(step.value)}</span>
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
            <span className="text-[12px] text-muted-foreground">{step.note || " "}</span>
          </li>
        ))}
      </ol>
      <p className="border-t border-border pt-4 text-[12.5px] leading-relaxed text-muted-foreground">
        {opens === 0
          ? "When people open your content links, each step from the post to the file counts here."
          : straight > 0
            ? `${count(straight)} got it straight away, already in every channel; the rest came through the gate.`
            : "Everyone who got the content came through the gate."}
      </p>
    </div>
  );
}
