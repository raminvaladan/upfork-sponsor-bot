"use client";

import { ArrowUpRight, Check, CheckCheck } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import * as React from "react";
import { useLang } from "@/components/i18n/lang-provider";
import type { Lang } from "@/lib/i18n";
import { TelegramText } from "@/lib/telegram-html";
import { cn } from "@/lib/utils";
import { BotAvatar } from "./bot-avatar";

export interface PreviewButton {
  key: string;
  text: string;
  /** A link button (Join); without it the button answers in the chat (I've joined). */
  url?: boolean;
}

export interface PreviewMessage {
  key: string;
  from: "user" | "bot";
  /** Telegram HTML with {variables}, filled with these values (sample ones by default). */
  html?: string;
  values?: Record<string, string>;
  /** Plain text, shown as it is. */
  text?: string;
  /** A picture above the text, which is then its caption (the payment details' QR code). */
  image?: React.ReactNode;
  /** A photo or video filling the bubble's width above the caption (a broadcast's, a channel post's cover). */
  media?: React.ReactNode;
  buttons?: PreviewButton[];
}

const tgVars = {
  "--tg-link": "var(--blue)",
  "--tg-accent": "var(--blue)",
  "--tg-accent-soft": "var(--blue-soft)",
} as React.CSSProperties;

/**
 * A bot conversation as a visitor sees it: the bot's bubbles with their buttons underneath, and the visitor's own
 * messages on the right. Drawn as a generic chat in the panel's style, not a copy of any app's screen.
 */
export function ChatPreview({
  bot,
  messages,
  popup,
  className,
  footer,
  subtitle,
  botLang = "en",
}: {
  bot: { id: string; name: string; username: string; hasPhoto: boolean };
  /** The language of the bot's own texts: a Persian bot's get the server's direction marks. */
  botLang?: Lang;
  /** Under the name: "bot", or a channel's members. */
  subtitle?: string;
  messages: PreviewMessage[];
  /** A pop-up over the chat, like the one "I've joined" shows when channels are still missing. */
  popup?: string | null;
  className?: string;
  footer?: React.ReactNode;
}) {
  const fa = useLang() === "fa";
  return (
    <div style={tgVars} className={cn("overflow-hidden rounded-2xl border border-border bg-card shadow-lift", className)}>
      <div className="flex items-center gap-3 border-b border-border px-4 py-3">
        <BotAvatar bot={bot} size={34} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-semibold">{bot.name}</div>
          <div className="text-[12px] text-muted-foreground">{subtitle ?? (fa ? "ربات" : "bot")}</div>
        </div>
        <span dir="ltr" className="font-mono text-[11px] text-subtle">
          @{bot.username}
        </span>
      </div>

      {/* Like Telegram in any language: the visitor's messages on the right, the bot's on the left; each bubble's text
          runs in its own direction. */}
      <div dir="ltr" className="relative min-h-[260px] bg-[radial-gradient(var(--border)_1px,transparent_1px)] [background-size:14px_14px] px-3.5 py-4">
        <div className="grid gap-2.5">
          <AnimatePresence initial={false}>
            {messages.map((message) =>
              message.from === "user" ? (
                <motion.div
                  key={message.key}
                  layout
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="ms-auto flex max-w-[80%] items-end gap-1.5 rounded-2xl rounded-ee-md bg-blue px-3 py-1.5 text-[13.5px] text-white shadow-soft"
                >
                  <span dir="auto" className="min-w-0 break-words">{message.text}</span>
                  <CheckCheck className="mb-0.5 size-3.5 shrink-0 opacity-80" />
                </motion.div>
              ) : (
                <motion.div key={message.key} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="grid max-w-[88%] gap-1">
                  <div dir="auto" className="overflow-hidden rounded-2xl rounded-es-md border border-border bg-card text-[13.5px] leading-relaxed whitespace-pre-wrap shadow-soft [overflow-wrap:anywhere]">
                    {message.image && <div className="grid place-items-center border-b border-border bg-white py-3">{message.image}</div>}
                    {message.media && <div className="overflow-hidden [&>*]:block [&>*]:max-h-[300px] [&>*]:w-full [&>*]:object-cover">{message.media}</div>}
                    {/* Each paragraph takes the direction of its first letter, as in Telegram. */}
                    <div className={cn("px-3.5 py-2.5 [unicode-bidi:plaintext]", message.media && !message.html && !message.text && "py-1")}>
                      {message.html !== undefined ? <TelegramText template={message.html} values={message.values} botLang={botLang} /> : message.text}
                      <span className="float-end mt-1.5 ms-3 font-mono text-[10px] text-subtle">12:04</span>
                    </div>
                  </div>
                  {message.buttons && message.buttons.length > 0 && (
                    <div className="grid gap-1">
                      <AnimatePresence initial={false}>
                        {message.buttons.map((button) => (
                          <motion.div
                            key={button.key}
                            layout
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: "auto" }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={{ type: "spring", stiffness: 420, damping: 36 }}
                          >
                            <div className="relative flex h-9 items-center justify-center rounded-lg bg-foreground/[0.07] px-7 text-[13px] font-medium backdrop-blur-sm dark:bg-white/[0.09]">
                              <span dir="auto" className="truncate">{button.text || " "}</span>
                              {button.url && <ArrowUpRight className="absolute top-1 inset-e-1 size-3 opacity-60" />}
                            </div>
                          </motion.div>
                        ))}
                      </AnimatePresence>
                    </div>
                  )}
                </motion.div>
              ),
            )}
          </AnimatePresence>
        </div>

        <AnimatePresence>
          {popup && (
            <motion.div
              key="popup"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 grid place-items-center bg-(--overlay) p-6"
            >
              <motion.div
                initial={{ scale: 0.96, y: 6 }}
                animate={{ scale: 1, y: 0 }}
                className="w-full max-w-[260px] overflow-hidden rounded-xl border border-border bg-card shadow-lift"
              >
                <p dir="auto" className="px-4 py-3.5 text-[13.5px] leading-relaxed [overflow-wrap:anywhere] [unicode-bidi:plaintext]">{popup}</p>
                <div className="flex justify-end border-t border-border px-3 py-2 text-[13px] font-medium text-blue-text">
                  <span className="inline-flex items-center gap-1">
                    <Check className="size-3.5" /> {fa ? "باشه" : "OK"}
                  </span>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      {footer}
    </div>
  );
}
