import { RateCardsView } from "@/components/ad-shop/rate-cards-view";
import { pageTitle } from "@/lib/i18n-server";

export const generateMetadata = () => pageTitle("Rate cards", "تعرفه‌ها");

export default function Page() {
  return <RateCardsView />;
}
