// Delay of a container on the way (./FactoryOtwTrackingTable.tsx).
import { CheckCircle2, Clock, AlertTriangle } from "lucide-react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

export function DelayBadge({ delayDays, arrivalDate }: { delayDays: number; arrivalDate: string | null | undefined }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return delayDays > 0 ? (
    <span className="inline-flex items-center gap-1 rounded-lg bg-destructive-soft px-2 py-1 font-semibold text-destructive-soft-foreground">
      <Clock className="h-3 w-3" />
      {delayDays}d
    </span>
  ) : arrivalDate ? (
    <span className="inline-flex items-center gap-1 rounded-lg bg-success-soft px-2 py-1 font-medium text-success-soft-foreground">
      <CheckCircle2 className="h-3 w-3" />
      {t("factory-production.onTime")}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-lg bg-warning-soft px-2 py-1 text-warning-soft-foreground">
      <AlertTriangle className="h-3 w-3" />
      {t("factory-production.noEta2")}
    </span>
  );
}
