import { TeamView } from "@/components/team/team-view";
import { pageTitle } from "@/lib/i18n-server";

export const generateMetadata = () => pageTitle("Team", "تیم");

export default function Page() {
  return <TeamView />;
}
