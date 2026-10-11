import {
  BarChart3,
  Bot,
  CalendarDays,
  Clapperboard,
  Inbox,
  LayoutGrid,
  Megaphone,
  Palette,
  ScrollText,
  RadioTower,
  Send,
  Settings2,
  Tags,
  Target,
  UserCog,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { Copy } from "@/lib/i18n";

export interface Planned {
  phase: number;
  summary: string;
  points: string[];
}

/** Who sees an item: everyone (unset), operators and up (staff), owners and admins (manage), or those without bot limits (everything). */
export type NavAccess = "staff" | "manage" | "everything";

export interface NavItem {
  /** Its name in each language. */
  title: Copy<string>;
  href: string;
  icon: LucideIcon;
  access?: NavAccess;
  /** Set while the page is still to be built: which phase builds it and what it will do. */
  planned?: Planned;
}

export interface NavGroup {
  label?: Copy<string>;
  items: NavItem[];
}

export const navGroups: NavGroup[] = [
  {
    items: [{ title: { en: "Overview", fa: "نمای کلی" }, href: "/", icon: LayoutGrid }],
  },
  {
    label: { en: "Bots", fa: "ربات‌ها" },
    items: [
      { title: { en: "Bots", fa: "ربات‌ها" }, href: "/bots", icon: Bot, access: "staff" },
      { title: { en: "Content", fa: "محتوا" }, href: "/content", icon: Clapperboard, access: "staff" },
      { title: { en: "Channels", fa: "کانال‌ها" }, href: "/channels", icon: RadioTower, access: "staff" },
    ],
  },
  {
    label: { en: "Revenue", fa: "درآمد" },
    items: [
      { title: { en: "Campaigns", fa: "کمپین‌ها" }, href: "/campaigns", icon: Target, access: "staff" },
      { title: { en: "Rate cards", fa: "تعرفه‌ها" }, href: "/ad-shop/rate-cards", icon: Tags, access: "staff" },
      { title: { en: "Calendar", fa: "تقویم" }, href: "/ad-shop/calendar", icon: CalendarDays, access: "staff" },
      { title: { en: "Orders", fa: "سفارش‌ها" }, href: "/ad-shop/orders", icon: Inbox, access: "staff" },
      { title: { en: "Payments", fa: "پرداخت‌ها" }, href: "/ad-shop/payments", icon: Wallet, access: "staff" },
    ],
  },
  {
    label: { en: "Audience", fa: "مخاطبان" },
    items: [
      { title: { en: "Users", fa: "کاربران" }, href: "/users", icon: Users, access: "manage" },
      { title: { en: "Broadcasts", fa: "ارسال همگانی" }, href: "/broadcasts", icon: Send, access: "manage" },
      { title: { en: "Channel posts", fa: "پست‌های کانال" }, href: "/channel-posts", icon: Megaphone, access: "staff" },
    ],
  },
  {
    label: { en: "Insights", fa: "تحلیل" },
    items: [
      { title: { en: "Statistics", fa: "آمار" }, href: "/statistics", icon: BarChart3 },
    ],
  },
  {
    label: { en: "Workspace", fa: "فضای کاری" },
    items: [
      { title: { en: "Team", fa: "تیم" }, href: "/team", icon: UserCog, access: "everything" },
      { title: { en: "Audit log", fa: "گزارش رویدادها" }, href: "/audit", icon: ScrollText, access: "everything" },
    ],
  },
];

/** The groups and items these permissions open, without the groups left empty. */
export function visibleGroups(can: { staff: boolean; manage: boolean; everything: boolean }) {
  return navGroups
    .map((group) => ({ ...group, items: group.items.filter((item) => !item.access || can[item.access]) }))
    .filter((group) => group.items.length > 0);
}

export const settingsItem: NavItem = { title: { en: "Settings", fa: "تنظیمات" }, href: "/settings", icon: Settings2 };

/** Pages that exist but aren't in the sidebar. The UI kit (development only) is linked from Settings → Appearance. */
export const hiddenItems: NavItem[] = [{ title: { en: "UI kit", fa: "کیت رابط کاربری" }, href: "/ui-kit", icon: Palette }];

export const allNavItems = [...navGroups.flatMap((g) => g.items), settingsItem, ...hiddenItems];

export function findNavItem(pathname: string) {
  return (
    allNavItems.find((item) => item.href === pathname) ??
    allNavItems.filter((item) => item.href !== "/" && pathname.startsWith(item.href)).sort((a, b) => b.href.length - a.href.length)[0]
  );
}
