import type { Metadata } from "next";
import { TextsView } from "@/components/bots/texts-view";

export const metadata: Metadata = { title: "Messages" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <TextsView id={id} />;
}
