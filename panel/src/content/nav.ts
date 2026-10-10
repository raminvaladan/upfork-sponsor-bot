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

export interface Planned {
  phase: number;
  summary: string;
  points: string[];
}

/** Who sees an item: everyone (unset), operators and up (staff), owners and admins (manage), or those without bot limits (everything). */
export type NavAccess = "staff" | "manage" | "everything";

export interface NavItem {
  title: string;
  href: string;
  icon: LucideIcon;
  access?: NavAccess;
  /** Set while the page is still to be built: which phase builds it and what it will do. */
  planned?: Planned;
}

export interface NavGroup {
  label?: string;
  items: NavItem[];
}

export const navGroups: NavGroup[] = [
  {
    items: [{ title: "Overview", href: "/", icon: LayoutGrid }],
  },
  {
    label: "Bots",
    items: [
      { title: "Bots", href: "/bots", icon: Bot, access: "staff" },
      { title: "Content", href: "/content", icon: Clapperboard, access: "staff" },
      { title: "Channels", href: "/channels", icon: RadioTower, access: "staff" },
    ],
  },
  {
    label: "Revenue",
    items: [
      { title: "Campaigns", href: "/campaigns", icon: Target, access: "staff" },
      { title: "Rate cards", href: "/ad-shop/rate-cards", icon: Tags, access: "staff" },
      { title: "Calendar", href: "/ad-shop/calendar", icon: CalendarDays, access: "staff" },
      { title: "Orders", href: "/ad-shop/orders", icon: Inbox, access: "staff" },
      { title: "Payments", href: "/ad-shop/payments", icon: Wallet, access: "staff" },
    ],
  },
  {
    label: "Audience",
    items: [
      { title: "Users", href: "/users", icon: Users, access: "manage" },
      { title: "Broadcasts", href: "/broadcasts", icon: Send, access: "manage" },
      { title: "Channel posts", href: "/channel-posts", icon: Megaphone, access: "staff" },
    ],
  },
  {
    label: "Insights",
    items: [
      { title: "Statistics", href: "/statistics", icon: BarChart3 },
    ],
  },
  {
    label: "Workspace",
    items: [
      { title: "Team", href: "/team", icon: UserCog, access: "everything" },
      { title: "Audit log", href: "/audit", icon: ScrollText, access: "everything" },
    ],
  },
];

/** The groups and items these permissions open, without the groups left empty. */
export function visibleGroups(can: { staff: boolean; manage: boolean; everything: boolean }) {
  return navGroups
    .map((group) => ({ ...group, items: group.items.filter((item) => !item.access || can[item.access]) }))
    .filter((group) => group.items.length > 0);
}

export const settingsItem: NavItem = { title: "Settings", href: "/settings", icon: Settings2 };

/** Pages that exist but aren't in the sidebar. The UI kit (development only) is linked from Settings → Appearance. */
export const hiddenItems: NavItem[] = [{ title: "UI kit", href: "/ui-kit", icon: Palette }];

export const allNavItems = [...navGroups.flatMap((g) => g.items), settingsItem, ...hiddenItems];

export function findNavItem(pathname: string) {
  return (
    allNavItems.find((item) => item.href === pathname) ??
    allNavItems.filter((item) => item.href !== "/" && pathname.startsWith(item.href)).sort((a, b) => b.href.length - a.href.length)[0]
  );
}
