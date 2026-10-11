import { ChannelPostsView } from "@/components/channel-posts/channel-posts-view";
import { pageTitle } from "@/lib/i18n-server";

export const generateMetadata = () => pageTitle("Channel posts", "پست‌های کانال");

export default function Page() {
  return <ChannelPostsView />;
}
