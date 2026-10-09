import {
  BarChart3,
  Bot,
  CalendarDays,
  Clapperboard,
  Inbox,
  LayoutGrid,
  Palette,
  RadioTower,
  Send,
  Settings2,
  Tags,
  Target,
  Users,
  type LucideIcon,
} from "lucide-react";

export interface Planned {
  phase: number;
  summary: string;
  points: string[];
}

export interface NavItem {
  title: string;
  href: string;
  icon: LucideIcon;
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
      { title: "Bots", href: "/bots", icon: Bot },
      { title: "Content", href: "/content", icon: Clapperboard },
      { title: "Channels", href: "/channels", icon: RadioTower },
    ],
  },
  {
    label: "Revenue",
    items: [
      { title: "Campaigns", href: "/campaigns", icon: Target },
      { title: "Rate cards", href: "/ad-shop/rate-cards", icon: Tags },
      { title: "Calendar", href: "/ad-shop/calendar", icon: CalendarDays },
      {
        title: "Orders",
        href: "/ad-shop/orders",
        icon: Inbox,
        planned: {
          phase: 7,
          summary: "Ad orders from your bot, waiting for your review, then for payment, then for their turn to run.",
          points: [
            "See the ad exactly as it will look",
            "Approve, or reject with a reason the bot passes on",
            "USDT payments on TRON, checked with TronGrid",
            "Partial payments, deadlines and refunds tracked",
          ],
        },
      },
    ],
  },
  {
    label: "Audience",
    items: [
      {
        title: "Users",
        href: "/users",
        icon: Users,
        planned: {
          phase: 10,
          summary: "Everyone who started one of your bots: where they came from, what they took, what they joined.",
          points: ["Search and filters", "A profile per user", "Ban and unban"],
        },
      },
      {
        title: "Broadcasts",
        href: "/broadcasts",
        icon: Send,
        planned: {
          phase: 10,
          summary: "Message every user of a bot, or a segment, without slowing the gate down.",
          points: ["Text, media and buttons, with a preview", "Live progress, pause and cancel", "Scheduled sends"],
        },
      },
    ],
  },
  {
    label: "Insights",
    items: [
      {
        title: "Statistics",
        href: "/statistics",
        icon: BarChart3,
        planned: {
          phase: 9,
          summary: "How every bot, sponsor, post and ad performs, over any range of dates.",
          points: [
            "The gate funnel: start → gate → joined → delivered",
            "Sponsor joins, cost per join and retention",
            "Ad shop revenue and occupancy",
            "CSV export from every table",
          ],
        },
      },
    ],
  },
];

export const settingsItem: NavItem = { title: "Settings", href: "/settings", icon: Settings2 };

/** Pages that exist but aren't in the sidebar. The UI kit is linked from Settings → Appearance. */
export const hiddenItems: NavItem[] = [{ title: "UI kit", href: "/ui-kit", icon: Palette }];

export const allNavItems = [...navGroups.flatMap((g) => g.items), settingsItem, ...hiddenItems];

export function findNavItem(pathname: string) {
  return (
    allNavItems.find((item) => item.href === pathname) ??
    allNavItems.filter((item) => item.href !== "/" && pathname.startsWith(item.href)).sort((a, b) => b.href.length - a.href.length)[0]
  );
}
