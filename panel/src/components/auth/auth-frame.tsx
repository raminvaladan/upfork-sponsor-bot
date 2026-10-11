import * as React from "react";
import { Wordmark } from "@/components/brand/logo";
import { LangSwitch } from "@/components/i18n/lang-switch";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { Corners, HatchDivider } from "@/components/ui/marks";
import { inLang } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { GatePreview } from "./gate-preview";

/** Setup and sign-in: the form on the start side, the product at work on the other, all inside hairline rules. */
export async function AuthFrame({ children }: { children: React.ReactNode }) {
  const t = inLang(await getLang());
  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip">
      <header className="flex h-16 shrink-0 items-center justify-between border-b border-border px-5 sm:px-8">
        <Wordmark />
        <div className="flex items-center gap-1">
          <LangSwitch />
          <ThemeToggle />
        </div>
      </header>

      <div className="mx-auto grid w-full max-w-[1320px] flex-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] min-[1360px]:border-x min-[1360px]:border-border">
        <main className="flex flex-col justify-center px-5 py-12 sm:px-12 lg:px-16 xl:px-20">{children}</main>

        <aside className="relative hidden flex-col border-s border-border lg:flex" aria-hidden>
          <HatchDivider size="sm" className="border-t-0" />
          <div className="flex flex-1 p-8">
            <div className="relative flex w-full flex-col items-center justify-center gap-10 border border-dashed border-border px-8 py-12">
              <Corners />
              <GatePreview />
              <div className="max-w-[400px] text-center">
                <p className="font-display text-[30px] leading-[1.05] font-medium text-balance">
                  {t("Every post brings members, every member brings revenue.", "هر پست عضو می‌آورد و هر عضو درآمد.")}
                </p>
                <p className="mt-3 text-[14px] leading-relaxed text-muted-foreground">
                  {t(
                    "Gate your content behind sponsor channels, sell the slots yourself, and take payment in USDT or TRX.",
                    "محتوایتان را پشت کانال‌های اسپانسر بگذارید، جایگاه‌های تبلیغ را خودتان بفروشید و پولش را با USDT یا TRX بگیرید.",
                  )}
                </p>
              </div>
            </div>
          </div>
          <HatchDivider size="sm" className="border-b-0" />
        </aside>
      </div>
    </div>
  );
}
