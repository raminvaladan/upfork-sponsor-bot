import type { Metadata } from "next";
import { BroadcastPage } from "@/components/broadcasts/broadcast-page";

export const metadata: Metadata = { title: "New broadcast" };

export default function Page() {
  return <BroadcastPage id={null} />;
}
