import type { MixPhase6LifecycleAudit } from "@/pages/factory/production-raw-stock/useMixIntegrityAuditState";
import { formatNumber, formatQuantity } from "@/lib/format";
import type { MixIntegrityAudits } from "./useMixIntegrityAudits";
import { MixIntegrityMonitorStatus } from "./MixIntegrityMonitorStatus";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

/** Monitor status and on-screen results of the read-only mix integrity audits. */
export function MixIntegrityAuditResults({ audits }: { audits: MixIntegrityAudits }) {
  const { t, tNode } = useModuleTranslation(factoryRawCatalog);
  const {
    canAuditHistoricalMixes,
    historicalAudit,
    phase4Audit,
    phase5Audit,
    phase6Audit,
    phase7Monitor,
    monitorRefreshError,
    isRefreshingMonitor,
    handleRefreshMonitor,
  } = audits;
  // Do not show previously loaded audit results if the active account is not a Developer.
  if (!canAuditHistoricalMixes) return null;
  return (
    <>
      {canAuditHistoricalMixes && (
        <MixIntegrityMonitorStatus
          handleRefreshMonitor={handleRefreshMonitor}
          isRefreshingMonitor={isRefreshingMonitor}
          monitorRefreshError={monitorRefreshError}
          phase7Monitor={phase7Monitor}
        />
      )}
      {phase6Audit && (
        <div className="mb-4 space-y-3 rounded-xl border border-border/70 p-4" data-testid="mix-phase6-audit-results">
          <Phase6CompletedMixSection phase6Audit={phase6Audit} />
          <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            <div>
              <p className="text-xs text-muted-foreground">{t("factory-raw.completedWithRemainingKg")}</p>
              <p className="font-mono font-bold">{phase6Audit.summary.completedWithRemainderBatches}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{t("factory-raw.totalRemainingKg")}</p>
              <p className="font-mono font-bold">{formatQuantity(phase6Audit.summary.completedRemainderKg)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{t("factory-raw.overConsumedBatches")}</p>
              <p className="font-mono font-bold">{phase6Audit.summary.overusedBatches}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{t("factory-raw.carryForwardIntegrityFlags")}</p>
              <p className="font-mono font-bold">{phase6Audit.summary.carryForwardExceptions}</p>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">{t("factory-raw.existingCompletedDiscrepancies")}</p>
          {phase6Audit.batches.filter(
            (row) => !row.deleted && row.issues.some((issue) => issue.severity !== "informational")
          ).length > 0 && (
            <div className="space-y-1 text-xs">
              <p className="font-semibold">{t("factory-raw.first12HistoricalQuantity")}</p>
              {phase6Audit.batches
                .filter((row) => !row.deleted && row.issues.some((issue) => issue.severity !== "informational"))
                .slice(0, 12)
                .map((row) => (
                  <p key={row.batchId} className="font-mono text-muted-foreground">
                    <span className="text-foreground">{row.batchCode}</span>{" "}
                    {tNode("factory-raw.totalKgUsedKg", {
                      totalKg: formatQuantity(Number(row.totalKg), 3),
                      usedKg: formatQuantity(Number(row.usedKg), 3),
                    })}{" "}
                    {row.issues.map((issue) => issue.code).join(", ")}
                  </p>
                ))}
            </div>
          )}
        </div>
      )}
      {phase5Audit && (
        <div className="mb-4 space-y-3 rounded-xl border border-border/70 p-4" data-testid="mix-phase5-audit-results">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold">{t("factory-raw.phase5ProductionBale")}</p>
            <span className="text-xs text-muted-foreground">
              {tNode("factory-raw.readOnly", { generatedAt: phase5Audit.generatedAt.slice(0, 10) })}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            <div>
              <p className="text-xs text-muted-foreground">{t("factory-raw.consumedMixesWithoutOutput")}</p>
              <p className="font-mono font-bold">{phase5Audit.summary.consumedMixesWithoutLineage}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{t("factory-raw.balesWithoutMixLink")}</p>
              <p className="font-mono font-bold">{formatQuantity(phase5Audit.summary.unlinkedBaleRows, 0)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{t("factory-raw.balesMarkedSold")}</p>
              <p className="font-mono font-bold">{formatQuantity(phase5Audit.summary.soldBales, 0)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{t("factory-raw.historicalRecostRuns")}</p>
              <p className="font-mono font-bold">{phase5Audit.summary.historicalBaleRecostRuns}</p>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            {tNode("factory-raw.directMixLinksThrough", {
              balesLinkedDirectlyToMix: phase5Audit.summary.balesLinkedDirectlyToMix,
              balesLinkedViaPressing: phase5Audit.summary.balesLinkedViaPressing,
              value: phase5Audit.summary.inventoryCutoverActive
                ? ` ${t("factory-raw.aPerpetualInventoryCutover")}`
                : ` ${t("factory-raw.noActivePerpetualInventory")}`,
            })}
          </p>
          {phase5Audit.summary.consumedMixesWithoutLineage > 0 && (
            <div className="space-y-1 text-xs">
              <p className="font-semibold">{t("factory-raw.historicalRecostBlockedPending")}</p>
              {phase5Audit.batches
                .filter((batch) => batch.classification === "NO_RECORDED_PRODUCTION_LINEAGE")
                .slice(0, 10)
                .map((batch) => (
                  <p key={batch.batchId} className="font-mono text-muted-foreground">
                    {tNode("factory-raw.kgUsedNoLinked", {
                      batchCode: batch.batchCode,
                      usedKg: formatQuantity(Number(batch.usedKg), 3),
                    })}
                  </p>
                ))}
              <p className="text-muted-foreground">{t("factory-raw.exportBaleGlCsv")}</p>
            </div>
          )}
        </div>
      )}
      {phase4Audit && (
        <div className="mb-4 space-y-3 rounded-xl border border-border/70 p-4" data-testid="mix-phase4-audit-results">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold">{t("factory-raw.phase4RawMaterial")}</p>
            <span className="text-xs text-muted-foreground">
              {tNode("factory-raw.readOnly", { generatedAt: phase4Audit.generatedAt.slice(0, 10) })}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            <div>
              <p className="text-xs text-muted-foreground">{t("factory-raw.receiptRowOverdraws")}</p>
              <p className="font-mono font-bold">{phase4Audit.summary.rawStockOverdrawRows}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{t("factory-raw.overdrawnKg")}</p>
              <p className="font-mono font-bold">{formatNumber(Number(phase4Audit.summary.totalRawRowOverdrawKg))}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{t("factory-raw.sourceOwnershipReviews")}</p>
              <p className="font-mono font-bold">{phase4Audit.summary.ownershipSourceExceptions}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{t("factory-raw.unclassifiedValuedAdds")}</p>
              <p className="font-mono font-bold">{phase4Audit.summary.unclassifiedValuedAdds}</p>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">{t("factory-raw.receiptRowNegativeBalances")}</p>
          {phase4Audit.rawStockExceptions.map((stock) => (
            <p className="text-xs text-muted-foreground" key={stock.rawStockId}>
              <span className="font-mono text-foreground">
                {stock.containerNumber ?? t("factory-raw.rawStock", { rawStockId: String(stock.rawStockId) })}
              </span>{" "}
              {tNode("factory-raw.excessKg", {
                excessUsedKg: formatNumber(Number(stock.excessUsedKg)),
                value:
                  stock.supplierCoverage === "POTENTIALLY_ADJUSTMENT_BACKED"
                    ? t("factory-raw.potentiallyAddBacked")
                    : t("factory-raw.supplierShortageReview"),
              })}
            </p>
          ))}
          <p className="text-xs text-muted-foreground">
            {tNode("factory-raw.batchesHaveOwnershipReferences", {
              ownershipAffectedBatches: phase4Audit.summary.ownershipAffectedBatches,
              value:
                phase4Audit.summary.unclassifiedNonUsdAdds > 0
                  ? ` ${t("factory-raw.valuedAddRequiresNon", { unclassifiedNonUsdAdds: String(phase4Audit.summary.unclassifiedNonUsdAdds) })}`
                  : "",
            })}
          </p>
        </div>
      )}
      {historicalAudit && (
        <div
          className="mb-4 space-y-3 rounded-xl border border-border/70 p-4"
          data-testid="mix-historical-audit-results"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold">{t("factory-raw.historicalReconciliationSnapsh")}</p>
            <span className="text-xs text-muted-foreground">
              {tNode("factory-raw.activeDeletedSavedSources", {
                activeBatches: historicalAudit.summary.activeBatches,
                deletedBatches: historicalAudit.summary.deletedBatches,
                sources: historicalAudit.summary.sources,
              })}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            <div>
              <p className="text-xs text-muted-foreground">{t("factory-raw.headerDiscrepancies")}</p>
              <p className="font-mono font-bold">{historicalAudit.summary.headerMismatchBatches}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{t("factory-raw.costArithmeticFlags")}</p>
              <p className="font-mono font-bold">{historicalAudit.summary.sourceLineMismatchBatches}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{t("factory-raw.sourceEvidenceReview")}</p>
              <p className="font-mono font-bold">{historicalAudit.summary.evidenceReviewBatches}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{t("factory-raw.currentRateDifferences")}</p>
              <p className="font-mono font-bold">{historicalAudit.summary.currentRateEstimateDifferenceBatches}</p>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">{t("factory-raw.currentSupplierRatesCan")}</p>
          {historicalAudit.batches.filter(
            (b) => !b.deleted && (b.classification === "ARITHMETIC_ERROR" || b.classification === "EVIDENCE_REVIEW")
          ).length > 0 && (
            <div className="space-y-1 text-xs">
              <p className="font-semibold">{t("factory-raw.batchesRequiringEvidenceOr")}</p>
              {historicalAudit.batches
                .filter(
                  (b) =>
                    !b.deleted && (b.classification === "ARITHMETIC_ERROR" || b.classification === "EVIDENCE_REVIEW")
                )
                .slice(0, 12)
                .map((b) => (
                  <p key={b.batchId} className="text-muted-foreground">
                    <span className="font-mono text-foreground">{b.batchCode}</span>
                    {" · "}
                    {[
                      ...new Set(
                        b.issues.filter((issue) => issue.severity !== "informational").map((issue) => issue.code)
                      ),
                    ].join(", ")}
                  </p>
                ))}
              <p className="text-muted-foreground">{t("factory-raw.allFlaggedRecordsIncluding")}</p>
            </div>
          )}
        </div>
      )}
    </>
  );
}

function Phase6CompletedMixSection({ phase6Audit }: { phase6Audit: MixPhase6LifecycleAudit }) {
  const { t, tNode } = useModuleTranslation(factoryRawCatalog);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm font-semibold">{t("factory-raw.phase6CompletedMix")}</p>
      <span className="text-xs text-muted-foreground">
        {tNode("factory-raw.readOnly", { generatedAt: phase6Audit.generatedAt.slice(0, 10) })}
      </span>
    </div>
  );
}
