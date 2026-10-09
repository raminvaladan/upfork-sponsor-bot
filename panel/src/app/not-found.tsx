import { ArrowLeft, Compass } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/data";
import { HatchDivider } from "@/components/ui/marks";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip">
      <HatchDivider className="border-t-0" />
      <div className="grid flex-1 place-items-center px-4">
        <EmptyState
          icon={<Compass />}
          title="This page doesn't exist"
          description="The address may be mistyped, or the page moved."
          action={
            <Button asChild variant="secondary">
              <Link href="/">
                <ArrowLeft /> Back to the overview
              </Link>
            </Button>
          }
        />
      </div>
      <HatchDivider className="border-b-0" />
    </div>
  );
}
