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

/** A channel's photo (served by the panel), or its initials on a tint. Round, as channels are in Telegram. */
export function ChannelAvatar({
  channel,
  src,
  size = 36,
  className,
}: {
  channel: { id?: string; title: string; hasPhoto?: boolean };
  /** A picture from elsewhere (an order's channel, a bot), tried before the initials. */
  src?: string;
  size?: number;
  className?: string;
}) {
  const [failed, setFailed] = React.useState(false);
  const style = { width: size, height: size };
  const url = src ?? (channel.id && channel.hasPhoto ? `/api/channels/${channel.id}/photo` : null);
  if (url && !failed)
    return (
      // eslint-disable-next-line @next/next/no-img-element -- served by our API with the session cookie
      <img
        src={url}
        alt=""
        width={size}
        height={size}
        style={style}
        onError={() => setFailed(true)}
        className={cn("shrink-0 rounded-full object-cover ring-1 ring-border", className)}
      />
    );
  return (
    <span
      aria-hidden
      style={{ ...style, fontSize: Math.round(size * 0.36) }}
      className={cn("grid shrink-0 place-items-center rounded-full font-semibold ring-1 ring-border", tints[tintFor(channel.title)], className)}
    >
      {initials(channel.title)}
    </span>
  );
}
