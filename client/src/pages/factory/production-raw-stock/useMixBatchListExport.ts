// Extracted from ./MixBatchListMixBatchList.tsx
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { authenticatedUserQueryOptions } from "@/contracts/sessionQueryContracts";
import { useMixIntegrityAudits } from "./useMixIntegrityAudits";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { useToast } from "@/hooks/use-toast";
import type { MixBatchListProps } from "./MixBatchListTypes";

export function useMixBatchListExport(mixBatches: MixBatchListProps["mixBatches"]) {
  const recordChanges = useExistingRecordChangeAccess();
  const recordChangeReason = recordChanges.reason ?? undefined;
  const selectedCompany = useOptionalCompany()?.selectedCompany;
  // These diagnostic panels are for Developer accounts only; routine mix operations stay available.
  const { data: currentUser } = useQuery(authenticatedUserQueryOptions());
  const canAuditHistoricalMixes = hasRolePermission(currentUser?.role, "system.developer");
  const monitorCompanyId = selectedCompany?.id ?? null;
  const [showAllMixBatches, setShowAllMixBatches] = useState(false);
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [exportPeriod, setExportPeriod] = useState<"month" | "all-time">("month");
  const [exportMonth, setExportMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  });
  const { toast } = useToast();

  const audits = useMixIntegrityAudits({ canAuditHistoricalMixes, monitorCompanyId });

  const handleExportExcel = async () => {
    setIsExportingExcel(true);
    try {
      const response = await fetch("/api/factory/mix-batches/cost-sources", {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!response.ok) throw new Error("Could not load historical supplier costs. Please try again.");
      const supplierSources = (await response.json()) as import("./mixBatchCostExport").MixBatchCostSourceRow[];
      const { exportMixBatchCostAnalysis } = await import("./mixBatchCostExport");
      await exportMixBatchCostAnalysis(
        mixBatches,
        exportPeriod === "all-time" ? "all-time" : exportMonth,
        supplierSources
      );
      toast({
        title: "Excel exported",
        description: "Supplier-by-day costs, daily totals, monthly averages and source details downloaded.",
      });
    } catch (error) {
      toast({
        title: "Excel export failed",
        description: error instanceof Error ? error.message : "Could not generate the Excel workbook.",
        variant: "destructive",
      });
    } finally {
      setIsExportingExcel(false);
    }
  };
  return {
    recordChanges,
    recordChangeReason,
    showAllMixBatches,
    setShowAllMixBatches,
    isExportingExcel,
    exportPeriod,
    setExportPeriod,
    exportMonth,
    setExportMonth,
    audits,
    handleExportExcel,
  };
}
