import { OrderView } from "@/components/ad-shop/order-view";
import { pageTitle } from "@/lib/i18n-server";

export const generateMetadata = () => pageTitle("Order", "سفارش");

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <OrderView id={id} />;
}
