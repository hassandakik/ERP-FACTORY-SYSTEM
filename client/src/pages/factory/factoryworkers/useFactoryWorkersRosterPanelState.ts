import { labelSet } from "@/i18n/labelSet";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
// Extracted from ./FactoryWorkersRosterPanel.tsx to keep that module under the source-size cap.
import { useState } from "react";
import { Banknote, Bus, Download, UserCheck, Users, UserX, WalletCards } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import type { PeopleFilterChip } from "../people/PeopleRoster";
import { peopleStatusCard, type PeopleStatusFilter } from "../people/PeopleRosterParts";
import { exportPeopleTablePdf, projectPeopleReport, type PeopleExportColumn } from "../people/peopleExport";
import type { useFactoryWorkersModel } from "./useFactoryWorkersModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog, factoryStaffText } from "@/i18n/catalog/factory-staff";

export const SALARY_RANGE_LABELS: Record<string, string> = labelSet(
  {
    "0-500": "factory-staff.under500",
    "500-1000": "factory-staff.t500Under1000",
    "1000-2000": "factory-staff.t1000Under2",
    "2000-5000": "factory-staff.t2000Under5",
    "5000+": "factory-staff.t5000AndAbove",
  },
  factoryStaffText
);

export interface FactoryWorkersModelProps {
  model: ReturnType<typeof useFactoryWorkersModel>;
  onOpenCategories?: () => void;
}

function rosterKpiCards(
  model: FactoryWorkersModelProps["model"],
  formatUsd: ReturnType<typeof useDisplayUsdFormatter>
) {
  const { workers, activeCount, inactiveCount, totalSalary, totalTransport, totalAdvances, totalRemainingToBePaid } =
    model;
  const money = (amount: number) => formatUsd(amount, 0, 2);
  const card = (status: PeopleStatusFilter) => peopleStatusCard(status, model.statusFilter, model.setStatusFilter);
  return [
    {
      label: factoryStaffText("factory-staff.total"),
      value: String(workers?.length ?? 0),
      icon: Users,
      ...card("All"),
    },
    { label: factoryStaffText("factory-staff.active"), value: String(activeCount), icon: UserCheck, ...card("Active") },
    {
      label: factoryStaffText("factory-staff.inactive"),
      value: String(inactiveCount),
      icon: UserX,
      ...card("Inactive"),
    },
    { label: factoryStaffText("factory-staff.totalSalary"), value: money(totalSalary), icon: Download },
    { label: factoryStaffText("factory-staff.transport"), value: money(totalTransport), icon: Bus },
    { label: factoryStaffText("factory-staff.advances"), value: money(totalAdvances), icon: Banknote },
    {
      label: factoryStaffText("factory-staff.totalRemaining"),
      value: formatUsd(totalRemainingToBePaid, 2),
      icon: WalletCards,
      emphasis: true,
    },
  ];
}

export function useFactoryWorkersRosterPanelState({ model, onOpenCategories }: FactoryWorkersModelProps) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const formatUsd = useDisplayUsdFormatter();
  const { toast } = useToast();
  const {
    setLocation,
    searchQuery,
    setSearchQuery,
    statusFilter,
    setStatusFilter,
    filtersOpen,
    setFiltersOpen,
    positionFilter,
    setPositionFilter,
    locationFilter,
    setLocationFilter,
    nationalityFilter,
    setNationalityFilter,
    salaryTypeFilter,
    setSalaryTypeFilter,
    salaryRangeFilter,
    setSalaryRangeFilter,
    transportFilter,
    setTransportFilter,
    advanceFilter,
    setAdvanceFilter,
    setCreateOpen,
    importLoading,
    fileInputRef,
    isLoading,
    docCounts,
    amountDue,
    reactivateMutation,
    canChangeExistingRecords,
    canCreate,
    handleImportFile,
    resetForm,
    openEdit,
    openEndContract,
    uniquePositions,
    uniqueLocations,
    uniqueNationalities,
    uniqueSalaryTypes,
    activeFilterCount,
    clearAllFilters,
    columnMenus,
    rosterRowNumbers,
    filteredWorkers,
    handleExportSalaries,
    showCategories,
  } = model;

  const kpiCards = rosterKpiCards(model, formatUsd);

  const { pdfBusy, exportPdf } = useWorkerRosterPdf(model, toast);

  const filterChips = [
    positionFilter !== "all" && {
      key: "position",
      label: t("factory-staff.position"),
      value: positionFilter,
      onRemove: () => setPositionFilter("all"),
    },
    locationFilter !== "all" && {
      key: "location",
      label: t("factory-staff.location"),
      value: locationFilter,
      onRemove: () => setLocationFilter("all"),
    },
    nationalityFilter !== "all" && {
      key: "nationality",
      label: t("factory-staff.nationality"),
      value: nationalityFilter,
      onRemove: () => setNationalityFilter("all"),
    },
    salaryTypeFilter !== "all" && {
      key: "salaryType",
      label: t("factory-staff.type"),
      value: salaryTypeFilter,
      onRemove: () => setSalaryTypeFilter("all"),
    },
    salaryRangeFilter !== "all" && {
      key: "salaryRange",
      label: t("factory-staff.salary"),
      value: SALARY_RANGE_LABELS[salaryRangeFilter] ?? salaryRangeFilter,
      onRemove: () => setSalaryRangeFilter("all"),
    },
    transportFilter !== "all" && {
      key: "transport",
      label: transportFilter === "has" ? t("factory-staff.hasTransport") : t("factory-staff.noTransport"),
      onRemove: () => setTransportFilter("all"),
    },
    advanceFilter !== "all" && {
      key: "advance",
      label: advanceFilter === "has" ? t("factory-staff.hasAdvance") : t("factory-staff.noAdvance"),
      onRemove: () => setAdvanceFilter("all"),
    },
  ].filter((chip): chip is PeopleFilterChip => Boolean(chip));

  return {
    activeFilterCount,
    advanceFilter,
    amountDue,
    canChangeExistingRecords,
    canCreate,
    clearAllFilters,
    columnMenus,
    rosterRowNumbers,
    docCounts,
    exportPdf,
    fileInputRef,
    filterChips,
    filteredWorkers,
    filtersOpen,
    handleExportSalaries,
    handleImportFile,
    importLoading,
    isLoading,
    kpiCards,
    locationFilter,
    nationalityFilter,
    onOpenCategories,
    openEdit,
    openEndContract,
    pdfBusy,
    positionFilter,
    reactivateMutation,
    resetForm,
    salaryRangeFilter,
    salaryTypeFilter,
    searchQuery,
    setAdvanceFilter,
    setCreateOpen,
    setFiltersOpen,
    setLocation,
    setLocationFilter,
    setNationalityFilter,
    setPositionFilter,
    setSalaryRangeFilter,
    setSalaryTypeFilter,
    setSearchQuery,
    setStatusFilter,
    setTransportFilter,
    showCategories,
    statusFilter,
    toast,
    transportFilter,
    uniqueLocations,
    uniqueNationalities,
    uniquePositions,
    uniqueSalaryTypes,
  };
}

function useWorkerRosterPdf(model: FactoryWorkersModelProps["model"], toast: ReturnType<typeof useToast>["toast"]) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const { filteredWorkers, rosterRowNumbers, amountDue } = model;
  const exportProjection = useUsdReportProjection();
  const [pdfBusy, setPdfBusy] = useState(false);
  type WorkerRow = (typeof filteredWorkers)[number];
  // PDF carries the same columns as the salaries Excel, with the Due Today amounts shown on screen.
  const pdfColumns: PeopleExportColumn<WorkerRow>[] = [
    { header: "#", type: "integer", value: (worker, index) => rosterRowNumbers.get(worker.id) ?? index + 1 },
    { header: t("factory-staff.code"), value: (worker) => worker.employeeCode ?? "" },
    { header: t("factory-staff.name"), value: (worker) => worker.fullName },
    { header: t("factory-staff.position"), value: (worker) => worker.position ?? "" },
    { header: t("factory-staff.department"), value: (worker) => worker.department ?? "" },
    { header: t("factory-staff.salaryType"), value: (worker) => worker.salaryType || "Monthly" },
    { header: t("factory-staff.baseSalary"), type: "money", value: (worker) => Number(worker.baseSalary || 0) || 0 },
    {
      header: t("factory-staff.dueToday"),
      type: "money",
      value: (worker) => {
        const net = amountDue[worker.id]?.net;
        return typeof net === "number" && Number.isFinite(net) ? net : null;
      },
    },
  ];
  const exportPdf = async () => {
    setPdfBusy(true);
    try {
      const salaryTotal = filteredWorkers.reduce((sum, worker) => sum + (Number(worker.baseSalary || 0) || 0), 0);
      const dueTotal = filteredWorkers.reduce((sum, worker) => {
        const net = amountDue[worker.id]?.net;
        return sum + (typeof net === "number" && Number.isFinite(net) ? net : 0);
      }, 0);
      await exportPeopleTablePdf(
        projectPeopleReport(
          {
            title: t("factory-staff.factoryWorkersSalaries"),
            fileStem: "workers salaries",
            columns: pdfColumns,
            rows: filteredWorkers,
            footer: [
              null,
              "",
              t("factory-staff.totalWorkers2", { count: String(filteredWorkers.length) }),
              "",
              "",
              factoryStaffText("factory-staff.total3"),
              salaryTotal,
              dueTotal,
            ],
          },
          exportProjection
        )
      );
    } catch (error) {
      toast({
        title: t("factory-staff.exportFailed"),
        description: error instanceof Error ? error.message : t("factory-staff.pleaseTryAgain"),
        variant: "destructive",
      });
    } finally {
      setPdfBusy(false);
    }
  };
  return { pdfBusy, exportPdf };
}
