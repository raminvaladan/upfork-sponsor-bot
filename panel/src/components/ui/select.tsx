"use client";

import { Command } from "cmdk";
import { Check, ChevronsUpDown, Plus, Search } from "lucide-react";
import { Popover, Select as S } from "radix-ui";
import * as React from "react";
import { useLang } from "@/components/i18n/lang-provider";
import type { Copy } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { useField } from "./field";
import { fieldControl } from "./input";

const COPY: Copy<{ choose: string; search: string; nothing: string; create: string }> = {
  en: { choose: "Choose…", search: "Search…", nothing: "Nothing matches.", create: "Create" },
  fa: { choose: "انتخاب کنید…", search: "جست‌وجو…", nothing: "چیزی پیدا نشد.", create: "ساختن" },
};

export interface Option {
  value: string;
  label: string;
  /** Secondary text on the right, e.g. a UTC offset. */
  hint?: string;
  icon?: React.ReactNode;
}

const surface =
  "z-50 overflow-hidden rounded-xl border border-border bg-card shadow-lift data-[state=open]:animate-[menu-in_140ms_cubic-bezier(0.16,1,0.3,1)]";

const optionRow =
  "relative flex h-9 cursor-default items-center gap-2.5 rounded-lg pe-8 ps-2.5 text-[13.5px] outline-none select-none data-[disabled=true]:opacity-50 data-[highlighted]:bg-muted data-[selected=true]:bg-muted [&_svg]:size-4";

/** A short list of choices in a themed dropdown (never the browser's native select). */
export function Select({
  value,
  onValueChange,
  options,
  placeholder,
  className,
  disabled,
}: {
  value: string | undefined;
  onValueChange: (value: string) => void;
  options: Option[];
  placeholder?: string;
  className?: string;
  disabled?: boolean;
}) {
  const field = useField();
  const t = COPY[useLang()];
  return (
    <S.Root value={value} onValueChange={onValueChange} disabled={disabled}>
      <S.Trigger
        {...field}
        className={cn(fieldControl, "flex h-10 items-center justify-between gap-2 px-3 text-start data-[placeholder]:text-subtle", className)}
      >
        <S.Value placeholder={placeholder ?? t.choose} />
        <S.Icon>
          <ChevronsUpDown className="size-4 text-muted-foreground" />
        </S.Icon>
      </S.Trigger>
      <S.Portal>
        <S.Content
          position="popper"
          sideOffset={6}
          collisionPadding={12}
          className={cn(surface, "max-h-(--radix-select-content-available-height) min-w-(--radix-select-trigger-width)")}
        >
          <S.Viewport className="p-1">
            {options.map((option) => (
              <S.Item key={option.value} value={option.value} className={optionRow}>
                {option.icon}
                <S.ItemText>{option.label}</S.ItemText>
                {option.hint && <span className="ms-auto text-xs text-muted-foreground">{option.hint}</span>}
                <S.ItemIndicator className="absolute inset-e-2.5">
                  <Check className="size-4" />
                </S.ItemIndicator>
              </S.Item>
            ))}
          </S.Viewport>
        </S.Content>
      </S.Portal>
    </S.Root>
  );
}

/** A long list with a search box on top: time zones, channels, users. */
export function Combobox({
  value,
  onValueChange,
  options,
  placeholder,
  searchPlaceholder,
  emptyText,
  className,
  disabled,
  onCreate,
}: {
  value: string | undefined;
  onValueChange: (value: string) => void;
  options: Option[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  className?: string;
  disabled?: boolean;
  /** Offers to create what was typed when nothing matches it exactly (new categories, tags). */
  onCreate?: (value: string) => void;
}) {
  const field = useField();
  const t = COPY[useLang()];
  const listId = React.useId();
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const selected = options.find((o) => o.value === value) ?? (value ? { value, label: value } : undefined);
  const typed = search.trim();
  const canCreate = !!onCreate && typed.length > 0 && !options.some((o) => o.label.toLowerCase() === typed.toLowerCase());

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setSearch("");
      }}
    >
      <Popover.Trigger asChild disabled={disabled}>
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          {...field}
          className={cn(fieldControl, "flex h-10 items-center justify-between gap-2 px-3 text-start", className)}
        >
          <span className={cn("flex min-w-0 items-center gap-2", !selected && "text-subtle")}>
            {selected?.icon}
            <span className="truncate">{selected?.label ?? placeholder ?? t.choose}</span>
          </span>
          <span className="flex shrink-0 items-center gap-2">
            {selected?.hint && <span className="font-mono text-xs text-muted-foreground">{selected.hint}</span>}
            <ChevronsUpDown className="size-4 text-muted-foreground" />
          </span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          collisionPadding={12}
          className={cn(surface, "w-(--radix-popover-trigger-width) min-w-[280px]")}
        >
          <Command
            loop
            filter={(itemValue, search) => {
              if (itemValue.startsWith("__create__")) return 1;
              const option = options.find((o) => o.value === itemValue);
              const haystack = `${option?.label ?? itemValue} ${option?.hint ?? ""} ${itemValue}`.toLowerCase();
              return search
                .toLowerCase()
                .split(/\s+/)
                .every((term) => haystack.includes(term))
                ? 1
                : 0;
            }}
          >
            <div className="flex items-center gap-2 border-b border-border px-3">
              <Search className="size-4 shrink-0 text-muted-foreground" />
              <Command.Input
                autoFocus
                value={search}
                onValueChange={setSearch}
                placeholder={searchPlaceholder ?? t.search}
                className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-subtle"
              />
            </div>
            <Command.List id={listId} className="max-h-[300px] overflow-y-auto overscroll-contain p-1">
              {!canCreate && (
                <Command.Empty className="px-3 py-6 text-center text-sm text-muted-foreground">{emptyText ?? t.nothing}</Command.Empty>
              )}
              {canCreate && (
                <Command.Item
                  value={`__create__${typed}`}
                  onSelect={() => {
                    onCreate!(typed);
                    setOpen(false);
                    setSearch("");
                  }}
                  className={optionRow}
                >
                  <Plus className="text-muted-foreground" />
                  <span className="truncate">
                    {t.create} <span className="font-medium">“{typed}”</span>
                  </span>
                </Command.Item>
              )}
              {options.map((option) => (
                <Command.Item
                  key={option.value}
                  value={option.value}
                  onSelect={() => {
                    onValueChange(option.value);
                    setOpen(false);
                  }}
                  className={optionRow}
                >
                  {option.icon}
                  <span className="truncate">{option.label}</span>
                  {option.hint && (
                    <span className="ms-auto shrink-0 font-mono text-[11.5px] text-muted-foreground">{option.hint}</span>
                  )}
                  {option.value === value && <Check className="absolute inset-e-2.5 size-4" />}
                </Command.Item>
              ))}
            </Command.List>
          </Command>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
