import type { Metadata } from "next";
import { PlannedPage } from "@/components/shell/planned-page";

export const metadata: Metadata = { title: "Statistics" };

export default function Page() {
  return <PlannedPage />;
}
