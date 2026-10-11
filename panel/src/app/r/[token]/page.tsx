import type { Metadata } from "next";
import { SponsorReportView } from "@/components/report/sponsor-report";
import { pageTitle } from "@/lib/i18n-server";

export async function generateMetadata(): Promise<Metadata> {
  return { ...(await pageTitle("Sponsor report", "گزارش اسپانسر")), robots: { index: false, follow: false } };
}

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <SponsorReportView token={token} />;
}
