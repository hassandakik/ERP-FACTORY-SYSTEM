import { PageHeader } from "@/components/PageHeader";
import { fmtCurrency } from "../factoryworkerattendancereport/utils";
import { useFactoryWorkerAttendanceReportState } from "./FactoryWorkerAttendanceReportSection";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

export function WorkerAttendancePrintHeader({
  rangeLabel,
  salaryKpi,
}: Pick<ReturnType<typeof useFactoryWorkerAttendanceReportState>, "rangeLabel" | "salaryKpi">) {
  const { t, tNode } = useModuleTranslation(factoryStaffCatalog);
  return (
    <div className="hidden print:block mb-4">
      <PageHeader title={t("factory-staff.workerAttendanceReport")} />
      <p className="text-sm text-muted-foreground">{rangeLabel}</p>
      {salaryKpi && (
        <div className="mt-2 text-sm text-foreground flex gap-6">
          <span>{tNode("factory-staff.expected", { fmtCurrency: fmtCurrency(salaryKpi.totalExpected) })}</span>
          <span>{tNode("factory-staff.paid2", { fmtCurrency: fmtCurrency(salaryKpi.totalPaid) })}</span>
          <span>{tNode("factory-staff.remaining", { fmtCurrency: fmtCurrency(salaryKpi.totalRemaining) })}</span>
        </div>
      )}
    </div>
  );
}
