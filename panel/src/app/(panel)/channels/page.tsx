import { ChannelsView } from "@/components/channels/channels-view";
import { pageTitle } from "@/lib/i18n-server";

export const generateMetadata = () => pageTitle("Channels", "کانال‌ها");

export default function Page() {
  return <ChannelsView />;
}
