// Extracted from ./ImportCycleDiagnostics.tsx: state, queries and handlers for ImportCycleDiagnostics.
import { useQuery, useMutation } from "@tanstack/react-query";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useCompany } from "@/contexts/CompanyContext";
import { useAppMode } from "@/contexts/AppModeContext";
import { getApiRequest } from "@/lib/factoryApi";
import { queryClient } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";
import { apiGetFresh } from "@/lib/api/request";
import { captureCompanyReadSnapshot, assertCompanyReadSnapshot } from "@/lib/companyCacheScope";
import { useToast } from "@/hooks/use-toast";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { ImportCycleData, DiagnosticsData } from "./importCycleDiagnosticsTypes";

type DetailedAudit = Pick<DiagnosticsData, "reconciliation" | "containerAudit">;

/** The privileged per-container audit, for company admins only, checked for both of its sections. */
async function loadDetailedAudit(allowed: boolean, signal: AbortSignal): Promise<DetailedAudit> {
  if (!allowed) throw new Error("Admin access required");
  const snapshot = captureCompanyReadSnapshot();
  const result = await apiGetFresh<DetailedAudit>(API.debug.importCycle.path, "Detailed audit could not be loaded", {
    signal,
  });
  assertCompanyReadSnapshot(snapshot);
  if (!Array.isArray(result.containerAudit) || !Array.isArray(result.reconciliation?.buckets))
    throw new Error("Detailed audit response is incomplete");
  return result;
}

export function useImportCycleDiagnosticsModel() {
  const { formatAmount } = useCurrencyContext();
  const { selectedCompany } = useCompany();
  const appMode = useAppMode();
  const modeApiRequest = getApiRequest(appMode);
  const { toast } = useToast();

  const { data, isLoading, error, refetch } = useQuery<ImportCycleData>({
    queryKey: ["/api/stats/import-cycle-balance", selectedCompany?.id, appMode],
    queryFn: () =>
      modeApiRequest("GET", "/api/stats/import-cycle-balance").then((r) => {
        if (!r.ok) throw new Error("Failed to load import cycle balance");
        return r.json();
      }),
    enabled: !!selectedCompany,
  });

  const { data: diagnosticsData, isLoading: diagnosticsLoading } = useQuery<DiagnosticsData>({
    queryKey: ["/api/stats/import-cycle-diagnostics", selectedCompany?.id, appMode],
    queryFn: () =>
      modeApiRequest("GET", "/api/stats/import-cycle-diagnostics").then((r) => {
        if (!r.ok) throw new Error("Failed to load diagnostics");
        return r.json();
      }),
    enabled: !!selectedCompany,
  });

  // Keep the expensive, privileged audit separate from the regular diagnostics summary.
  const canLoadDetailedAudit = hasRolePermission(selectedCompany?.role, "company.admin");
  const audit = useQuery<DetailedAudit>({
    queryKey: [API.debug.importCycle.path, selectedCompany?.id, selectedCompany?.role, appMode],
    enabled: false,
    retry: false,
    queryFn: ({ signal }) => loadDetailedAudit(canLoadDetailedAudit, signal),
  });
  const auditData = canLoadDetailedAudit && !audit.isError && !audit.isFetching ? audit.data : undefined;

  const recalculateMutation = useMutation({
    mutationFn: () => {
      return modeApiRequest("POST", "/api/admin/recalculate-equity-adjustment").then((r) => {
        if (!r.ok) throw new Error("Recalculate failed");
        return r.json();
      });
    },
    onSuccess: (data: { message?: string }) => {
      void queryClient.invalidateQueries({ queryKey: ["/api/stats/import-cycle-balance"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/stats/import-cycle-diagnostics"] });
      queryClient.removeQueries({ queryKey: [API.debug.importCycle.path] });
      toast({ title: "Recalculated", description: data.message ?? "" });
    },
    onError: (e: Error) => toast({ title: "Recalculation failed", description: e.message, variant: "destructive" }),
  });

  return {
    formatAmount,
    data,
    isLoading,
    error,
    refetch,
    diagnosticsData,
    diagnosticsLoading,
    recalculateMutation,
    auditData,
    canLoadDetailedAudit,
    auditLoading: audit.isFetching,
    auditError: audit.isError,
    loadDetailedAudit: audit.refetch,
    auditUpdatedAt: audit.dataUpdatedAt,
  };
}

export type ImportCycleDiagnosticsModel = ReturnType<typeof useImportCycleDiagnosticsModel>;
