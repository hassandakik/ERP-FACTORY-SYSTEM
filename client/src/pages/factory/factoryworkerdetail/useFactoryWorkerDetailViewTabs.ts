import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
// Extracted from ./FactoryWorkerDetailView.tsx to keep that module under the source-size cap.
import { useState } from "react";
import { useHubQueryState } from "@/hooks/use-hub-query-state";
import { useToast } from "@/hooks/use-toast";
import {
  projectPeopleReport,
  exportPeopleTableExcel,
  exportPeopleTablePdf,
  printPeopleTable,
  type PeopleExportSpec,
} from "../people/peopleExport";
import { PAYROLL_STATUS } from "./utils";
import type { useFactoryWorkerDetailModel } from "./useFactoryWorkerDetailModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog, factoryStaffText } from "@/i18n/catalog/factory-staff";

const WORKER_DETAIL_TABS = ["profile", "statement", "advances", "attendance", "bales", "documents"] as const;
export type WorkerDetailTab = (typeof WORKER_DETAIL_TABS)[number];

/** Detail tab kept in ?tab= plus the statement Excel/PDF/print export. */
export function useFactoryWorkerDetailViewTabs(model: ReturnType<typeof useFactoryWorkerDetailModel>) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const exportProjection = useUsdReportProjection();
  const {
    formatDate,
    payrolls,
    showAdvances,
    showAttendance,
    showBales,
    showDocuments,
    showProfile,
    showStatement,
    worker,
  } = model;
  const { toast } = useToast();
  const visibleDetailTabs = [
    showProfile ? "profile" : null,
    showStatement ? "statement" : null,
    showAdvances ? "advances" : null,
    showAttendance ? "attendance" : null,
    showBales ? "bales" : null,
    showDocuments ? "documents" : null,
  ].filter((value): value is WorkerDetailTab => value !== null);
  // The open tab lives in ?tab= so links and reloads keep it; until access loads every tab stays allowed.
  const [requestedDetailTab, setRequestedDetailTab] = useHubQueryState<WorkerDetailTab>({
    key: "tab",
    allowedValues: visibleDetailTabs.length ? visibleDetailTabs : WORKER_DETAIL_TABS,
    knownValues: WORKER_DETAIL_TABS,
    defaultValue: visibleDetailTabs[0] ?? "profile",
    omitDefault: true,
  });
  const activeDetailTab = visibleDetailTabs.includes(requestedDetailTab) ? requestedDetailTab : visibleDetailTabs[0];
  const [statementExportBusy, setStatementExportBusy] = useState(false);

  const exportStatement = async (format: "excel" | "pdf" | "print") => {
    if (!worker) return;
    const spec = workerStatementSpec(worker, payrolls, formatDate);
    const viewingSpec = projectPeopleReport(spec, exportProjection);
    if (format === "print") {
      if (!printPeopleTable(viewingSpec)) {
        toast({
          title: t("factory-staff.printFailed"),
          description: t("factory-staff.allowPopUpsTo"),
          variant: "destructive",
        });
      }
      return;
    }
    setStatementExportBusy(true);
    try {
      if (format === "excel") await exportPeopleTableExcel(viewingSpec);
      else await exportPeopleTablePdf(viewingSpec);
    } catch (error) {
      toast({
        title: t("factory-staff.exportFailed"),
        description: error instanceof Error ? error.message : t("factory-staff.pleaseTryAgain"),
        variant: "destructive",
      });
    } finally {
      setStatementExportBusy(false);
    }
  };

  return { activeDetailTab, setRequestedDetailTab, statementExportBusy, exportStatement };
}

type WorkerDetail = ReturnType<typeof useFactoryWorkerDetailModel>;
function workerStatementSpec(
  worker: NonNullable<WorkerDetail["worker"]>,
  payrolls: WorkerDetail["payrolls"],
  formatDate: WorkerDetail["formatDate"]
): PeopleExportSpec<NonNullable<WorkerDetail["payrolls"]>[number]> {
  const rows = payrolls ?? [];
  const sum = (pick: (row: (typeof rows)[number]) => string | null | undefined) =>
    rows.reduce((total, row) => total + (parseFloat(pick(row) || "0") || 0), 0);
  return {
    title: factoryStaffText("factory-staff.workerStatement"),
    fileStem: `${worker.fullName} statement`,
    subtitle: [worker.employeeCode, worker.fullName].filter(Boolean).join(" · "),
    columns: [
      {
        header: factoryStaffText("factory-staff.period"),
        width: 26,
        value: (p) => `${p.periodStart?.slice(0, 10) ?? ""} – ${p.periodEnd?.slice(0, 10) ?? ""}`,
      },
      { header: factoryStaffText("factory-staff.base"), type: "money", value: (p) => p.baseSalary },
      { header: factoryStaffText("factory-staff.transport"), type: "money", value: (p) => p.transport || "0" },
      { header: factoryStaffText("factory-staff.bonus"), type: "money", value: (p) => p.bonuses },
      { header: factoryStaffText("factory-staff.advances"), type: "money", value: (p) => p.advances },
      { header: factoryStaffText("factory-staff.net"), type: "money", value: (p) => p.netSalary },
      {
        header: factoryStaffText("factory-staff.status"),
        value: (p) => (PAYROLL_STATUS[p.status] || PAYROLL_STATUS.DRAFT).label,
      },
      { header: factoryStaffText("factory-staff.paidOn"), value: (p) => (p.paidAt ? formatDate(p.paidAt) : "") },
    ],
    rows,
    footer: [
      "TOTAL",
      sum((p) => p.baseSalary),
      sum((p) => p.transport),
      sum((p) => p.bonuses),
      sum((p) => p.advances),
      sum((p) => p.netSalary),
      "",
      "",
    ],
  };
}
