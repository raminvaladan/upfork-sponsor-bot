import { pageLang, type Lang } from "./i18n";

const LABELS: Record<Lang, string[]> = {
  en: ["Too short", "Weak", "Fair", "Good", "Strong"],
  fa: ["خیلی کوتاه", "ضعیف", "متوسط", "خوب", "قوی"],
};

/** A rough 0–4 strength for the meter under new-password fields. The server's rules are what count. */
export function passwordStrength(password: string, lang: Lang = pageLang()) {
  if (!password) return { score: 0, label: "" };
  let score = 0;
  if (password.length >= 10) score++;
  if (password.length >= 14) score++;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((re) => re.test(password)).length;
  if (kinds >= 2) score++;
  if (kinds >= 3 || password.includes(" ")) score++;
  if (password.length < 10) score = Math.min(score, 1);
  return { score, label: LABELS[lang][score] };
}
