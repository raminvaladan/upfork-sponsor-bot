import type { Metadata } from "next";
import { PaymentsView } from "@/components/ad-shop/payments-view";

export const metadata: Metadata = { title: "Payments" };

export default function Page() {
  return <PaymentsView />;
}
