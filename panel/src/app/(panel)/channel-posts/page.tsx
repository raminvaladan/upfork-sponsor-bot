import type { Metadata } from "next";
import { ChannelPostsView } from "@/components/channel-posts/channel-posts-view";

export const metadata: Metadata = { title: "Channel posts" };

export default function Page() {
  return <ChannelPostsView />;
}
