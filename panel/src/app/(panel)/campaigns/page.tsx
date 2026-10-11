import { CampaignsView } from "@/components/campaigns/campaigns-view";
import { pageTitle } from "@/lib/i18n-server";

export const generateMetadata = () => pageTitle("Campaigns", "کمپین‌ها");

export default function Page() {
  return <CampaignsView />;
}
