// Extracted from ./HistoricalReplaySafetyPanel.tsx
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { inventoryRepairCatalog } from "@/i18n/catalog/inventory-repair";

interface SupplierImpact {
  supplierId: number;
  supplierName: string;
  authoritativeRemainingKg: number;
  replayRemainingKg: number;
  currentStoredRate: number;
  endingExpectedRate: number;
  currentValue: number;
  projectedValue: number;
  valueDifference: number;
}

interface GateDetails {
  unresolvedInventorySupplierSources: number;
  unclassifiedValuedAdjustments: number;
  unresolvedFx: number;
  missingDates: number;
  quantityTimelineMismatches: number;
  ambiguousEventOrdering: number;
  incompleteMixedBatchSupplierScopes: number;
  missingSupplierTimelines: number;
  blockedBatches: number;
  scanCoverageError: boolean;
}

interface FinancialImpact {
  currentRawMaterialAsset: number;
  projectedRawMaterialAsset: number;
  rawMaterialDifference: number;
  currentNetPosition: number | null;
  projectedNetPosition: number | null;
  otherLedgerEffect: number;
  completedBatchesAffected: number;
  availableBalesAffected: number;
  finalizedBalesExcluded: number;
  supplierImpacts: SupplierImpact[];
  allSafetyGatesPassed: boolean;
  safetyGateDetails: GateDetails;
}

interface UnclassifiedAdjustment {
  adjustmentId: number;
  supplierId: number;
  supplierName: string;
  date: string;
  kg: number;
  costPerKg: number;
  currencyCode: string;
  reference: string | null;
  notes: string | null;
}

interface MissingSupplierTimeline {
  supplierId: number;
  supplierName: string;
  hasRawStock: boolean;
  hasAdjustment: boolean;
  hasOwnedSource: boolean;
}

interface HistoricalReplayPreview {
  financialImpact?: FinancialImpact;
  unclassifiedAdjustmentRows?: UnclassifiedAdjustment[];
  missingSupplierTimelineRows?: MissingSupplierTimeline[];
  blockedBatches?: Array<{ batchId: number; batchCode: string; reasons: string[] }>;
}

const PREVIEW_KEY = ["/api/factory/raw-stock/recalc/historical-replay"] as const;

export function useHistoricalReplayPreview() {
  const { t } = useModuleTranslation(inventoryRepairCatalog);
  const { toast } = useToast();
  const [basisEvidenceByAdjustment, setBasisEvidenceByAdjustment] = useState<Record<number, string>>({});
  const previewQuery = useQuery<HistoricalReplayPreview>({
    queryKey: PREVIEW_KEY,
    queryFn: async () => {
      const response = await fetch(PREVIEW_KEY[0], { credentials: "same-origin" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || "Failed to load Historical Replay preview");
      return payload;
    },
    retry: false,
  });

  const classifyMutation = useMutation({
    mutationFn: async ({
      adjustmentId,
      valuationBasis,
      basisEvidence,
    }: {
      adjustmentId: number;
      valuationBasis: "QUANTITY_ONLY" | "VALUED_TRANSFER" | "OPENING_BALANCE";
      basisEvidence: string;
    }) => {
      const response = await fetch(
        `/api/factory/raw-stock/recalc/historical-replay/adjustments/${adjustmentId}/valuation-basis`,
        {
          method: "PATCH",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ valuationBasis, basisEvidence }),
        }
      );
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || "Failed to classify adjustment");
      return payload;
    },
    onSuccess: (_response, variables) => {
      setBasisEvidenceByAdjustment((previous) => {
        const next = { ...previous };
        delete next[variables.adjustmentId];
        return next;
      });
      void queryClient.invalidateQueries({ queryKey: PREVIEW_KEY });
      toast({
        title: t("inventory-repair.adjustmentClassified"),
        description: t("inventory-repair.historicalReplayRecalculating"),
      });
    },
    onError: (error: Error) => {
      toast({ title: t("inventory-repair.classificationFailed"), description: error.message, variant: "destructive" });
    },
  });
  return { basisEvidenceByAdjustment, setBasisEvidenceByAdjustment, previewQuery, classifyMutation };
}
