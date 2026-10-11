import { PaymentsView } from "@/components/ad-shop/payments-view";
import { pageTitle } from "@/lib/i18n-server";

export const generateMetadata = () => pageTitle("Payments", "پرداخت‌ها");

export default function Page() {
  return <PaymentsView />;
}
