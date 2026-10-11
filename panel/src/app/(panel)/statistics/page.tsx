import { StatisticsView } from "@/components/statistics/statistics-view";
import { pageTitle } from "@/lib/i18n-server";

export const generateMetadata = () => pageTitle("Statistics", "آمار");

export default function Page() {
  return <StatisticsView />;
}
