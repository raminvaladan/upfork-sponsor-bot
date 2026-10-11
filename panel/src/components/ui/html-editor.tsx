"use client";

import { Bold, Code, EyeOff, Italic, Link2, Quote, Strikethrough, Underline } from "lucide-react";
import * as React from "react";
import { useLang } from "@/components/i18n/lang-provider";
import { count } from "@/lib/format";
import { inLang, type Lang } from "@/lib/i18n";
import { checkTemplate, visibleLength } from "@/lib/telegram-html";
import { cn } from "@/lib/utils";
import { Textarea } from "./input";
import { Tooltip } from "./tooltip";

function toolsIn(lang: Lang): { label: string; icon: React.ReactNode; open: string; close: string }[] {
  const t = inLang(lang);
  return [
    { label: t("Bold", "پررنگ"), icon: <Bold />, open: "<b>", close: "</b>" },
    { label: t("Italic", "ایتالیک"), icon: <Italic />, open: "<i>", close: "</i>" },
    { label: t("Underline", "زیرخط"), icon: <Underline />, open: "<u>", close: "</u>" },
    { label: t("Strikethrough", "خط‌خورده"), icon: <Strikethrough />, open: "<s>", close: "</s>" },
    { label: t("Monospace", "تک‌فاصله"), icon: <Code />, open: "<code>", close: "</code>" },
    { label: t("Spoiler", "اسپویلر"), icon: <EyeOff />, open: "<tg-spoiler>", close: "</tg-spoiler>" },
    { label: t("Quote", "نقل‌قول"), icon: <Quote />, open: "<blockquote>", close: "</blockquote>" },
    { label: t("Link", "لینک"), icon: <Link2 />, open: '<a href="https://">', close: "</a>" },
  ];
}

/** What's wrong with a message in Telegram's HTML, the same way the server sees it; null when empty and that's allowed. */
export function htmlProblem(value: string, limit: number, variables: string[], optional = false) {
  if (optional && !value.trim()) return null;
  return checkTemplate({ format: "html", limit, variables: variables.map((name) => ({ name })) }, value);
}

/**
 * A message in Telegram's HTML: a row of formatting buttons over the text, the problem (or a hint) and the count
 * underneath. Variables ({first_name}) can be dropped in from chips.
 */
export function HtmlEditor({
  value,
  onChange,
  limit,
  variables = [],
  optional,
  placeholder,
  rows = 6,
  error,
  hint,
  disabled,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  limit: number;
  variables?: string[];
  /** Empty is fine (a picture can go without words). */
  optional?: boolean;
  placeholder?: string;
  rows?: number;
  /** The server's word on it, shown over the local check. */
  error?: string;
  hint?: React.ReactNode;
  disabled?: boolean;
  label: string;
}) {
  const lang = useLang();
  const tools = toolsIn(lang);
  const area = React.useRef<HTMLTextAreaElement>(null);
  const problem = error ?? (value ? htmlProblem(value, limit, variables, optional) : null);
  const length = visibleLength("html", value);

  const edit = (next: string, from: number, to: number) => {
    onChange(next);
    requestAnimationFrame(() => {
      area.current?.focus();
      area.current?.setSelectionRange(from, to);
    });
  };
  const wrap = (open: string, close: string) => {
    const el = area.current;
    if (!el) return;
    const [start, end] = [el.selectionStart, el.selectionEnd];
    edit(value.slice(0, start) + open + value.slice(start, end) + close + value.slice(end), start + open.length, end + open.length);
  };
  const insert = (token: string) => {
    const at = area.current?.selectionEnd ?? value.length;
    edit(value.slice(0, at) + token + value.slice(at), at + token.length, at + token.length);
  };

  return (
    <div className={cn("overflow-hidden rounded-xl border border-border-strong bg-card focus-within:border-blue focus-within:ring-4 focus-within:ring-(--ring)", problem && "border-rose")}>
      <div className="flex flex-wrap items-center gap-0.5 border-b border-border bg-muted px-1.5 py-1">
        {tools.map((tool) => (
          <Tooltip key={tool.label} content={tool.label}>
            <button
              type="button"
              aria-label={tool.label}
              disabled={disabled}
              onClick={() => wrap(tool.open, tool.close)}
              className="focus-ring grid size-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-card hover:text-foreground disabled:opacity-50 [&_svg]:size-[15px]"
            >
              {tool.icon}
            </button>
          </Tooltip>
        ))}
        {variables.length > 0 && <span className="mx-1 h-5 w-px bg-border-strong" />}
        {variables.map((name) => (
          <button
            key={name}
            type="button"
            disabled={disabled}
            onClick={() => insert(`{${name}}`)}
            className="focus-ring h-7 rounded-md border border-border bg-card px-2 font-mono text-[11.5px] text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
          >
            {`{${name}}`}
          </button>
        ))}
      </div>
      <Textarea
        ref={area}
        dir="auto"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        placeholder={placeholder}
        aria-invalid={!!problem || undefined}
        aria-label={label}
        rows={rows}
        className="rounded-none border-0 shadow-none focus-visible:ring-0"
      />
      <div className="flex items-center justify-between gap-3 border-t border-border px-3 py-2 text-[12px]">
        <span className={cn("min-w-0", problem ? "text-rose-text" : "text-muted-foreground")}>
          {problem ??
            hint ??
            (lang === "fa"
              ? "قالب‌بندی تلگرام اینجا کار می‌کند؛ دکمه‌های بالا آن را اضافه می‌کنند."
              : "Telegram’s formatting works here; the buttons above add it.")}
        </span>
        <span className={cn("shrink-0 font-mono tabular", length > limit ? "text-rose-text" : "text-subtle")}>
          {count(length, lang)} / {count(limit, lang)}
        </span>
      </div>
    </div>
  );
}
