import { LockKeyhole } from "lucide-react";
import type { FactoryStaffTrackingTranslationKey } from "@/i18n/factoryStaffTrackingTranslations";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

/** The Production Targets status notices: missing period targets and a finalized (locked) day. */
export function ProductionTargetNotices({
  tr,
  showMissingTargets,
  missingTargetDays,
  finalized,
}: {
  tr: (key: FactoryStaffTrackingTranslationKey) => string;
  showMissingTargets: boolean;
  missingTargetDays: number;
  finalized: boolean;
}) {
  const { tNode } = useModuleTranslation(factoryProductionCatalog);
  return (
    <>
      {showMissingTargets && (
        <div
          className="rounded-lg border border-warning-soft-border bg-warning-soft px-3 py-2 text-xs text-warning-soft-foreground"
          role="status"
        >
          {tNode("factory-production.workerDayTargetsAre", { missingTargetDays })}
        </div>
      )}

      {finalized && (
        <div className="flex items-start gap-3 rounded-lg border border-warning-soft-border bg-warning-soft px-4 py-3">
          <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0 text-warning-soft-foreground" />
          <div>
            <div className="text-sm font-semibold">{tr("productionLocked")}</div>
            <div className="mt-0.5 text-xs text-muted-foreground">{tr("productionLockedDetail")}</div>
          </div>
        </div>
      )}
    </>
  );
}
