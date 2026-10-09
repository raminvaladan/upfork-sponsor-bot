import * as React from "react";
import { Wordmark } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { Corners, HatchDivider } from "@/components/ui/marks";
import { GatePreview } from "./gate-preview";

/** Setup and sign-in: the form on the left, the product at work on the right, all inside hairline rules. */
export function AuthFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip">
      <header className="flex h-16 shrink-0 items-center justify-between border-b border-border px-5 sm:px-8">
        <Wordmark />
        <ThemeToggle />
      </header>

      <div className="mx-auto grid w-full max-w-[1320px] flex-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] min-[1360px]:border-x min-[1360px]:border-border">
        <main className="flex flex-col justify-center px-5 py-12 sm:px-12 lg:px-16 xl:px-20">{children}</main>

        <aside className="relative hidden flex-col border-l border-border lg:flex" aria-hidden>
          <HatchDivider size="sm" className="border-t-0" />
          <div className="flex flex-1 p-8">
            <div className="relative flex w-full flex-col items-center justify-center gap-10 border border-dashed border-border px-8 py-12">
              <Corners />
              <GatePreview />
              <div className="max-w-[400px] text-center">
                <p className="font-display text-[30px] leading-[1.05] font-medium text-balance">
                  Every post brings members, every member brings revenue.
                </p>
                <p className="mt-3 text-[14px] leading-relaxed text-muted-foreground">
                  Gate your content behind sponsor channels, sell the slots yourself, and take payment in USDT.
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
