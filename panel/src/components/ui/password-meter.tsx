import { passwordStrength } from "@/lib/password";
import { cn } from "@/lib/utils";

const tones = ["bg-border-strong", "bg-rose", "bg-amber", "bg-blue", "bg-green"];

export function PasswordMeter({ password }: { password: string }) {
  const { score, label } = passwordStrength(password);
  return (
    <div className="flex items-center gap-3" aria-live="polite">
      <div className="flex flex-1 gap-1">
        {[1, 2, 3, 4].map((step) => (
          <span
            key={step}
            className={cn("h-[3px] flex-1 rounded-full transition-colors duration-300", score >= step ? tones[score] : "bg-border-strong/70")}
          />
        ))}
      </div>
      <span className="w-16 text-right font-mono text-[11px] text-muted-foreground">{password ? label : ""}</span>
    </div>
  );
}
