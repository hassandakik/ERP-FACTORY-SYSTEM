import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import {
  useMixIntegrityAuditState,
  type MixPhase4Audit,
  type MixPhase5Audit,
  type MixPhase6LifecycleAudit,
} from "./useMixIntegrityAuditState";
export type {
  MixHistoricalAuditPreview,
  MixPhase4Audit,
  MixPhase5Audit,
  MixPhase6LifecycleAudit,
  MixPhase7MonitorStatus,
} from "./useMixIntegrityAuditState";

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
    try {
      await downloadFromUrl("/api/factory/mix-batches?profile=historical-audit&format=csv&level=" + level, {
        fileName: exportFileName("factory mix historical " + level + " audit", "csv"),
      });
    } catch (error) {
      toast({
        title: "Export failed",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setAuditExportLevel(null);
    }
  };

  const handleRunProvenanceAudit = async () => {
    setIsAuditingProvenance(true);
    try {
      const res = await fetch("/api/factory/mix-batches?profile=raw-provenance-audit", {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!res.ok) throw new Error("Unable to load the raw-material provenance report.");
      setPhase4Audit((await res.json()) as MixPhase4Audit);
      toast({
        title: "Raw stock and supplier audit ready",
        description: "No inventory, pricing or accounting values were changed.",
      });
    } catch (error) {
      toast({
        title: "Provenance audit failed",
        description: error instanceof Error ? error.message : "Please retry.",
        variant: "destructive",
      });
    } finally {
      setIsAuditingProvenance(false);
    }
  };

  const handleDownloadProvenanceAudit = async (section: "stock" | "ownership" | "adjustments") => {
    setProvenanceExport(section);
    try {
      await downloadFromUrl("/api/factory/mix-batches?profile=raw-provenance-audit&format=csv&section=" + section, {
        fileName: exportFileName("factory mix " + section + " audit", "csv"),
      });
    } catch (error) {
      toast({
        title: "Export failed",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setProvenanceExport(null);
    }
  };

  const handleRunDownstreamAudit = async () => {
    setIsAuditingDownstream(true);
    try {
      const response = await fetch("/api/factory/mix-batches?profile=downstream-audit", {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!response.ok) throw new Error("Could not load production/bale/GL reconciliation.");
      setPhase5Audit((await response.json()) as MixPhase5Audit);
      toast({
        title: "Bale & GL audit ready",
        description: "All mixes were checked without changing costs, sales or accounting.",
      });
    } catch (error) {
      toast({
        title: "Bale & GL audit failed",
        description: error instanceof Error ? error.message : "Please retry.",
        variant: "destructive",
      });
    } finally {
      setIsAuditingDownstream(false);
    }
  };

  const handleExportDownstreamAudit = async () => {
    setIsExportingDownstream(true);
    try {
      await downloadFromUrl("/api/factory/mix-batches?profile=downstream-audit&format=csv", {
        fileName: exportFileName("factory mix downstream audit", "csv"),
      });
    } catch (error) {
      toast({
        title: "Export failed",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsExportingDownstream(false);
    }
  };

  const handleRunLifecycleAudit = async () => {
    setIsAuditingLifecycle(true);
    try {
      const response = await fetch("/api/factory/mix-batches?profile=lifecycle-audit", {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!response.ok) throw new Error("Cannot load the used-kg and carry-forward reconciliation.");
      setPhase6Audit((await response.json()) as MixPhase6LifecycleAudit);
      toast({
        title: "Mix lifecycle audit ready",
        description: "The full active and deleted batch history was inspected without changing quantities.",
      });
    } catch (error) {
      toast({
        title: "Lifecycle audit failed",
        description: error instanceof Error ? error.message : "Please retry.",
        variant: "destructive",
      });
    } finally {
      setIsAuditingLifecycle(false);
    }
  };

  const handleExportLifecycleAudit = async () => {
    setIsExportingLifecycle(true);
    try {
      await downloadFromUrl("/api/factory/mix-batches?profile=lifecycle-audit&format=csv", {
        fileName: exportFileName("factory mix lifecycle audit", "csv"),
      });
    } catch (error) {
      toast({
        title: "Export failed",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsExportingLifecycle(false);
    }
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
