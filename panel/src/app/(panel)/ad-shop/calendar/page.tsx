import type { Metadata } from "next";
import { CalendarView } from "@/components/ad-shop/calendar-view";

export const metadata: Metadata = { title: "Calendar" };

export default function Page() {
  return <CalendarView />;
}
