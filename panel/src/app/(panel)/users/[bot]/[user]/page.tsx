import { UserProfileView } from "@/components/users/user-profile-view";
import { pageTitle } from "@/lib/i18n-server";

export const generateMetadata = () => pageTitle("Person", "کاربر");

export default async function Page({ params }: { params: Promise<{ bot: string; user: string }> }) {
  const { bot, user } = await params;
  return <UserProfileView key={`${bot}-${user}`} botId={bot} userId={user} />;
}
