import type { useToast } from "@/hooks/use-toast";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import {
  useMixIntegrityAuditState,
  type MixPhase4Audit,
  type MixPhase5Audit,
  type MixPhase6LifecycleAudit,
} from "./useMixIntegrityAuditState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog, factoryRawText } from "@/i18n/catalog/factory-raw";
export type {
  MixHistoricalAuditPreview,
  MixPhase4Audit,
  MixPhase5Audit,
  MixPhase6LifecycleAudit,
  MixPhase7MonitorStatus,
} from "./useMixIntegrityAuditState";

/** Downloads one audit as CSV; a failure is shown to the user and never thrown. */
async function downloadAuditCsv(toast: ReturnType<typeof useToast>["toast"], url: string, name: string) {
  try {
    await downloadFromUrl(url, { fileName: exportFileName(name, "csv") });
  } catch (error) {
    toast({
      title: factoryRawText("factory-raw.exportFailed"),
      description: error instanceof Error ? error.message : factoryRawText("factory-raw.pleaseTryAgain"),
      variant: "destructive",
    });
  }
}

/**
 * State and actions for the read-only Factory mix integrity audits (historical
 * valuation, raw-stock provenance, downstream cost, lifecycle and the nightly
 * monitor). Nothing here writes mix, stock or accounting data.
 */
export function useMixIntegrityAudits({
  canAuditHistoricalMixes,
  monitorCompanyId,
}: {
  canAuditHistoricalMixes: boolean;
  monitorCompanyId: number | null;
}) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  const mixIntegrityAuditState = useMixIntegrityAuditState(canAuditHistoricalMixes, monitorCompanyId);
  const {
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
  } = mixIntegrityAuditState;

  const handleDownloadHistoricalAudit = async (level: "batches" | "sources") => {
    setAuditExportLevel(level);
    await downloadAuditCsv(
      toast,
      "/api/factory/mix-batches?profile=historical-audit&format=csv&level=" + level,
      `factory mix historical ${level} audit`
    );
    setAuditExportLevel(null);
  };

  const handleRunProvenanceAudit = async () => {
    setIsAuditingProvenance(true);
    try {
      const res = await fetch("/api/factory/mix-batches?profile=raw-provenance-audit", {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!res.ok) throw new Error(t("factory-raw.unableToLoadThe"));
      setPhase4Audit((await res.json()) as MixPhase4Audit);
      toast({
        title: t("factory-raw.rawStockAndSupplier"),
        description: t("factory-raw.noInventoryPricingOr"),
      });
    } catch (error) {
      toast({
        title: t("factory-raw.provenanceAuditFailed"),
        description: error instanceof Error ? error.message : t("factory-raw.pleaseRetry"),
        variant: "destructive",
      });
    } finally {
      setIsAuditingProvenance(false);
    }
  };

  const handleDownloadProvenanceAudit = async (section: "stock" | "ownership" | "adjustments") => {
    setProvenanceExport(section);
    await downloadAuditCsv(
      toast,
      "/api/factory/mix-batches?profile=raw-provenance-audit&format=csv&section=" + section,
      `factory mix ${section} audit`
    );
    setProvenanceExport(null);
  };

  const handleRunDownstreamAudit = async () => {
    setIsAuditingDownstream(true);
    try {
      const response = await fetch("/api/factory/mix-batches?profile=downstream-audit", {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!response.ok) throw new Error(t("factory-raw.couldNotLoadProduction"));
      setPhase5Audit((await response.json()) as MixPhase5Audit);
      toast({
        title: t("factory-raw.baleGlAuditReady"),
        description: t("factory-raw.allMixesWereChecked"),
      });
    } catch (error) {
      toast({
        title: t("factory-raw.baleGlAuditFailed"),
        description: error instanceof Error ? error.message : t("factory-raw.pleaseRetry"),
        variant: "destructive",
      });
    } finally {
      setIsAuditingDownstream(false);
    }
  };

  const handleExportDownstreamAudit = async () => {
    setIsExportingDownstream(true);
    await downloadAuditCsv(
      toast,
      "/api/factory/mix-batches?profile=downstream-audit&format=csv",
      "factory mix downstream audit"
    );
    setIsExportingDownstream(false);
  };

  const handleRunLifecycleAudit = async () => {
    setIsAuditingLifecycle(true);
    try {
      const response = await fetch("/api/factory/mix-batches?profile=lifecycle-audit", {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!response.ok) throw new Error(t("factory-raw.cannotLoadTheUsed"));
      setPhase6Audit((await response.json()) as MixPhase6LifecycleAudit);
      toast({
        title: t("factory-raw.mixLifecycleAuditReady"),
        description: t("factory-raw.theFullActiveAnd"),
      });
    } catch (error) {
      toast({
        title: t("factory-raw.lifecycleAuditFailed"),
        description: error instanceof Error ? error.message : t("factory-raw.pleaseRetry"),
        variant: "destructive",
      });
    } finally {
      setIsAuditingLifecycle(false);
    }
  };

  const handleExportLifecycleAudit = async () => {
    setIsExportingLifecycle(true);
    await downloadAuditCsv(
      toast,
      "/api/factory/mix-batches?profile=lifecycle-audit&format=csv",
      "factory mix lifecycle audit"
    );
    setIsExportingLifecycle(false);
  };

  return {
    canAuditHistoricalMixes,
    monitorCompanyId,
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
    handleDownloadHistoricalAudit,
    handleRunProvenanceAudit,
    handleDownloadProvenanceAudit,
    handleRunDownstreamAudit,
    handleExportDownstreamAudit,
    handleRunLifecycleAudit,
    handleExportLifecycleAudit,
  };
}

export type MixIntegrityAudits = ReturnType<typeof useMixIntegrityAudits>;
