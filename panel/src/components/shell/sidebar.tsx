"use client";

import { ChevronsUpDown, LogOut, Monitor, Moon, Settings2, Sun } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { LogoMark } from "@/components/brand/logo";
import { Avatar } from "@/components/ui/data";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
  MenuTrigger,
} from "@/components/ui/menu";
import { settingsItem, visibleGroups, type NavItem } from "@/content/nav";
import { roleLabels, useCan, useMe, useSignOut } from "@/lib/session";
import { useCampaignAttention } from "@/lib/campaigns";
import { useOrderAttention } from "@/lib/orders";
import { cn } from "@/lib/utils";

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

function NavLink({ item, active, onNavigate, badge }: { item: NavItem; active: boolean; onNavigate?: () => void; badge?: number }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "focus-ring group relative flex h-9 items-center gap-3 rounded-lg px-2.5 text-[13.5px] transition-colors",
        active ? "font-medium text-foreground" : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
      )}
    >
      {active && (
        <motion.span
          layoutId="nav-active"
          className="absolute inset-0 rounded-lg border border-border bg-card shadow-[0_1px_2px_rgb(0_0_0/0.05),0_2px_10px_rgb(0_0_0/0.04)]"
          transition={{ type: "spring", stiffness: 420, damping: 36 }}
        />
      )}
      <Icon className={cn("relative size-[17px] shrink-0", active ? "text-foreground" : "text-subtle group-hover:text-foreground")} />
      <span className="relative truncate">{item.title}</span>
      {item.planned && (
        <span className="relative ml-auto font-mono text-[10px] tracking-wide text-subtle">P{item.planned.phase}</span>
      )}
      {badge ? (
        <span
          aria-label={`${badge} need attention`}
          className="relative ml-auto grid h-[18px] min-w-[18px] place-items-center rounded-full bg-rose px-1 font-mono text-[10.5px] font-medium text-white"
        >
          {badge}
        </span>
      ) : null}
    </Link>
  );
}

function UserMenu() {
  const { data: me } = useMe();
  const signOut = useSignOut();
  const { theme, setTheme } = useTheme();
  if (!me) return <div className="h-14" />;

  return (
    <Menu>
      <MenuTrigger className="focus-ring flex w-full items-center gap-3 rounded-xl p-2 text-left transition-colors hover:bg-muted/70 data-[state=open]:bg-muted/70">
        <Avatar name={me.user.name} size={34} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13.5px] font-medium">{me.user.name}</span>
          <span className="block truncate text-xs text-muted-foreground">{roleLabels[me.user.role]}</span>
        </span>
        <ChevronsUpDown className="size-4 shrink-0 text-subtle" />
      </MenuTrigger>
      <MenuContent side="top" align="start" className="w-[232px]">
        <MenuLabel className="normal-case tracking-normal">
          <span className="block truncate text-[13px] font-medium text-foreground">{me.user.name}</span>
          <span className="block truncate font-normal text-muted-foreground">{me.user.email}</span>
        </MenuLabel>
        <MenuSeparator />
        <MenuItem asChild>
          <Link href="/settings">
            <Settings2 /> Settings
          </Link>
        </MenuItem>
        <MenuSub>
          <MenuSubTrigger>
            <Sun /> Theme
          </MenuSubTrigger>
          <MenuSubContent className="w-[180px]">
            <MenuRadioGroup value={theme} onValueChange={setTheme}>
              <MenuRadioItem value="light">
                <Sun /> Light
              </MenuRadioItem>
              <MenuRadioItem value="dark">
                <Moon /> Dark
              </MenuRadioItem>
              <MenuRadioItem value="system">
                <Monitor /> System
              </MenuRadioItem>
            </MenuRadioGroup>
          </MenuSubContent>
        </MenuSub>
        <MenuSeparator />
        <MenuItem tone="danger" onSelect={() => signOut.mutate()}>
          <LogOut /> Sign out
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const can = useCan();
  const { data: attention } = useCampaignAttention(can.staff);
  const { data: orders } = useOrderAttention(can.staff);
  const pathname = usePathname();
  const { data: me } = useMe();
  const groups = visibleGroups(can);

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 shrink-0 items-center gap-3 border-b border-border px-5">
        <LogoMark size={30} />
        <div className="min-w-0 leading-tight">
          <div className="truncate text-[14.5px] font-semibold tracking-[-0.01em]">{me?.workspace.name ?? "Sponsor Bot"}</div>
          <div className="truncate text-[11.5px] text-muted-foreground">Sponsor Bot</div>
        </div>
      </div>

      <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 py-4">
        {groups.map((group, index) => (
          <div key={group.label ?? index} className={cn(index > 0 && "mt-6")}>
            {group.label && (
              <div className="mb-1.5 px-2.5 text-[11px] font-medium tracking-[0.1em] text-subtle uppercase">{group.label}</div>
            )}
            <ul className="grid gap-0.5">
              {group.items.map((item) => (
                <li key={item.href}>
                  <NavLink
                    item={item}
                    active={isActive(pathname, item.href)}
                    onNavigate={onNavigate}
                    badge={item.href === "/campaigns" ? attention?.count : item.href === "/ad-shop/orders" ? orders?.review : item.href === "/ad-shop/payments" ? orders?.refunds : undefined}
                  />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className="shrink-0 border-t border-border p-3">
        <NavLink item={settingsItem} active={isActive(pathname, settingsItem.href)} onNavigate={onNavigate} />
        <div className="mt-2">
          <UserMenu />
        </div>
      </div>
    </div>
  );
}
