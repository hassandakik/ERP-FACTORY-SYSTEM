import { Card } from "@/components/ui/card";
import { AlertTriangle } from "lucide-react";
import { ManagementPeriodLockCard } from "./ManagementPeriodLockCard";

type FiscalPeriodAccessSectionProps = {
  isAuthorized: boolean;
  companyId: number;
  canReopen: boolean;
};

/** Read-only warning for viewers, or the management lock card for users who may close periods. */
export function FiscalPeriodAccessSection({ isAuthorized, companyId, canReopen }: FiscalPeriodAccessSectionProps) {
  if (isAuthorized) {
    return <ManagementPeriodLockCard key={companyId} companyId={companyId} canReopen={canReopen} />;
  }
  return (
    <Card className="p-4 border-warning-soft-border bg-warning-soft">
      <div className="flex items-start gap-3">
        <AlertTriangle className="h-5 w-5 text-warning-soft-foreground mt-0.5" />
        <div>
          <p className="font-medium text-warning-soft-foreground">Read-Only Access</p>
          <p className="text-sm text-warning-soft-foreground">
            Only Admins and Owners can close fiscal periods. You can view the closure history below.
          </p>
        </div>
      </div>
    </Card>
  );
}
