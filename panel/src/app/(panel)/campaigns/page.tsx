import type { Metadata } from "next";
import { PlannedPage } from "@/components/shell/planned-page";

export const metadata: Metadata = { title: "Campaigns" };

export default function Page() {
  return <PlannedPage />;
}
