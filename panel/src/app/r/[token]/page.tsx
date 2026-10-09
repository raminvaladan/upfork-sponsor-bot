import type { Metadata } from "next";
import { SponsorReportView } from "@/components/report/sponsor-report";

export const metadata: Metadata = { title: "Sponsor report", robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <SponsorReportView token={token} />;
}
