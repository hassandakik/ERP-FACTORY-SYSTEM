/**
 * AttendanceLegend — extracted presentational sub-component.
 *
 * Extracted from FactoryWorkerAttendanceReport.tsx during the god-file split.
 */
import { Badge } from "@/components/ui/badge";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

export function AttendanceLegend() {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-white/70 px-4 py-3 text-xs text-muted-foreground dark:border-blue-900/50 dark:bg-[hsl(var(--factory-hue)_52%_14%)]/80 print:hidden">
      <span className="flex items-center gap-1.5">
        <span className="inline-flex items-center justify-center w-4 h-4 rounded-xs bg-success-soft text-success-soft-foreground text-[11px] font-bold">
          P
        </span>
        {t("factory-staff.present")}
      </span>
      <span className="flex items-center gap-1.5">
        <span className="inline-flex items-center justify-center w-4 h-4 rounded-xs bg-destructive-soft text-destructive-soft-foreground text-[11px] font-bold">
          A
        </span>
        {t("factory-staff.absent")}
      </span>
      <span className="flex items-center gap-1.5">
        <span className="text-muted-foreground/40">—</span>
        {t("factory-staff.notRecorded")}
      </span>
      <span className="flex items-center gap-1.5">
        <Badge variant="warning" className="text-[11px] px-1 py-0 h-auto">
          {t("factory-staff.saSu")}
        </Badge>
        {t("factory-staff.weekend")}
      </span>
    </div>
  );
}
