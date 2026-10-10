import type { Metadata } from "next";
import { OrderView } from "@/components/ad-shop/order-view";

export const metadata: Metadata = { title: "Order" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <OrderView id={id} />;
}
