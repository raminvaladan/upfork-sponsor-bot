"use client";

import * as React from "react";
import { cn, initials, tintFor } from "@/lib/utils";

const tints = {
  blue: "bg-blue-soft text-blue-text",
  green: "bg-green-soft text-green-text",
  violet: "bg-violet-soft text-violet-text",
  amber: "bg-amber-soft text-amber-text",
  rose: "bg-rose-soft text-rose-text",
} as const;

/** The bot's Telegram photo (served by the panel, never from Telegram directly), or its initials on a tint. */
export function BotAvatar({
  bot,
  size = 40,
  className,
}: {
  bot: { id: string; name: string; username: string; hasPhoto: boolean };
  size?: number;
  className?: string;
}) {
  const [failed, setFailed] = React.useState(false);
  const radius = Math.round(size * 0.28);
  const style = { width: size, height: size, borderRadius: radius };

  if (bot.hasPhoto && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- served by our API with the session cookie
      <img
        src={`/api/bots/${bot.id}/photo`}
        alt=""
        width={size}
        height={size}
        style={style}
        onError={() => setFailed(true)}
        className={cn("shrink-0 object-cover ring-1 ring-border", className)}
      />
    );
  }

  return (
    <span
      aria-hidden
      style={{ ...style, fontSize: Math.round(size * 0.36) }}
      className={cn("grid shrink-0 place-items-center font-semibold ring-1 ring-border", tints[tintFor(bot.username)], className)}
    >
      {initials(bot.name)}
    </span>
  );
}
