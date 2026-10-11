import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "@fontsource-variable/newsreader/opsz.css";
// Persian letters (Geist and Newsreader have none). Its files carry unicode ranges, so a browser fetches only the
// Arabic-script one, and only for a page with Persian on it.
import "@fontsource-variable/vazirmatn";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import { DIR, inLang } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { Providers } from "./providers";

export async function generateMetadata(): Promise<Metadata> {
  const t = inLang(await getLang());
  return {
    // The product's name stays in Latin letters in Persian too.
    title: { default: "Sponsor Bot", template: "%s · Sponsor Bot" },
    description: t(
      "Run your Telegram uploader bots, sponsors and ad shop from one panel.",
      "ربات‌های آپلودر تلگرام، اسپانسرها و فروشگاه تبلیغات خود را از یک پنل اداره کنید.",
    ),
    robots: { index: false, follow: false },
  };
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // English, or Persian written right to left (lib/i18n.ts).
  const lang = await getLang();
  return (
    <html lang={lang} dir={DIR[lang]} suppressHydrationWarning>
      <body>
        <Providers lang={lang}>{children}</Providers>
      </body>
    </html>
  );
}
