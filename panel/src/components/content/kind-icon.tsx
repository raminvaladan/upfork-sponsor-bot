import { AlignLeft, CircleUserRound, FileText, Film, Image as ImageIcon, Layers, Mic, Music, Sparkles, Sticker } from "lucide-react";

const icons = {
  video: Film,
  photo: ImageIcon,
  document: FileText,
  audio: Music,
  voice: Mic,
  animation: Sparkles,
  video_note: CircleUserRound,
  sticker: Sticker,
  text: AlignLeft,
  mixed: Layers,
} as const;

export function KindIcon({ kind, className }: { kind: string; className?: string }) {
  const Icon = icons[kind as keyof typeof icons] ?? Layers;
  return <Icon className={className} />;
}

export const kindTones: Record<string, "blue" | "violet" | "green" | "amber" | "rose" | "neutral"> = {
  video: "blue",
  photo: "violet",
  document: "neutral",
  audio: "green",
  voice: "green",
  animation: "amber",
  video_note: "blue",
  sticker: "amber",
  text: "neutral",
  mixed: "rose",
};
