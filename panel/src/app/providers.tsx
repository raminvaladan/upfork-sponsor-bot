"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import { ThemeProvider, useTheme } from "next-themes";
import * as React from "react";
import { Toaster } from "sonner";
import { LangProvider } from "@/components/i18n/lang-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ApiError } from "@/lib/api";
import { DIR, type Lang } from "@/lib/i18n";

function ThemedToaster({ lang }: { lang: Lang }) {
  const { resolvedTheme } = useTheme();
  return (
    <Toaster
      theme={resolvedTheme === "dark" ? "dark" : "light"}
      dir={DIR[lang]}
      position={lang === "fa" ? "bottom-left" : "bottom-right"}
      gap={10}
      toastOptions={{
        classNames: {
          toast:
            "!rounded-xl !border !border-border !bg-card !text-foreground !shadow-lift !font-sans !text-[13.5px] !gap-2.5",
          description: "!text-muted-foreground !text-[12.5px]",
          success: "[&_[data-icon]]:!text-green",
          error: "[&_[data-icon]]:!text-rose",
        },
      }}
    />
  );
}

export function Providers({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  const [client] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            refetchOnWindowFocus: true,
            retry: (count, error) => !(error instanceof ApiError && error.status > 0 && error.status < 500) && count < 2,
          },
        },
      }),
  );

  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <LangProvider lang={lang}>
        <QueryClientProvider client={client}>
          <MotionConfig reducedMotion="user">
            <TooltipProvider delayDuration={250}>
              {children}
              <ThemedToaster lang={lang} />
            </TooltipProvider>
          </MotionConfig>
        </QueryClientProvider>
      </LangProvider>
    </ThemeProvider>
  );
}
