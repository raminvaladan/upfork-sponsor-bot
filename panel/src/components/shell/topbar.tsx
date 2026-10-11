"use client";

import { Menu as MenuIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogoMark } from "@/components/brand/logo";
import { BotSwitcher } from "@/components/bots/bot-switcher";
import { useLang } from "@/components/i18n/lang-provider";
import { Badge } from "@/components/ui/badge";
import { Tooltip } from "@/components/ui/tooltip";
import { findNavItem } from "@/content/nav";
import { count } from "@/lib/format";
import { type Copy } from "@/lib/i18n";
import { useMe } from "@/lib/session";
import { summarize, useSystemStatus } from "./system-status";
import { ThemeToggle } from "./theme-toggle";

const COPY: Copy<{
  details: (version: string, database: string, worker: boolean) => string;
  ms: (n: string) => string;
  down: string;
  asking: string;
  openMenu: string;
  overview: string;
  breadcrumb: string;
  workspace: string;
  notFound: string;
}> = {
  en: {
    details: (version, database, worker) => `API ${version} · database ${database} · worker ${worker ? "online" : "offline"}`,
    ms: (n) => `${n} ms`,
    down: "down",
    asking: "Asking the server…",
    openMenu: "Open menu",
    overview: "Overview",
    breadcrumb: "Breadcrumb",
    workspace: "Workspace",
    notFound: "Not found",
  },
  fa: {
    details: (version, database, worker) => `API ${version} · دیتابیس ${database} · ورکر ${worker ? "آنلاین" : "آفلاین"}`,
    ms: (n) => `${n} میلی‌ثانیه`,
    down: "از کار افتاده",
    asking: "در حال پرسیدن از سرور…",
    openMenu: "باز کردن منو",
    overview: "نمای کلی",
    breadcrumb: "مسیر صفحه",
    workspace: "فضای کاری",
    notFound: "پیدا نشد",
  },
};

function StatusPill() {
  const { data, isError } = useSystemStatus();
  const lang = useLang();
  const t = COPY[lang];
  const verdict = summarize(data, isError, lang);
  const details = data
    ? t.details(data.version, data.database.ok ? t.ms(count(data.database.latencyMs ?? 0, lang)) : t.down, data.worker.ok)
    : t.asking;
  return (
    <Tooltip content={details} side="bottom">
      <Link href="/" className="focus-ring hidden rounded-full sm:block" aria-label={`${verdict.label}. ${details}`}>
        <Badge tone={verdict.tone} pulse={verdict.tone === "green"} dot={verdict.tone !== "green"} className="h-7 px-3">
          {verdict.label}
        </Badge>
      </Link>
    </Tooltip>
  );
}

export function Topbar({ onOpenMenu }: { onOpenMenu: () => void }) {
  const pathname = usePathname();
  const { data: me } = useMe();
  const current = findNavItem(pathname);
  const lang = useLang();
  const t = COPY[lang];

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-3 border-b border-border bg-background/80 px-4 backdrop-blur-md sm:px-6 lg:px-8">
      <button
        type="button"
        onClick={onOpenMenu}
        className="focus-ring -ms-1 grid size-9 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground lg:hidden"
        aria-label={t.openMenu}
      >
        <MenuIcon className="size-5" />
      </button>
      <Link href="/" className="focus-ring rounded-lg lg:hidden" aria-label={t.overview}>
        <LogoMark size={28} />
      </Link>

      <nav aria-label={t.breadcrumb} className="min-w-0 flex-1">
        <ol className="flex min-w-0 items-center gap-2 text-[13.5px]">
          <li className="hidden truncate text-muted-foreground md:block">{me?.workspace.name ?? t.workspace}</li>
          <li aria-hidden className="hidden text-border-strong md:block">
            /
          </li>
          <li className="truncate font-medium text-foreground">{current?.title[lang] ?? t.notFound}</li>
        </ol>
      </nav>

      <div className="flex items-center gap-2">
        <BotSwitcher />
        <StatusPill />
        <ThemeToggle />
      </div>
    </header>
  );
}
