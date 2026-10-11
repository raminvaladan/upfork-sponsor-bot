import { BotDetailView } from "@/components/bots/bot-detail-view";
import { pageTitle } from "@/lib/i18n-server";

export const generateMetadata = () => pageTitle("Bot", "ربات");

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <BotDetailView id={id} />;
}
