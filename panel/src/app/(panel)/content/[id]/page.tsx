import { ContentDetailView } from "@/components/content/content-detail-view";
import { pageTitle } from "@/lib/i18n-server";

export const generateMetadata = () => pageTitle("Content", "محتوا");

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ContentDetailView id={id} />;
}
