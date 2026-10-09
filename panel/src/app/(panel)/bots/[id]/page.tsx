import type { Metadata } from "next";
import { BotDetailView } from "@/components/bots/bot-detail-view";

export const metadata: Metadata = { title: "Bot" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <BotDetailView id={id} />;
}
