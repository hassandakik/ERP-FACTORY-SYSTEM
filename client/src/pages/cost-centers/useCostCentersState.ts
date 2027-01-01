import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useCenterActivity } from "./useCenterActivity";
import { searchAny } from "@shared/searchNormalization";
// Extracted from ./CostCenters.tsx
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { useAppMode } from "@/contexts/AppModeContext";
import { useLocation } from "wouter";
import type { CostCenter, CostCenterCatalog, CostCenterBalance } from "@/api/costCentersApi";
import { readCostCenterApi, writeCostCenterApi } from "@/api/costCentersApi";
import { detailsSchema, emptyForm, detailsFrom, errorMessage, sortCenters, type Form } from "./CostCentersHelpers";
import { costCentersText as t } from "@/i18n/catalog/cost-centers";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { useSaveAction } from "@/hooks/use-save-action";

export function useCostCentersState() {
  const { selectedCompany } = useCompany();
  const isFactory = useAppMode() === "factory";
  const baseUrl = isFactory ? "/api/factory/cost-centers" : "/api/cost-centers";
  const [, navigate] = useLocation();
  const companyId = selectedCompany?.id;
  const role = selectedCompany?.role || "";
  const canWrite = hasRolePermission(role, "company.privileged");
  const key = [baseUrl, companyId];
  const [includeArchived, setIncludeArchived] = useState(false);
  const [filter, setFilter] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [activityFrom, setActivityFrom] = useState("");
  const [activityTo, setActivityTo] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const form = useFormDialogForm(detailsSchema, emptyForm);
  const { data, isLoading, isError, error, refetch } = useQuery<CostCenterCatalog>({
    queryKey: [...key, includeArchived],
    queryFn: () => readCostCenterApi<CostCenterCatalog>(baseUrl + (includeArchived ? "?includeArchived=true" : "")),
    enabled: !!companyId,
    staleTime: 30000,
  });
  const centers = useMemo(() => data?.costCenters ?? [], [data]);
  const rows = useMemo(
    () => sortCenters(centers).filter(({ center }) => searchAny(filter, center.name, center.code, center.description)),
    [centers, filter]
  );
  const selected = centers.find((c) => c.id === selectedId) || null;
  const { data: balance, isLoading: loadingBalance } = useQuery<CostCenterBalance>({
    queryKey: [baseUrl, companyId, selectedId, "balance"],
    queryFn: () => readCostCenterApi<CostCenterBalance>(baseUrl + "/" + selectedId + "/balance"),
    enabled: !!companyId && !!selectedId,
  });
  const centerActivity = useCenterActivity({ baseUrl, companyId, selectedId, activityFrom, activityTo });
  const save = useSaveAction({
    mutationFn: (details: Form) => {
      const body = {
        code: details.code.trim(),
        name: details.name.trim(),
        description: details.description.trim() || null,
        parentId: details.parentId === "root" ? null : Number(details.parentId),
      };
      return editingId == null
        ? writeCostCenterApi("POST", baseUrl, body)
        : writeCostCenterApi("PATCH", baseUrl + "/" + editingId, body);
    },
    invalidate: [[baseUrl, companyId]],
    success: () => (editingId == null ? t("cost-centers.costCenterCreated") : t("cost-centers.costCenterUpdated")),
    onSaved: () => setDialogOpen(false),
    errorTitle: t("cost-centers.couldNotSaveCost"),
    errorText: errorMessage,
  });
  const archive = useSaveAction({
    mutationFn: (id: number) => writeCostCenterApi("POST", baseUrl + "/" + id + "/archive", {}),
    invalidate: [[baseUrl, companyId]],
    waitForRefresh: true,
    success: { title: t("cost-centers.costCenterArchived"), description: t("cost-centers.historical") },
    onSaved: () => setSelectedId(null),
    errorTitle: t("cost-centers.couldNotArchiveCost"),
    errorText: errorMessage,
  });
  function edit(center?: CostCenter) {
    setEditingId(center?.id || null);
    form.reset(center ? detailsFrom(center) : emptyForm);
    setDialogOpen(true);
  }
  return {
    isFactory,
    baseUrl,
    navigate,
    canWrite,
    setIncludeArchived,
    includeArchived,
    filter,
    setFilter,
    selectedId,
    setSelectedId,
    editingId,
    ...centerActivity,
    activityFrom,
    setActivityFrom,
    activityTo,
    setActivityTo,
    dialogOpen,
    setDialogOpen,
    form,
    refetch,
    isError,
    error,
    isLoading,
    centers,
    rows,
    selected,
    balance,
    loadingBalance,
    save,
    archive,
    edit,
  };
}
