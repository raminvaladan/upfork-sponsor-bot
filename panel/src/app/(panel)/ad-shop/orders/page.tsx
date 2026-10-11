import { OrdersView } from "@/components/ad-shop/orders-view";
import { pageTitle } from "@/lib/i18n-server";

export const generateMetadata = () => pageTitle("Orders", "سفارش‌ها");

export default function Page() {
  return <OrdersView />;
}
