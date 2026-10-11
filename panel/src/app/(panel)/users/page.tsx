import { UsersView } from "@/components/users/users-view";
import { pageTitle } from "@/lib/i18n-server";

export const generateMetadata = () => pageTitle("Users", "کاربران");

export default function Page() {
  return <UsersView />;
}
