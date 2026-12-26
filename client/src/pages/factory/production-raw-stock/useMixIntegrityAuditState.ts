// Extracted from ./useMixIntegrityAudits.ts
import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { useToast } from "@/hooks/use-toast";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog, factoryRawText } from "@/i18n/catalog/factory-raw";

export interface MixHistoricalAuditPreview {
  generatedAt: string;
  readOnly: true;
  summary: {
    batches: number;
    activeBatches: number;
    deletedBatches: number;
    sources: number;
    headerMismatchBatches: number;
    sourceLineMismatchBatches: number;
    historicalZeroSourceBatches: number;
    inventoryOwnerReviewBatches: number;
    missingCurrentRateBatches: number;
    currentRateEstimateDifferenceBatches: number;
    overusedBatches: number;
    arithmeticErrorBatches: number;
    evidenceReviewBatches: number;
  };
  batches: Array<{
    batchId: number;
    batchCode: string;
    deleted: boolean;
    classification: string;
    issues: Array<{ code: string; severity: string; detail: string }>;
  }>;
}

export interface MixPhase4Audit {
  readOnly: true;
  generatedAt: string;
  summary: {
    rawStockRows: number;
    rawStockOverdrawRows: number;
    totalRawRowOverdrawKg: string;
    supplierOverdrawReviewCount: number;
    unbackedShortageSupplierCount: number;
    ownershipSourceExceptions: number;
    ownershipAffectedBatches: number;
    unclassifiedValuedAdds: number;
    unclassifiedNonUsdAdds: number;
    supplierOnlySourceRows: number;
  };
  rawStockExceptions: Array<{
    rawStockId: number;
    containerNumber: string | null;
    excessUsedKg: string;
    supplierCoverage: string;
  }>;
  ownershipExceptions: Array<{
    sourceId: number;
    batchCode: string;
    pricingSupplierId: number | null;
    recordedInventorySupplierId: number | null;
    currentContainerSupplierId: number | null;
  }>;
  adjustmentEvidence: Array<{
    adjustmentId: number;
    supplierName: string | null;
    date: string;
    kg: string;
    currency: string;
    classification: string;
  }>;
}

export interface MixPhase5Audit {
  readOnly: true;
  generatedAt: string;
  summary: {
    activeMixBatches: number;
    consumedMixesWithoutLineage: number;
    totalUsedMixKgWithoutLineage: string;
    activeBaleRows: number;
    unlinkedBaleRows: number;
    balesLinkedDirectlyToMix: number;
    balesLinkedViaPressing: number;
    soldBales: number;
    inStockBales: number;
    finishedGoodsSavedValueUsd: string;
    baleCostMismatchRows: number;
    orderLinkedBales: number;
    historicalBaleRecostRuns: number;
    inventoryCutoverActive: boolean;
  };
  batches: Array<{ batchId: number; batchCode: string; classification: string; usedKg: string }>;
}

export interface MixPhase6LifecycleAudit {
  generatedAt: string;
  readOnly: true;
  summary: {
    allBatches: number;
    activeBatches: number;
    completedWithRemainderBatches: number;
    completedRemainderKg: string;
    completedRemainderPotentialValueUsd: string;
    overusedBatches: number;
    overusedKg: string;
    carryForwardBatches: number;
    carryForwardExceptions: number;
    batchesWithDailyUsage: number;
  };
  batches: Array<{
    batchId: number;
    batchCode: string;
    status: string;
    deleted: boolean;
    totalKg: string;
    usedKg: string;
    remainingKg: string;
    classification: string;
    issues: Array<{ code: string; severity: string; detail: string }>;
  }>;
}

export interface MixPhase7MonitorStatus {
  companyId: number;
  initialized: boolean;
  lastSuccessAt: string | null;
  stale: boolean;
  summary: {
    critical: number;
    warning: number;
    review: number;
    total: number;
    suppressedCurrentRateDrift: boolean;
  } | null;
  unreadAlerts: number;
  monitoringEnabled: boolean;
  nextCheck: string;
  legacyBaselinePolicy: string;
}

export function useMixIntegrityAuditState(
  canAuditHistoricalMixes: {
    canAuditHistoricalMixes: boolean;
    monitorCompanyId: number | null;
  }["canAuditHistoricalMixes"],
  monitorCompanyId: {
    canAuditHistoricalMixes: boolean;
    monitorCompanyId: number | null;
  }["monitorCompanyId"]
) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  const { toast } = useToast();
  const [isAuditingMixes, setIsAuditingMixes] = useState(false);
  const [auditExportLevel, setAuditExportLevel] = useState<"batches" | "sources" | null>(null);
  const [historicalAudit, setHistoricalAudit] = useState<MixHistoricalAuditPreview | null>(null);
  const [phase4Audit, setPhase4Audit] = useState<MixPhase4Audit | null>(null);
  const [phase5Audit, setPhase5Audit] = useState<MixPhase5Audit | null>(null);
  const [phase6Audit, setPhase6Audit] = useState<MixPhase6LifecycleAudit | null>(null);
  const [phase7Monitor, setPhase7Monitor] = useState<MixPhase7MonitorStatus | null>(null);
  const [monitorRefreshError, setMonitorRefreshError] = useState<string | null>(null);
  const [isRefreshingMonitor, setIsRefreshingMonitor] = useState(false);
  const [isAuditingLifecycle, setIsAuditingLifecycle] = useState(false);
  const [isExportingLifecycle, setIsExportingLifecycle] = useState(false);
  const [isAuditingDownstream, setIsAuditingDownstream] = useState(false);
  const [isExportingDownstream, setIsExportingDownstream] = useState(false);
  const [isAuditingProvenance, setIsAuditingProvenance] = useState(false);
  const [provenanceExport, setProvenanceExport] = useState<"stock" | "ownership" | "adjustments" | null>(null);

  // The monitor is persisted by the scheduler, not re-run from this page.
  // Refreshing this small status never starts heavy reconciliation SQL.
  useEffect(() => {
    setPhase7Monitor(null);
    setMonitorRefreshError(null);
    if (!canAuditHistoricalMixes || !monitorCompanyId) return;
    let active = true;
    let inFlight = false;
    const refresh = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const response = await fetch("/api/factory/mix-batches?profile=integrity-monitor", {
          credentials: "same-origin",
          cache: "no-store",
        });
        if (!response.ok) throw new Error(factoryRawText("factory-raw.monitorStatusUnavailable"));
        const data = (await response.json()) as MixPhase7MonitorStatus;
        if (active) {
          setPhase7Monitor(data);
          setMonitorRefreshError(null);
        }
      } catch (error) {
        if (active)
          setMonitorRefreshError(
            error instanceof Error ? error.message : factoryRawText("factory-raw.monitorStatusUnavailable")
          );
      } finally {
        inFlight = false;
      }
    };
    void refresh();
    const interval = setInterval(() => {
      void refresh();
    }, 300_000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [canAuditHistoricalMixes, monitorCompanyId]);

  const handleRefreshMonitor = async () => {
    setIsRefreshingMonitor(true);
    try {
      const response = await fetch("/api/factory/mix-batches?profile=integrity-monitor", {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!response.ok) throw new Error(t("factory-raw.couldNotRetrieveFactory"));
      const data = (await response.json()) as MixPhase7MonitorStatus;
      if (data.companyId !== monitorCompanyId) throw new Error(t("factory-raw.companyChangedDuringMonitor"));
      setPhase7Monitor(data);
      setMonitorRefreshError(null);
    } catch (error) {
      const message = error instanceof Error ? error.message : t("factory-raw.pleaseRetry");
      setMonitorRefreshError(message);
      toast({ title: t("factory-raw.integrityStatusUnavailable"), description: message, variant: "destructive" });
    } finally {
      setIsRefreshingMonitor(false);
    }
  };

  const handleRunHistoricalAudit = createHandleRunHistoricalAudit({ setIsAuditingMixes, t, setHistoricalAudit, toast });
  return {
    toast,
    isAuditingMixes,
    setIsAuditingMixes,
    auditExportLevel,
    setAuditExportLevel,
    historicalAudit,
    setHistoricalAudit,
    phase4Audit,
    setPhase4Audit,
    phase5Audit,
    setPhase5Audit,
    phase6Audit,
    setPhase6Audit,
    phase7Monitor,
    setPhase7Monitor,
    monitorRefreshError,
    setMonitorRefreshError,
    isRefreshingMonitor,
    setIsRefreshingMonitor,
    isAuditingLifecycle,
    setIsAuditingLifecycle,
    isExportingLifecycle,
    setIsExportingLifecycle,
    isAuditingDownstream,
    setIsAuditingDownstream,
    isExportingDownstream,
    setIsExportingDownstream,
    isAuditingProvenance,
    setIsAuditingProvenance,
    provenanceExport,
    setProvenanceExport,
    handleRefreshMonitor,
    handleRunHistoricalAudit,
  };
}

function createHandleRunHistoricalAudit({
  setIsAuditingMixes,
  t,
  setHistoricalAudit,
  toast,
}: {
  setIsAuditingMixes: Dispatch<SetStateAction<boolean>>;
  t: typeof factoryRawText;
  setHistoricalAudit: Dispatch<SetStateAction<MixHistoricalAuditPreview | null>>;
  toast: ReturnType<typeof useToast>["toast"];
}) {
  return async () => {
    setIsAuditingMixes(true);
    try {
      const res = await fetch("/api/factory/mix-batches?profile=historical-audit&includeSources=false", {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!res.ok) throw new Error(t("factory-raw.couldNotLoadThe"));
      setHistoricalAudit((await res.json()) as MixHistoricalAuditPreview);
      toast({
        title: t("factory-raw.historicalAuditReady"),
        description: t("factory-raw.allActiveAndDeleted"),
      });
    } catch (error) {
      toast({
        title: t("factory-raw.historicalAuditFailed"),
        description: error instanceof Error ? error.message : t("factory-raw.pleaseTryAgain"),
        variant: "destructive",
      });
    } finally {
      setIsAuditingMixes(false);
    }
  };
}
