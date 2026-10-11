import { AuditView } from "@/components/team/audit-view";
import { pageTitle } from "@/lib/i18n-server";

export const generateMetadata = () => pageTitle("Audit log", "گزارش رویدادها");

export default function Page() {
  return <AuditView />;
}
