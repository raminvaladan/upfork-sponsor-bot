"use client";

import { Check } from "lucide-react";
import { usePathname } from "next/navigation";
import { useLang } from "@/components/i18n/lang-provider";
import { Badge } from "@/components/ui/badge";
import { Corners, IconTile } from "@/components/ui/marks";
import { Reveal } from "@/components/ui/reveal";
import { findNavItem } from "@/content/nav";
import { PageHeader, PageSection } from "./page";

/** Stands in for a section a later phase builds: what it will do, so the shell already reads as the whole product. */
export function PlannedPage() {
  const pathname = usePathname();
  const item = findNavItem(pathname);
  const lang = useLang();
  if (!item?.planned) return null;
  const Icon = item.icon;

  return (
    <>
      <PageHeader
        eyebrow={<Badge tone="outline">Arrives in phase {item.planned.phase}</Badge>}
        title={item.title[lang]}
        description={item.planned.summary}
      />
      <PageSection>
        <div className="relative grid grid-cols-1 border border-border md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <Corners />
          <div className="flex flex-col justify-between gap-10 border-b border-border p-8 md:border-e md:border-b-0">
            <IconTile className="size-11 [&_svg]:size-5">
              <Icon />
            </IconTile>
            <div>
              <div className="font-mono text-xs tracking-wide text-subtle uppercase">Phase {item.planned.phase}</div>
              <p className="mt-2 font-display text-[26px] leading-tight font-medium text-balance">
                This page is planned and on its way.
              </p>
            </div>
          </div>
          <ul className="divide-y divide-border">
            {item.planned.points.map((point, i) => (
              <Reveal as="li" key={point} delay={i * 0.06} className="flex items-center gap-4 px-8 py-5">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-green-soft text-green-text">
                  <Check className="size-3.5" strokeWidth={2.5} />
                </span>
                <span className="text-[15px]">{point}</span>
              </Reveal>
            ))}
          </ul>
        </div>
      </PageSection>
    </>
  );
}
