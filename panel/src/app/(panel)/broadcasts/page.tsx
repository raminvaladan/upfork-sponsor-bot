import { BroadcastsView } from "@/components/broadcasts/broadcasts-view";
import { pageTitle } from "@/lib/i18n-server";

export const generateMetadata = () => pageTitle("Broadcasts", "ارسال همگانی");

export default function Page() {
  return <BroadcastsView />;
}
