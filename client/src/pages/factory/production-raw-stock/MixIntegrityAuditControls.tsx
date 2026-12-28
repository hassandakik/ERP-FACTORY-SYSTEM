import { HistoricalCsvButtons } from "./HistoricalCsvButtons";
import { ProvenanceAuditSection } from "./ProvenanceAuditSection";
import { Button } from "@/components/ui/button";
import { Download, Loader2, ShieldCheck } from "lucide-react";
import type { MixIntegrityAudits } from "./useMixIntegrityAudits";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

/** Header actions that run and download the read-only mix integrity audits. */
export function MixIntegrityAuditControls({ audits }: { audits: MixIntegrityAudits }) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  const {
    canAuditHistoricalMixes,
    isAuditingMixes,
    auditExportLevel,
    isAuditingLifecycle,
    isExportingLifecycle,
    isAuditingDownstream,
    isExportingDownstream,
    isAuditingProvenance,
    provenanceExport,
    handleRunHistoricalAudit,
    handleDownloadHistoricalAudit,
    handleRunProvenanceAudit,
    handleDownloadProvenanceAudit,
    handleRunDownstreamAudit,
    handleExportDownstreamAudit,
    handleRunLifecycleAudit,
    handleExportLifecycleAudit,
  } = audits;
  return (
    <>
      {canAuditHistoricalMixes && (
        <div
          className="flex w-full flex-col gap-2 rounded-xl border border-border/70 bg-muted/20 p-3 sm:flex-row sm:items-center sm:justify-between"
          data-testid="mix-historical-audit-controls"
        >
          <div>
            <p className="text-sm font-semibold">{t("factory-raw.historicalMixCostIntegrity")}</p>
            <p className="text-xs text-muted-foreground">{t("factory-raw.readOnlyAuditOf")}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <RunHistoricalAuditButton
              isAuditingMixes={isAuditingMixes}
              handleRunHistoricalAudit={handleRunHistoricalAudit}
            />
            <HistoricalCsvButtons
              auditExportLevel={auditExportLevel}
              handleDownloadHistoricalAudit={handleDownloadHistoricalAudit}
            />
            <RunDownstreamAuditButton
              isAuditingDownstream={isAuditingDownstream}
              handleRunDownstreamAudit={handleRunDownstreamAudit}
            />
            <ExportDownstreamAuditButton
              isExportingDownstream={isExportingDownstream}
              handleExportDownstreamAudit={handleExportDownstreamAudit}
            />
            <RunLifecycleAuditButton
              isAuditingLifecycle={isAuditingLifecycle}
              handleRunLifecycleAudit={handleRunLifecycleAudit}
            />
            <ExportLifecycleAuditButton
              isExportingLifecycle={isExportingLifecycle}
              handleExportLifecycleAudit={handleExportLifecycleAudit}
            />
          </div>
        </div>
      )}

      {canAuditHistoricalMixes && (
        <ProvenanceAuditSection
          isAuditingProvenance={isAuditingProvenance}
          handleRunProvenanceAudit={handleRunProvenanceAudit}
          provenanceExport={provenanceExport}
          handleDownloadProvenanceAudit={handleDownloadProvenanceAudit}
        />
      )}
    </>
  );
}

function RunHistoricalAuditButton({
  isAuditingMixes,
  handleRunHistoricalAudit,
}: {
  isAuditingMixes: boolean;
  handleRunHistoricalAudit: () => Promise<void>;
}) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={isAuditingMixes}
      onClick={voidAsync(handleRunHistoricalAudit)}
      data-testid="button-run-mix-historical-audit"
      className="gap-2"
    >
      {isAuditingMixes ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
      {isAuditingMixes ? t("factory-raw.auditing") : t("factory-raw.auditAllBatches")}
    </Button>
  );
}

function RunDownstreamAuditButton({
  isAuditingDownstream,
  handleRunDownstreamAudit,
}: {
  isAuditingDownstream: boolean;
  handleRunDownstreamAudit: () => Promise<void>;
}) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={isAuditingDownstream}
      onClick={voidAsync(handleRunDownstreamAudit)}
      className="gap-2"
      data-testid="button-audit-mix-bale-gl"
    >
      {isAuditingDownstream ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
      {isAuditingDownstream ? t("factory-raw.auditing") : t("factory-raw.auditBaleGl")}
    </Button>
  );
}

function ExportDownstreamAuditButton({
  isExportingDownstream,
  handleExportDownstreamAudit,
}: {
  isExportingDownstream: boolean;
  handleExportDownstreamAudit: () => Promise<void>;
}) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={isExportingDownstream}
      onClick={voidAsync(handleExportDownstreamAudit)}
      className="gap-2"
      data-testid="button-export-mix-bale-gl-audit"
    >
      <Download className="h-4 w-4" /> {t("factory-raw.baleGlCsv")}
    </Button>
  );
}

function RunLifecycleAuditButton({
  isAuditingLifecycle,
  handleRunLifecycleAudit,
}: {
  isAuditingLifecycle: boolean;
  handleRunLifecycleAudit: () => Promise<void>;
}) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={isAuditingLifecycle}
      onClick={voidAsync(handleRunLifecycleAudit)}
      className="gap-2"
      data-testid="button-audit-mix-lifecycle"
    >
      {isAuditingLifecycle ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
      {isAuditingLifecycle ? t("factory-raw.auditing") : t("factory-raw.auditUsedKg")}
    </Button>
  );
}

function ExportLifecycleAuditButton({
  isExportingLifecycle,
  handleExportLifecycleAudit,
}: {
  isExportingLifecycle: boolean;
  handleExportLifecycleAudit: () => Promise<void>;
}) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={isExportingLifecycle}
      onClick={voidAsync(handleExportLifecycleAudit)}
      className="gap-2"
      data-testid="button-export-mix-lifecycle-audit"
    >
      <Download className="h-4 w-4" /> {t("factory-raw.lifecycleCsv")}
    </Button>
  );
}
