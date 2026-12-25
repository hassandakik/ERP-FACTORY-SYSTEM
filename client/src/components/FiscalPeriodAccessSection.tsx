import { Card } from "@/components/ui/card";
import { AlertTriangle } from "lucide-react";
import { ManagementPeriodLockCard } from "./ManagementPeriodLockCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { fiscalPeriodCatalog } from "@/i18n/catalog/fiscal-period";

type FiscalPeriodAccessSectionProps = {
  isAuthorized: boolean;
  companyId: number;
  canReopen: boolean;
};

/** Read-only warning for viewers, or the management lock card for users who may close periods. */
export function FiscalPeriodAccessSection({ isAuthorized, companyId, canReopen }: FiscalPeriodAccessSectionProps) {
  const { t } = useModuleTranslation(fiscalPeriodCatalog);
  if (isAuthorized) {
    return <ManagementPeriodLockCard key={companyId} companyId={companyId} canReopen={canReopen} />;
  }
  return (
    <Card className="p-4 border-warning-soft-border bg-warning-soft">
      <div className="flex items-start gap-3">
        <AlertTriangle className="h-5 w-5 text-warning-soft-foreground mt-0.5" />
        <div>
          <p className="font-medium text-warning-soft-foreground">{t("fiscal-period.readOnlyAccess")}</p>
          <p className="text-sm text-warning-soft-foreground">{t("fiscal-period.onlyAdminsOwners")}</p>
        </div>
      </div>
    </Card>
  );
}
