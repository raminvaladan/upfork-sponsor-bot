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
      {
        title: "Bots",
        href: "/bots",
        icon: Bot,
        planned: {
          phase: 2,
          summary: "Connect a bot by pasting its token from @BotFather. Every bot you add runs from this one panel.",
          points: [
            "Paste a token and see the bot's name and photo at once",
            "Webhook or long polling, set up for you",
            "Live status, last update and webhook health per bot",
            "Pause, resume or remove a bot in one click",
          ],
        },
      },
      {
        title: "Content",
        href: "/content",
        icon: Clapperboard,
        planned: {
          phase: 3,
          summary: "Send files to your bot from Telegram and get a ready deep link and channel post back.",
          points: [
            "Upload from any Telegram app, any size",
            "Packs: several files behind one link",
            "Protected delivery, with optional timed views up to 48 hours",
            "Search, edit and copy links from the library",
          ],
        },
      },
      {
        title: "Channels",
        href: "/channels",
        icon: RadioTower,
        planned: {
          phase: 4,
          summary: "The channels visitors must join before they get your content: yours and your sponsors'.",
          points: [
            "Add by @username, invite link or a forwarded post",
            "Checks the bot is an admin with the right permissions",
            "How many sponsors show at once and in what order",
            "Every bot message editable, with a live preview",
          ],
        },
      },
    ],
  },
  {
    label: "Revenue",
    items: [
      {
        title: "Campaigns",
        href: "/campaigns",
        icon: Target,
        planned: {
          phase: 5,
          summary: "Sponsor slots you sold: join targets, schedules, prices and proof the joins were real.",
          points: [
            "A named invite link per campaign, so every join is credited",
            "Finishes on its own at the target or the end date",
            "Pauses and alerts you if the bot loses its admin rights",
            "A private report link to send the sponsor",
          ],
        },
      },
      {
        title: "Rate cards",
        href: "/ad-shop/rate-cards",
        icon: Tags,
        planned: {
          phase: 6,
          summary: "What advertisers can buy in your bot's ad shop, at what price, and what they must hand over.",
          points: [
            "Channel posts, gate sponsorships and broadcasts",
            "Prices in USDT, durations, pinning",
            "Required text, photo or video, links and your own questions",
            "How many slots one order may book",
          ],
        },
      },
      {
        title: "Calendar",
        href: "/ad-shop/calendar",
        icon: CalendarDays,
        planned: {
          phase: 6,
          summary: "When ads can run: weekly patterns, one-off slots and blocked days, with every booking on it.",
          points: [
            "Month and week views",
            "Drag to create slots, click to edit",
            "Capacity per slot, blocked days and times",
            "Bookings coloured by state",
          ],
        },
      },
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
