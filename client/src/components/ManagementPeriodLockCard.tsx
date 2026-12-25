import { Card } from "@/components/ui/card";
import {
  ManagementPeriodLockActions,
  ManagementPeriodLockFields,
  ManagementPeriodLockPreviewSummary,
  ManagementPeriodLockStatusLine,
} from "./ManagementPeriodLockCardParts";
import { useManagementPeriodLock } from "./useManagementPeriodLock";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { fiscalPeriodCatalog } from "@/i18n/catalog/fiscal-period";

export function ManagementPeriodLockCard({ companyId, canReopen }: { companyId: number; canReopen: boolean }) {
  const { t } = useModuleTranslation(fiscalPeriodCatalog);
  const lock = useManagementPeriodLock(companyId);
  if (lock.status.data?.supported === false) return null;
  return (
    <Card className="p-6 space-y-3">
      <h3 className="text-lg font-semibold">{t("fiscal-period.managementAccounting")}</h3>
      <p className="text-sm text-muted-foreground">{t("fiscal-period.lockApprovedDatedNet")}</p>
      <ManagementPeriodLockStatusLine status={lock.status} />
      <ManagementPeriodLockFields lock={lock} canReopen={canReopen} />
      <ManagementPeriodLockActions lock={lock} canReopen={canReopen} />
      {lock.preview && <ManagementPeriodLockPreviewSummary preview={lock.preview} />}
    </Card>
  );
}
