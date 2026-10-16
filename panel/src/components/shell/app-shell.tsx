"use client";

import { RefreshCw, ServerCrash } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import * as React from "react";
import { LogoMark } from "@/components/brand/logo";
import { useLang } from "@/components/i18n/lang-provider";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/data";
import { Sheet } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { errorMessage } from "@/lib/api";
import { BotScopeProvider } from "@/lib/bot-scope";
import { useMe, useSetupStatus } from "@/lib/session";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";

function ShellSkeleton() {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[264px_minmax(0,1fr)]" aria-busy>
      <div className="hidden border-e border-border lg:block">
        <div className="flex h-16 items-center gap-3 border-b border-border px-5">
          <LogoMark size={30} />
          <Skeleton className="h-4 w-28" />
        </div>
        <div className="grid gap-2 p-4">
          {Array.from({ length: 9 }, (_, i) => (
            <Skeleton key={i} className="h-8" />
          ))}
        </div>
      </div>
      <div>
        <div className="h-16 border-b border-border" />
        <div className="grid gap-4 px-6 pt-10 lg:px-10">
          <Skeleton className="h-4 w-48" />
          <Skeleton className="h-12 w-[min(520px,80%)]" />
          <Skeleton className="h-4 w-[min(420px,70%)]" />
        </div>
      </div>
    </div>
  );
}

/** Everything inside the panel: the sidebar, the top bar, and a check that someone is signed in. */
export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const me = useMe();
  const demo = useSetupStatus().data?.demo ?? null;
  const fa = useLang() === "fa";
  const [menuOpen, setMenuOpen] = React.useState(false);

  // Any navigation closes the mobile menu, including links outside the nav (the user menu's Settings).
  const [shownPath, setShownPath] = React.useState(pathname);
  if (shownPath !== pathname) {
    setShownPath(pathname);
    setMenuOpen(false);
  }

  React.useEffect(() => {
    if (me.data === null) router.replace(pathname === "/" ? "/sign-in" : `/sign-in?next=${encodeURIComponent(pathname)}`);
  }, [me.data, pathname, router]);

  if (me.isError) {
    return (
      <div className="grid min-h-dvh place-items-center px-4">
        <EmptyState
          icon={<ServerCrash />}
          title={fa ? "پنل به سرور دسترسی ندارد" : "The panel can't reach the server"}
          description={`${errorMessage(me.error)} ${fa ? "اگر همین الان روشنش کرده‌اید، چند ثانیه صبر کنید." : "If you just started it, give it a few seconds."}`}
          action={
            <Button variant="secondary" onClick={() => me.refetch()} loading={me.isFetching}>
              <RefreshCw /> {fa ? "تلاش دوباره" : "Try again"}
            </Button>
          }
        />
      </div>
    );
  }

  if (!me.data) return <ShellSkeleton />;

  return (
    <BotScopeProvider>
    <div className="min-h-dvh lg:grid lg:grid-cols-[264px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh border-e border-border lg:block">
        <Sidebar />
      </aside>
      <Sheet open={menuOpen} onOpenChange={setMenuOpen} title={fa ? "منو" : "Menu"}>
        <Sidebar onNavigate={() => setMenuOpen(false)} />
      </Sheet>

      <div className="flex min-w-0 flex-col">
        {demo && (
          <p className="border-b border-amber/30 bg-amber-soft px-4 py-2 text-center text-[12.5px] text-amber-text">
            {fa
              ? `دموی زنده: داده‌های ساختگی روی تلگرام شبیه‌سازی‌شده؛ هر ${demo.resetMinutes} دقیقه به حالت اول برمی‌گردد.`
              : `Live demo: made-up data on a simulated Telegram. It goes back to the start every ${demo.resetMinutes} minutes.`}
          </p>
        )}
        <Topbar onOpenMenu={() => setMenuOpen(true)} />
        <main id="main" className="flex-1 overflow-x-clip">
          <div className="mx-auto min-h-full w-full max-w-[1480px] min-[1760px]:border-x min-[1760px]:border-border">
            {children}
          </div>
        </main>
      </div>
    </div>
    </BotScopeProvider>
  );
}
