import type { Metadata } from "next";
import { RateCardsView } from "@/components/ad-shop/rate-cards-view";

export const metadata: Metadata = { title: "Rate cards" };

export default function Page() {
  return <RateCardsView />;
}
