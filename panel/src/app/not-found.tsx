import { ArrowLeft, Compass } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/data";
import { HatchDivider } from "@/components/ui/marks";
import { inLang } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";

export default async function NotFound() {
  const t = inLang(await getLang());
  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip">
      <HatchDivider className="border-t-0" />
      <div className="grid flex-1 place-items-center px-4">
        <EmptyState
          icon={<Compass />}
          title={t("This page doesn't exist", "این صفحه وجود ندارد")}
          description={t("The address may be mistyped, or the page moved.", "شاید نشانی را اشتباه نوشته‌اید یا صفحه جابه‌جا شده است.")}
          action={
            <Button asChild variant="secondary">
              <Link href="/">
                <ArrowLeft /> {t("Back to the overview", "بازگشت به نمای کلی")}
              </Link>
            </Button>
          }
        />
      </div>
      <HatchDivider className="border-b-0" />
    </div>
  );
}
