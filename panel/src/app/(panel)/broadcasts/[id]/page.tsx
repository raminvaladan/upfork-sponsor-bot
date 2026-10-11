import { BroadcastPage } from "@/components/broadcasts/broadcast-page";
import { pageTitle } from "@/lib/i18n-server";

export const generateMetadata = () => pageTitle("Broadcast", "ارسال همگانی");

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <BroadcastPage key={id} id={id} />;
}
