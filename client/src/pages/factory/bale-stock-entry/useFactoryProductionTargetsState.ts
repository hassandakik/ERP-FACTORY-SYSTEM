// Extracted from ./FactoryProductionTargets.tsx to keep that module under the source-size cap.
import { useMemo } from "react";
import { useMutation } from "@tanstack/react-query";
import { FACTORY_TRACKING_STATUSES } from "@/i18n/factoryStaffTrackingTranslations";
import {
  collapseLinkedProductionRows,
  groupProductionRows,
  type ProductionGroup,
  summarizeProductionRows,
} from "../factoryProductionTargetsModel";
import type { ProductionExportDates } from "../productiontargets/ProductionExcelRangeDialog";
import { exportWeeklyProductionExcel, ProductionDateRangeError } from "../productiontargets/productionWeeklyExcel";
import { useFactoryProductionTargetsData } from "./useFactoryProductionTargetsData";

export function useFactoryProductionTargetsState() {
  const factoryProductionTargetsData = useFactoryProductionTargetsData();
  const {
    toast,
    navigate,
    canManageBonuses,
    tr,
    periodType,
    setPeriodType,
    referenceDate,
    setReferenceDate,
    customRange,
    setCustomRange,
    dateRangeOpen,
    setDateRangeOpen,
    search,
    setSearch,
    categoryFilter,
    setCategoryFilter,
    statusFilter,
    setStatusFilter,
    collapsedGroups,
    setCollapsedGroups,
    rows,
    editorOpen,
    setEditorOpen,
    defaultsEditorOpen,
    setDefaultsEditorOpen,
    excelRangeOpen,
    setExcelRangeOpen,
    productionReportRef,
    period,
    isLoading,
    finalized,
    sendWhatsappMutation,
    endProductionMutation,
  } = factoryProductionTargetsData;

  const exportWeeklyMutation = useMutation({
    mutationFn: (dates: ProductionExportDates) => exportWeeklyProductionExcel(dates.start, dates.end),
    onSuccess: ({ start, end }) => {
      setExcelRangeOpen(false);
      toast({
        title: tr("weeklyExcelExported"),
        description: tr("weeklyExcelRange") + " " + start + " — " + end,
      });
    },
    onError: (error: Error) => {
      const description =
        error instanceof ProductionDateRangeError
          ? error.code === "tooLong"
            ? tr("exportRangeTooLong")
            : error.code === "future"
              ? tr("exportFutureDate")
              : tr("exportInvalidRange")
          : error.message;
      toast({ title: tr("weeklyExcelExportFailed"), description, variant: "destructive" });
    },
  });

  const collapsedRows = useMemo(() => collapseLinkedProductionRows(rows), [rows]);

  const categoryOptions = useMemo(
    () => Array.from(new Set(collapsedRows.map((row) => row.category || "—"))).sort((a, b) => a.localeCompare(b)),
    [collapsedRows]
  );

  const groupedVisibleRows = useMemo<ProductionGroup[]>(() => {
    const needle = search.trim().toLowerCase();
    const visibleRows = collapsedRows.filter((row) => {
      if (categoryFilter !== "all" && (row.category || "—") !== categoryFilter) return false;
      const absent =
        periodType === "daily"
          ? (row.displayMembers ?? [row]).some((member) => member.status === FACTORY_TRACKING_STATUSES.absent)
          : (row.absentDays ?? 0) > 0;
      if (statusFilter === "absent" && !absent) return false;
      if (statusFilter === "present" && absent) return false;
      const memberMatch = (row.displayMembers ?? []).some(
        (member) => member.name.toLowerCase().includes(needle) || (member.code || "").toLowerCase().includes(needle)
      );
      const buildNeedleMemberMatchName = () =>
        !needle ||
        memberMatch ||
        row.name.toLowerCase().includes(needle) ||
        row.category.toLowerCase().includes(needle) ||
        (row.groupName || "").toLowerCase().includes(needle) ||
        (row.code || "").toLowerCase().includes(needle);
      return buildNeedleMemberMatchName();
    });
    return groupProductionRows(visibleRows);
  }, [collapsedRows, search, categoryFilter, statusFilter, periodType]);

  const productionReportGroups = useMemo(() => groupProductionRows(collapsedRows), [collapsedRows]);

  const totals = useMemo(() => summarizeProductionRows(rows), [rows]);
  const missingTargetDays = useMemo(
    () => (periodType === "daily" ? 0 : rows.reduce((sum, row) => sum + (row.missingTargetDays ?? 0), 0)),
    [rows, periodType]
  );
  const workerTotals = useMemo(
    () => ({
      total: rows.length,
      present: rows.filter((row) =>
        periodType === "daily" ? row.status === FACTORY_TRACKING_STATUSES.present : (row.absentDays ?? 0) === 0
      ).length,
      absent: rows.filter((row) =>
        periodType === "daily" ? row.status === FACTORY_TRACKING_STATUSES.absent : (row.absentDays ?? 0) > 0
      ).length,
    }),
    [rows, periodType]
  );

  const busy = sendWhatsappMutation.isPending || endProductionMutation.isPending || exportWeeklyMutation.isPending;
  return {
    busy,
    canManageBonuses,
    categoryFilter,
    categoryOptions,
    collapsedGroups,
    customRange,
    dateRangeOpen,
    defaultsEditorOpen,
    editorOpen,
    endProductionMutation,
    excelRangeOpen,
    exportWeeklyMutation,
    finalized,
    groupedVisibleRows,
    isLoading,
    missingTargetDays,
    navigate,
    period,
    periodType,
    productionReportGroups,
    productionReportRef,
    referenceDate,
    rows,
    search,
    sendWhatsappMutation,
    setCategoryFilter,
    setCollapsedGroups,
    setCustomRange,
    setDateRangeOpen,
    setDefaultsEditorOpen,
    setEditorOpen,
    setExcelRangeOpen,
    setPeriodType,
    setReferenceDate,
    setSearch,
    setStatusFilter,
    statusFilter,
    totals,
    tr,
    workerTotals,
  };
}
