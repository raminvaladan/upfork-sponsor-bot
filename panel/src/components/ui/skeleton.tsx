import { cn } from "@/lib/utils";

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn(
        "animate-shimmer rounded-md bg-[linear-gradient(90deg,var(--muted)_0%,var(--muted-strong)_50%,var(--muted)_100%)] bg-[length:200%_100%]",
        className,
      )}
    />
  );
}
