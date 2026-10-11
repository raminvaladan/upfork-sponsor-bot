import { BotsView } from "@/components/bots/bots-view";
import { pageTitle } from "@/lib/i18n-server";

export const generateMetadata = () => pageTitle("Bots", "ربات‌ها");

export default function Page() {
  return <BotsView />;
}
