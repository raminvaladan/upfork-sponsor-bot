import { ContentView } from "@/components/content/content-view";
import { pageTitle } from "@/lib/i18n-server";

export const generateMetadata = () => pageTitle("Content", "محتوا");

export default function Page() {
  return <ContentView />;
}
