import type { Metadata } from "next";
import { PlannedPage } from "@/components/shell/planned-page";

export const metadata: Metadata = { title: "Broadcasts" };

export default function Page() {
  return <PlannedPage />;
}
