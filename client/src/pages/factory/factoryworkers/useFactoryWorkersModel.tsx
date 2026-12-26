import type { FactoryWorkerRecord } from "./FactoryWorkerRecord";
import { useMemo } from "react";
import { useFactoryWorkersColumnMenus } from "./useFactoryWorkersColumnMenus";
import { captureCompanyReadSnapshot, assertCompanyReadSnapshot } from "@/lib/companyCacheScope";
import { exportFileName } from "@/lib/exportFile";
import { loadExcelExportModule } from "@/lib/loadExcelExportModule";
export type { FactoryWorkerRecord } from "./FactoryWorkerRecord";

import { useFactoryWorkersHandlers } from "./useFactoryWorkersHandlers";
import { getErrorMessage } from "./factoryWorkerErrors";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog, factoryStaffText } from "@/i18n/catalog/factory-staff";
export { getErrorMessage, isHandledGlobally } from "./factoryWorkerErrors";
export interface FactoryWorkerSettings {
  workersTabCategoriesEnabled?: boolean;
}

function summarizeWorkers(workers: FactoryWorkerRecord[]) {
  let activeCount = 0;
  let totalSalary = 0;
  let totalTransport = 0;
  let totalAdvances = 0;
  for (const worker of workers) {
    totalAdvances += parseFloat(worker.pendingAdvanceBalance || "0");
    if (!worker.active) continue;
    activeCount++;
    totalSalary += parseFloat(worker.baseSalary || "0");
    totalTransport += parseFloat(worker.transportAllowance || "0");
  }
  return { activeCount, inactiveCount: workers.length - activeCount, totalSalary, totalTransport, totalAdvances };
}

function useRosterTotals(workers: FactoryWorkerRecord[] | undefined, amountDue: Record<number, { net: number }>) {
  const { activeCount, inactiveCount, totalSalary, totalTransport, totalAdvances } = useMemo(
    () => summarizeWorkers(workers ?? []),
    [workers]
  );

  const totalDueToday = useMemo(
    () => Object.values(amountDue).reduce((s, d) => s + (d.net > 0 ? d.net : 0), 0),
    [amountDue]
  );
  return { activeCount, inactiveCount, totalSalary, totalTransport, totalAdvances, totalDueToday };
}

type AmountDue = ReturnType<typeof useFactoryWorkersHandlers>["r"]["amountDue"];

function dueAmountsChanged(workers: { id: number }[], shown: AmountDue, fresh: AmountDue) {
  return workers.some((worker) => (shown[worker.id]?.net ?? null) !== (fresh[worker.id]?.net ?? null));
}

export function useFactoryWorkersModel() {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const factoryWorkersHandlers = useFactoryWorkersHandlers();
  const {
    r,
    handleSubmit,
    updateField,
    openEndContract,
    handleCalculate,
    handleEndContract,
    uniquePositions,
    uniqueLocations,
    uniqueNationalities,
    uniqueSalaryTypes,
    activeFilterCount,
    clearAllFilters: clearRosterFilters,
    filteredWorkers: baseFilteredWorkers,
  } = factoryWorkersHandlers;

  const { columnMenus, filteredWorkers, rosterRowNumbers } = useFactoryWorkersColumnMenus(
    baseFilteredWorkers,
    r.amountDue,
    r.statusFilter
  );
  const clearAllFilters = () => {
    clearRosterFilters();
    columnMenus.clear();
  };

  const { activeCount, inactiveCount, totalSalary, totalTransport, totalAdvances, totalDueToday } = useRosterTotals(
    r.workers,
    r.amountDue
  );

  const handleExportSalaries = async () => {
    // Fetch the same net payable figures shown in the roster, fresh at export time.
    // Never silently write zeroes if the due-today endpoint is unavailable.
    const scope = captureCompanyReadSnapshot();
    let exportAmountDue: typeof r.amountDue;
    try {
      const res = await fetch("/api/factory/workers/amount-due", { credentials: "include" });
      if (!res.ok) throw new Error(t("factory-staff.couldNotLoadThe"));
      const data: unknown = await res.json();
      if (!data || typeof data !== "object" || Array.isArray(data)) {
        throw new Error(t("factory-staff.invalidDueTodayAmounts"));
      }
      assertCompanyReadSnapshot(scope);
      exportAmountDue = data as typeof r.amountDue;
      // Do not mix a freshly changed payable with a previously selected/sorted row set.
      if (columnMenus.active && dueAmountsChanged(baseFilteredWorkers, r.amountDue, exportAmountDue)) {
        throw new Error(t("factory-staff.dueTodayAmountsChanged"));
      }
    } catch (error: unknown) {
      r.toast({ title: t("factory-staff.exportFailed"), description: getErrorMessage(error), variant: "destructive" });
      return;
    }

    const rows = filteredWorkers.map((w, idx) => {
      const salary = Number(w.baseSalary || 0) || 0;
      const net = exportAmountDue[w.id]?.net;
      // Missing due-today evidence stays blank; never invent a zero payable.
      const dueToday = typeof net === "number" && Number.isFinite(net) ? net : null;
      return {
        no: rosterRowNumbers.get(w.id) ?? idx + 1,
        code: w.employeeCode || "",
        name: w.fullName || "",
        position: w.position || "",
        department: w.department || "",
        salaryType: w.salaryType || "Monthly",
        salary,
        dueToday,
      };
    });
    const totalSalary = rows.reduce((amount, row) => amount + row.salary, 0);
    const totalDueToday = rows.reduce((amount, row) => amount + (row.dueToday ?? 0), 0);
    try {
      const { exportOperationalWorkbook } = await loadExcelExportModule(() => import("@/lib/operationalExcelExport"));
      assertCompanyReadSnapshot(scope);
      await loadExportOperationalWorkbookTitle(
        exportOperationalWorkbook,
        rows,
        filteredWorkers,
        totalSalary,
        totalDueToday
      );
    } catch (error: unknown) {
      r.toast({ title: t("factory-staff.exportFailed"), description: getErrorMessage(error), variant: "destructive" });
    }
  };

  const balance = r.endResult ? parseFloat(r.endResult.balance) : 0;

  return {
    canChangeExistingRecords: r.recordChanges.allowed,
    canCreate: r.recordChanges.canCreate,
    changeDisabledReason: r.recordChanges.reason,
    mode: r.mode,
    setMode: r.setMode,
    showWorkersList: r.showWorkersList,
    showCategories: r.showCategories,
    setLocation: r.setLocation,
    searchQuery: r.searchQuery,
    setSearchQuery: r.setSearchQuery,
    statusFilter: r.statusFilter,
    setStatusFilter: r.setStatusFilter,
    filtersOpen: r.filtersOpen,
    setFiltersOpen: r.setFiltersOpen,
    positionFilter: r.positionFilter,
    setPositionFilter: r.setPositionFilter,
    locationFilter: r.locationFilter,
    setLocationFilter: r.setLocationFilter,
    nationalityFilter: r.nationalityFilter,
    setNationalityFilter: r.setNationalityFilter,
    salaryTypeFilter: r.salaryTypeFilter,
    setSalaryTypeFilter: r.setSalaryTypeFilter,
    salaryRangeFilter: r.salaryRangeFilter,
    setSalaryRangeFilter: r.setSalaryRangeFilter,
    transportFilter: r.transportFilter,
    setTransportFilter: r.setTransportFilter,
    advanceFilter: r.advanceFilter,
    setAdvanceFilter: r.setAdvanceFilter,
    createOpen: r.createOpen,
    setCreateOpen: r.setCreateOpen,
    editingWorker: r.editingWorker,
    setEditingWorker: r.setEditingWorker,
    formData: r.formData,
    importLoading: r.importLoading,
    nationalityOpen: r.nationalityOpen,
    setNationalityOpen: r.setNationalityOpen,
    fileInputRef: r.fileInputRef,
    endContractWorker: r.endContractWorker,
    setEndContractWorker: r.setEndContractWorker,
    endStep: r.endStep,
    setEndStep: r.setEndStep,
    endStart: r.endStart,
    setEndStart: r.setEndStart,
    endEnd: r.endEnd,
    setEndEnd: r.setEndEnd,
    endCalculating: r.endCalculating,
    endResult: r.endResult,
    setEndResult: r.setEndResult,
    endCashAccountId: r.endCashAccountId,
    setEndCashAccountId: r.setEndCashAccountId,
    endSubmitting: r.endSubmitting,
    cashAccounts: r.cashAccounts,
    workers: r.workers,
    isLoading: r.isLoading,
    docCounts: r.docCounts,
    savedNationalities: r.savedNationalities,
    amountDue: r.amountDue,
    categoryDialogOpen: r.categoryDialogOpen,
    setCategoryDialogOpen: r.setCategoryDialogOpen,
    editingCategory: r.editingCategory,
    catName: r.catName,
    setCatName: r.setCatName,
    catWorkerIds: r.catWorkerIds,
    categories: r.categories,
    createCatMutation: r.createCatMutation,
    updateCatMutation: r.updateCatMutation,
    deleteCatMutation: r.deleteCatMutation,
    openNewCategory: r.openNewCategory,
    openEditCategory: r.openEditCategory,
    toggleCatWorker: r.toggleCatWorker,
    handleSaveCategory: r.handleSaveCategory,
    createMutation: r.createMutation,
    updateMutation: r.updateMutation,
    reactivateMutation: r.reactivateMutation,
    handleImportFile: r.handleImportFile,
    resetForm: r.resetForm,
    openEdit: r.openEdit,
    handleSubmit,
    updateField,
    openEndContract,
    handleCalculate,
    handleEndContract,
    uniquePositions,
    uniqueLocations,
    uniqueNationalities,
    uniqueSalaryTypes,
    activeFilterCount,
    clearAllFilters,
    columnMenus,
    rosterRowNumbers,
    filteredWorkers,
    activeCount,
    inactiveCount,
    handleExportSalaries,
    balance,
    totalSalary,
    totalTransport,
    totalAdvances,
    totalDueToday,
    totalRemainingToBePaid: totalDueToday,
  };
}

async function loadExportOperationalWorkbookTitle(
  exportOperationalWorkbook: (
    input: import("@/lib/operationalExcelExport").OperationalExcelExportInput
  ) => Promise<import("../../../../../shared/universal-excel/engineAsCell").UniversalExcelSheetResult[]>,
  rows: {
    no: number;
    code: string;
    name: string;
    position: string;
    department: string;
    salaryType: string;
    salary: number;
    dueToday: number | null;
  }[],
  filteredWorkers: FactoryWorkerRecord[],
  totalSalary: number,
  totalDueToday: number
) {
  await exportOperationalWorkbook({
    title: factoryStaffText("factory-staff.factoryWorkersSalaries"),
    fileName: exportFileName("workers salaries", "xlsx"),
    sheets: [
      {
        name: "Workers Salaries",
        columns: [
          { key: "no", header: "#", type: "integer", width: 6 },
          { key: "code", header: factoryStaffText("factory-staff.code"), width: 14 },
          { key: "name", header: factoryStaffText("factory-staff.name"), width: 30 },
          { key: "position", header: factoryStaffText("factory-staff.position"), width: 20 },
          { key: "department", header: factoryStaffText("factory-staff.department"), width: 18 },
          { key: "salaryType", header: factoryStaffText("factory-staff.salaryType"), width: 14 },
          { key: "salary", header: factoryStaffText("factory-staff.baseSalary"), type: "money", width: 16 },
          { key: "dueToday", header: factoryStaffText("factory-staff.dueToday"), type: "money", width: 16 },
        ],
        rows,
        footer: {
          no: null,
          code: "",
          name: factoryStaffText("factory-staff.totalWorkers3", { filteredWorkers: filteredWorkers.length }),
          position: "",
          department: "",
          salaryType: factoryStaffText("factory-staff.total3"),
          salary: totalSalary,
          dueToday: totalDueToday,
        },
      },
    ],
  });
}
