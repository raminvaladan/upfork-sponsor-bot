import { CalendarView } from "@/components/ad-shop/calendar-view";
import { pageTitle } from "@/lib/i18n-server";

export const generateMetadata = () => pageTitle("Calendar", "تقویم");

export default function Page() {
  return <CalendarView />;
}
