import type { Metadata } from "next";
import { ContentDetailView } from "@/components/content/content-detail-view";

export const metadata: Metadata = { title: "Content" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ContentDetailView id={id} />;
}
