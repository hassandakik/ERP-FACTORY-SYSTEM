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
            <BatchCsvButton
              auditExportLevel={auditExportLevel}
              handleDownloadHistoricalAudit={handleDownloadHistoricalAudit}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={auditExportLevel !== null}
              onClick={voidAsync(() => handleDownloadHistoricalAudit("sources"))}
              className="gap-2"
              data-testid="button-download-mix-source-audit"
            >
              <Download className="h-4 w-4" /> {t("factory-raw.sourceCsv")}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isAuditingDownstream}
              onClick={voidAsync(handleRunDownstreamAudit)}
              className="gap-2"
              data-testid="button-audit-mix-bale-gl"
            >
              {isAuditingDownstream ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ShieldCheck className="h-4 w-4" />
              )}
              {isAuditingDownstream ? t("factory-raw.auditing") : t("factory-raw.auditBaleGl")}
            </Button>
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
          </div>
        </div>
      )}

      {canAuditHistoricalMixes && (
        <div
          className="flex w-full flex-col gap-2 rounded-xl border border-border/70 bg-muted/20 p-3 sm:flex-row sm:items-center sm:justify-between"
          data-testid="mix-phase4-audit-controls"
        >
          <div>
            <p className="text-sm font-semibold">{t("factory-raw.rawStockSupplierProvenance")}</p>
            <p className="text-xs text-muted-foreground">{t("factory-raw.checksContainerOwnershipAdjust")}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isAuditingProvenance}
              onClick={voidAsync(handleRunProvenanceAudit)}
              data-testid="button-audit-mix-raw-provenance"
            >
              {isAuditingProvenance ? (
                <Loader2 className="me-2 h-4 w-4 animate-spin" />
              ) : (
                <ShieldCheck className="me-2 h-4 w-4" />
              )}
              {isAuditingProvenance ? t("factory-raw.auditing") : t("factory-raw.auditRawStock")}
            </Button>
            {(["stock", "ownership", "adjustments"] as const).map((section) => (
              <Button
                key={section}
                type="button"
                variant="outline"
                size="sm"
                disabled={provenanceExport !== null}
                onClick={voidAsync(() => handleDownloadProvenanceAudit(section))}
                data-testid={`button-export-mix-${section}-audit`}
              >
                <Download className="me-1 h-4 w-4" />{" "}
                {section === "stock"
                  ? t("factory-raw.stockCsv")
                  : section === "ownership"
                    ? t("factory-raw.ownerCsv")
                    : t("factory-raw.adjustmentsCsv")}
              </Button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

function BatchCsvButton({
  auditExportLevel,
  handleDownloadHistoricalAudit,
}: {
  auditExportLevel: "batches" | "sources" | null;
  handleDownloadHistoricalAudit: (level: "batches" | "sources") => Promise<void>;
}) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={auditExportLevel !== null}
      onClick={voidAsync(() => handleDownloadHistoricalAudit("batches"))}
      className="gap-2"
      data-testid="button-download-mix-batch-audit"
    >
      <Download className="h-4 w-4" /> {t("factory-raw.batchCsv")}
    </Button>
  );
}
