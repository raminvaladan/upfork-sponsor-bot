import type { Metadata } from "next";
import { PlannedPage } from "@/components/shell/planned-page";

export const metadata: Metadata = { title: "Rate cards" };

export default function Page() {
  return <PlannedPage />;
}
