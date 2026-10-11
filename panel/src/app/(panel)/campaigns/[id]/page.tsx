import { CampaignDetailView } from "@/components/campaigns/campaign-detail-view";
import { pageTitle } from "@/lib/i18n-server";

export const generateMetadata = () => pageTitle("Campaign", "کمپین");

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CampaignDetailView id={id} />;
}
