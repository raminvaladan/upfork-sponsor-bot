"use client";

import { Check, ChevronsUpDown, Layers, Settings2 } from "lucide-react";
import Link from "next/link";
import { StatusDot } from "@/components/ui/badge";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { useBotScope } from "@/lib/bot-scope";
import { statusTones, useBots } from "@/lib/bots";
import { BotAvatar } from "./bot-avatar";

/** Picks which bot the pages show: all of them, or one. Hidden until there is a bot to pick. */
export function BotSwitcher() {
  const { data } = useBots();
  const { botId, setBotId } = useBotScope();
  const bots = data?.bots ?? [];
  if (bots.length === 0) return null;
  const current = bots.find((b) => b.id === botId) ?? null;

  return (
    <Menu>
      <MenuTrigger className="focus-ring flex h-9 max-w-[220px] items-center gap-2 rounded-lg border border-border bg-card pr-2 pl-1.5 text-[13px] transition-colors hover:bg-muted data-[state=open]:bg-muted">
        {current ? (
          <BotAvatar bot={current} size={24} />
        ) : (
          <span className="grid size-6 place-items-center rounded-md bg-muted text-muted-foreground">
            <Layers className="size-3.5" />
          </span>
        )}
        <span className="truncate font-medium">{current ? `@${current.username}` : "All bots"}</span>
        <ChevronsUpDown className="size-3.5 shrink-0 text-subtle" />
      </MenuTrigger>
      <MenuContent align="end" className="w-[260px]">
        <MenuLabel>Show numbers for</MenuLabel>
        <MenuItem onSelect={() => setBotId(null)}>
          <Layers /> All bots
          {!current && <Check className="ml-auto text-foreground!" />}
        </MenuItem>
        <MenuSeparator />
        {bots.map((bot) => (
          <MenuItem key={bot.id} onSelect={() => setBotId(bot.id)} className="h-11">
            <BotAvatar bot={bot} size={26} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium">{bot.name}</span>
              <span className="block truncate font-mono text-[11px] text-muted-foreground">@{bot.username}</span>
            </span>
            {current?.id === bot.id ? <Check className="text-foreground!" /> : <StatusDot tone={statusTones[bot.status]} />}
          </MenuItem>
        ))}
        <MenuSeparator />
        <MenuItem asChild>
          <Link href="/bots">
            <Settings2 /> Manage bots
          </Link>
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
