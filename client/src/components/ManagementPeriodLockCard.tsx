import { Card } from "@/components/ui/card";
import {
  ManagementPeriodLockActions,
  ManagementPeriodLockFields,
  ManagementPeriodLockPreviewSummary,
  ManagementPeriodLockStatusLine,
} from "./ManagementPeriodLockCardParts";
import { useManagementPeriodLock } from "./useManagementPeriodLock";

export function ManagementPeriodLockCard({ companyId, canReopen }: { companyId: number; canReopen: boolean }) {
  const lock = useManagementPeriodLock(companyId);
  if (lock.status.data?.supported === false) return null;
  return (
    <Card className="p-6 space-y-3">
      <h3 className="text-lg font-semibold">Management accounting lock (no fiscal journal)</h3>
      <p className="text-sm text-muted-foreground">
        Lock an approved dated Net Position baseline. Actual balances are preserved; the selected opening is zero only
        in movement reports. Corrections post in the open period.
      </p>
      <ManagementPeriodLockStatusLine status={lock.status} />
      <ManagementPeriodLockFields lock={lock} canReopen={canReopen} />
      <ManagementPeriodLockActions lock={lock} canReopen={canReopen} />
      {lock.preview && <ManagementPeriodLockPreviewSummary preview={lock.preview} />}
    </Card>
  );
}
