"use client";

import { useQuery } from "@tanstack/react-query";
import type { BookingState, Money } from "./ad-shop";
import { api } from "./api";

export interface Overview {
  bots: number;
  activeBots: number;
  botUsers: number;
  newToday: number;
  blocked: number;
  contents: number;
  deliveriesToday: number;
  gateChannels: number;
  joinsToday: number;
  campaignsRunning: number;
  campaignsAttention: number;
  newUsersByDay: { day: string; count: number }[];
  deliveriesByDay: { day: string; count: number }[];
  /** Today's ad slots, for the day track. */
  adToday: { startsAt: string; capacity: number; taken: number; states: BookingState[]; blocked: boolean }[];
  /** Rate cards in the shop. */
  rateCards: number;
  /** Places advertisers can book in the next 30 days. */
  openPlaces: number;
  /** Ad orders waiting for review. */
  ordersInReview: number;
  /** Orders with money owed back to the advertiser. */
  refundsDue: number;
  /** Paid ad times that came and can't run yet. */
  runsWaiting: number;
  /** What the ad shop received in the last 30 days, per coin. */
  revenue30: Money;
}

/** The Overview's numbers, for all bots or the one picked in the top bar. */
export function useOverview(botId: string | null) {
  return useQuery({
    queryKey: ["overview", botId],
    queryFn: ({ signal }) => api<Overview>(botId ? `/overview?bot=${botId}` : "/overview", { signal }),
    refetchInterval: 15_000,
  });
}
