import { BroadcastPage } from "@/components/broadcasts/broadcast-page";
import { pageTitle } from "@/lib/i18n-server";

export const generateMetadata = () => pageTitle("New broadcast", "ارسال همگانی جدید");

export default function Page() {
  return <BroadcastPage id={null} />;
}
