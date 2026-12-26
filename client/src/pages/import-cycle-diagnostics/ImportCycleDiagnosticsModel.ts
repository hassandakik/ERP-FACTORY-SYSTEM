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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { importCycleDiagnosticsCatalog, importCycleDiagnosticsText } from "@/i18n/catalog/import-cycle-diagnostics";
import { saveErrorToast } from "@/lib/saveErrorToast";

type DetailedAudit = Pick<DiagnosticsData, "reconciliation" | "containerAudit">;

/** The privileged per-container audit, for company admins only, checked for both of its sections. */
async function loadDetailedAudit(allowed: boolean, signal: AbortSignal): Promise<DetailedAudit> {
  if (!allowed) throw new Error(importCycleDiagnosticsText("import-cycle-diagnostics.adminAccessRequired"));
  const snapshot = captureCompanyReadSnapshot();
  const result = await apiGetFresh<DetailedAudit>(
    API.debug.importCycle.path,
    importCycleDiagnosticsText("import-cycle-diagnostics.detailedAuditCouldNot"),
    {
      signal,
    }
  );
  assertCompanyReadSnapshot(snapshot);
  if (!Array.isArray(result.containerAudit) || !Array.isArray(result.reconciliation?.buckets))
    throw new Error(importCycleDiagnosticsText("import-cycle-diagnostics.detailedAuditResponseIs"));
  return result;
}

export function useImportCycleDiagnosticsModel() {
  const { t } = useModuleTranslation(importCycleDiagnosticsCatalog);
  const { formatAmount } = useCurrencyContext();
  const { selectedCompany } = useCompany();
  const appMode = useAppMode();
  const modeApiRequest = getApiRequest(appMode);
  const { toast } = useToast();

  const { data, isLoading, error, refetch } = useQuery<ImportCycleData>({
    queryKey: ["/api/stats/import-cycle-balance", selectedCompany?.id, appMode],
    queryFn: () =>
      modeApiRequest("GET", "/api/stats/import-cycle-balance").then((r) => {
        if (!r.ok) throw new Error(importCycleDiagnosticsText("import-cycle-diagnostics.failedToLoadImport"));
        return r.json();
      }),
    enabled: !!selectedCompany,
  });

  const diagnosticsQuery = useQuery<DiagnosticsData>({
    queryKey: ["/api/stats/import-cycle-diagnostics", selectedCompany?.id, appMode],
    queryFn: () =>
      modeApiRequest("GET", "/api/stats/import-cycle-diagnostics").then((r) => {
        if (!r.ok) throw new Error(importCycleDiagnosticsText("import-cycle-diagnostics.failedToLoadDiagnostics"));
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
        if (!r.ok) throw new Error(importCycleDiagnosticsText("import-cycle-diagnostics.recalculateFailed"));
        return r.json();
      });
    },
    onSuccess: (data: { message?: string }) => {
      void queryClient.invalidateQueries({ queryKey: ["/api/stats/import-cycle-balance"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/stats/import-cycle-diagnostics"] });
      queryClient.removeQueries({ queryKey: [API.debug.importCycle.path] });
      toast({ title: t("import-cycle-diagnostics.recalculated"), description: data.message ?? "" });
    },
    onError: saveErrorToast(toast, { title: t("import-cycle-diagnostics.recalculationFailed") }),
  });

  return {
    formatAmount,
    data,
    isLoading,
    error,
    refetch,
    diagnosticsQuery,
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
