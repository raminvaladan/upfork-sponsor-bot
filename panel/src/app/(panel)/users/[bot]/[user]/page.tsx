import type { Metadata } from "next";
import { UserProfileView } from "@/components/users/user-profile-view";

export const metadata: Metadata = { title: "Person" };

export default async function Page({ params }: { params: Promise<{ bot: string; user: string }> }) {
  const { bot, user } = await params;
  return <UserProfileView key={`${bot}-${user}`} botId={bot} userId={user} />;
}
