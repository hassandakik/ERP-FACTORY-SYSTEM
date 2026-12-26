// Extracted from ./ProductionTabPanelSection.tsx
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { FactoryMixBatch } from "@shared/schema";
import type { AuthMe } from "@shared/apiTypes";
import type { DailyProductionReportState } from "../useDailyProductionReport";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

export function useProductionTabPanelState({ report }: { report: DailyProductionReportState }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const {
    preset,
    setPreset,
    customFrom,
    setCustomFrom,
    customTo,
    setCustomTo,
    data,
    isLoading,
    presets,
    valuationMode,
  } = report;
  const [selectedMixBatchId, setSelectedMixBatchId] = useState<number | null>(null);
  const { data: selectedMixBatch, isError: selectedMixBatchError } = useQuery<FactoryMixBatch>({
    queryKey: [API.factory.mixBatches.path, selectedMixBatchId],
    queryFn: async () => {
      const res = await fetch(`/api/factory/mix-batches/${selectedMixBatchId}`, { credentials: "include" });
      if (!res.ok) throw new Error(t("factory-production.unableToLoadMix"));
      return res.json();
    },
    enabled: selectedMixBatchId !== null,
    staleTime: 30_000,
  });
  const { data: currentUser } = useQuery<AuthMe>({ queryKey: [API.auth.me.path] });
  const effectiveRole = currentUser?.currentRole ?? currentUser?.role ?? "";
  const isOwner = hasRolePermission(effectiveRole, "company.owner");
  const costsHidden = Boolean(data?.costsHidden);
  const showMoneySummary = !costsHidden && !isOwner;
  // Profit is calculated once on the backend from the period-scoped remaining
  // material value. Do not rebuild it from the Balance on Table card here.
  const productionProfitValue = data?.summary.profitValue ?? 0;
  const productionProfitMarginPct = data?.summary.profitMarginPct ?? 0;
  return {
    costsHidden,
    customFrom,
    customTo,
    data,
    isLoading,
    isOwner,
    preset,
    presets,
    productionProfitMarginPct,
    productionProfitValue,
    report,
    selectedMixBatch,
    selectedMixBatchError,
    selectedMixBatchId,
    setCustomFrom,
    setCustomTo,
    setPreset,
    setSelectedMixBatchId,
    showMoneySummary,
    valuationMode,
  };
}
