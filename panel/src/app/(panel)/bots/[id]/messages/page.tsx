import { TextsView } from "@/components/bots/texts-view";
import { pageTitle } from "@/lib/i18n-server";

export const generateMetadata = () => pageTitle("Messages", "پیام‌ها");

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <TextsView id={id} />;
}
