import { CheckCircle, Clock, Users, XCircle } from "lucide-react";
import { SummaryCard } from "./SummaryCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

/** The four attendance KPI cards: total, present, absent and other. */
export function AttendanceSummaryGrid({
  counts,
}: {
  counts: { total: number; present: number; absent: number; other: number };
}) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <div className="attendance-kpi-grid grid grid-cols-2 gap-3 xl:grid-cols-4">
      <SummaryCard
        icon={<Users className="h-4 w-4" />}
        label={t("factory-staff.total")}
        value={counts.total}
        color="text-foreground"
        testId="stat-total"
        modern
      />
      <SummaryCard
        icon={<CheckCircle className="h-4 w-4" />}
        label={t("factory-staff.present")}
        value={counts.present}
        color="text-success-soft-foreground"
        testId="stat-present"
        modern
      />
      <SummaryCard
        icon={<XCircle className="h-4 w-4" />}
        label={t("factory-staff.absent")}
        value={counts.absent}
        color="text-destructive-soft-foreground"
        testId="stat-absent"
        modern
      />
      <SummaryCard
        icon={<Clock className="h-4 w-4" />}
        label={t("factory-staff.other")}
        value={counts.other}
        color="text-warning-soft-foreground"
        testId="stat-other"
        modern
      />
    </div>
  );
}
