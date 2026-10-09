import type { Metadata } from "next";
import { PlannedPage } from "@/components/shell/planned-page";

export const metadata: Metadata = { title: "Orders" };

export default function Page() {
  return <PlannedPage />;
}
