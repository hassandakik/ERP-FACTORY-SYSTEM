import { formatUsd } from "@/lib/moneyDisplay";
import { CheckCircle2, RefreshCw } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber } from "@/lib/format";

import { useRawStockOperationsPanelState, type RawStockOperationsPanelProps } from "./useRawStockOperationsPanelState";
import { RawStockOperationsPanelSection } from "./RawStockOperationsPanelSection";
import { RawStockFullAuditTab } from "./RawStockFullAuditTab";
import type { SourceMismatchRow } from "./types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog, factoryRawText } from "@/i18n/catalog/factory-raw";

/** Checkbox props that carry each control's accessible name with its disabled state. */
const selectAllSources = (disabled: boolean) => ({ disabled, "aria-label": factoryRawText("factory-raw.selectAll") });
const sourceCheckbox = (r: SourceMismatchRow) => ({
  disabled: !r.fixable && r.containerId != null,
  "aria-label": factoryRawText("factory-raw.select3", { batchCode: String(r.batchCode) }),
});

export function RawStockOperationsPanel(props: RawStockOperationsPanelProps) {
  const { t, tNode } = useModuleTranslation(factoryRawCatalog);
  const {
    activeTab,
    affectedBatches,
    allSelected,
    allSourceMismatchSelected,
    applyAllSafeMutation,
    applyMutation,
    auditLoading,
    autoApplyFxMutation,
    batchesLoading,
    expandedBatchSources,
    fixAllSourcesMutation,
    fixableSourceMismatches,
    fullAudit,
    fxUnresolvedRows,
    handleApply,
    handleApplyAllSafe,
    handleFixAllSources,
    handleFixPartialOffloads,
    handleFixSourceMismatches,
    hiddenHistoricalCount,
    includeCompletedBatches,
    isLoading,
    isPreviewError,
    manualRates,
    manualSourceMismatches,
    partialOffloadCandidates,
    previewErrorMsg,
    refetch,
    rows,
    selected,
    selectedIds,
    selectedZeroCostSources,
    setDetailBatchId,
    setManualRates,
    sourceMismatchFixMutation,
    sourceMismatchLoading,
    sourceMismatches,
    toggleAll,
    toggleAllSourceMismatches,
    toggleBatchSourcesExpanded,
    toggleOne,
    toggleSourceMismatch,
    unchangedCount,
    visibleChangedRows,
  } = useRawStockOperationsPanelState(props);

  return (
    <>
      {/* ── Tab: Container Cost Recalc ─────────────────────────────────────── */}
      {activeTab === "recalc" && (
        <RawStockOperationsPanelSection
          affectedBatches={affectedBatches}
          allSelected={allSelected}
          applyMutation={applyMutation}
          batchesLoading={batchesLoading}
          expandedBatchSources={expandedBatchSources}
          fxUnresolvedRows={fxUnresolvedRows}
          handleApply={handleApply}
          handleFixPartialOffloads={handleFixPartialOffloads}
          hiddenHistoricalCount={hiddenHistoricalCount}
          includeCompletedBatches={includeCompletedBatches}
          isLoading={isLoading}
          isPreviewError={isPreviewError}
          partialOffloadCandidates={partialOffloadCandidates}
          previewErrorMsg={previewErrorMsg}
          refetch={refetch}
          rows={rows}
          selected={selected}
          selectedIds={selectedIds}
          setDetailBatchId={setDetailBatchId}
          toggleAll={toggleAll}
          toggleBatchSourcesExpanded={toggleBatchSourcesExpanded}
          toggleOne={toggleOne}
          unchangedCount={unchangedCount}
          visibleChangedRows={visibleChangedRows}
        />
      )}

      {/* ── Tab: Source Cost Mismatches ────────────────────────────────────── */}
      {activeTab === "sources" && (
        <div className="space-y-3">
          <SourceMismatchIntro />
          {sourceMismatchLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : (sourceMismatches || []).length === 0 ? (
            <div className="text-xs text-muted-foreground py-6 text-center border rounded-md bg-card">
              {t("factory-raw.noSourceCostMismatches")}
            </div>
          ) : (
            <>
              <div className="border rounded-md overflow-hidden bg-card shadow-xs">
                <Table mobileLayout="cards">
                  <TableHeader className="bg-muted">
                    <TableRow>
                      <TableHead className="w-10">
                        <Checkbox
                          checked={allSourceMismatchSelected}
                          onCheckedChange={toggleAllSourceMismatches}
                          {...selectAllSources(fixableSourceMismatches.length === 0)}
                        />
                      </TableHead>
                      <TableHead>{t("factory-raw.batch")}</TableHead>
                      <TableHead>{t("factory-raw.source")}</TableHead>
                      <TableHead className="text-end">{t("factory-raw.weightKg")}</TableHead>
                      <TableHead className="text-end">{t("factory-raw.currentKgUsd")}</TableHead>
                      <TableHead className="text-end">{t("factory-raw.correctedKgUsd")}</TableHead>
                      <TableHead>{t("factory-raw.status")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(sourceMismatches || []).map((r) => (
                      <TableRow key={r.sourceId}>
                        <TableCell>
                          <Checkbox
                            checked={selectedZeroCostSources.has(r.sourceId)}
                            onCheckedChange={() => toggleSourceMismatch(r.sourceId)}
                            {...sourceCheckbox(r)}
                          />
                        </TableCell>
                        <TableCell
                          className="font-mono text-xs cursor-pointer hover:underline"
                          onClick={() => setDetailBatchId(r.batchId)}
                        >
                          {r.batchCode}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {r.containerNumber
                            ? t("factory-raw.container2", { containerNumber: String(r.containerNumber) })
                            : r.supplierName
                              ? t("factory-raw.supplier2", { supplierName: String(r.supplierName) })
                              : "—"}
                        </TableCell>
                        <TableCell className="text-end font-mono text-xs text-muted-foreground">
                          {formatNumber(r.weightKg)}
                        </TableCell>
                        <TableCell className="text-end font-mono text-xs text-muted-foreground">
                          {formatUsd(r.oldCostPerKgUsd ?? 0, 6)}
                        </TableCell>
                        <TableCell className="text-end font-mono text-xs font-medium">
                          {r.fixable ? (
                            `${(r.newCostPerKgUsd ?? 0).toFixed(6)}`
                          ) : r.containerId == null ? (
                            <input
                              type="number"
                              step="0.000001"
                              placeholder={t("factory-raw.enterKgUsd")}
                              aria-label={t("factory-raw.enterKgUsd2", { batchCode: String(r.batchCode) })}
                              className="w-28 text-end text-xs border rounded-sm px-1.5 py-0.5 bg-background"
                              value={manualRates[r.sourceId] || ""}
                              onChange={(e) => setManualRates((prev) => ({ ...prev, [r.sourceId]: e.target.value }))}
                            />
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell className="text-xs" title={r.reason}>
                          {r.fixable ? (
                            <Badge variant="success">{t("factory-raw.ready")}</Badge>
                          ) : r.containerId == null ? (
                            <Badge variant="warning">{t("factory-raw.needsManualRate")}</Badge>
                          ) : (
                            <Badge variant="outline" className="text-muted-foreground">
                              {t("factory-raw.unresolved")}
                            </Badge>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                  {tNode("factory-raw.fixableAutomaticallyNeedA", {
                    count: fixableSourceMismatches.length,
                    count2: manualSourceMismatches.length,
                  })}
                </p>
                <div className="flex items-center gap-2">
                  {fixableSourceMismatches.length > 0 && (
                    <FixAllFixableMismatchesButton
                      sourceMismatchFixMutation={sourceMismatchFixMutation}
                      handleFixAllSources={handleFixAllSources}
                      fixableSourceMismatches={fixableSourceMismatches}
                    />
                  )}
                  <Button
                    size="sm"
                    disabled={
                      selectedZeroCostSources.size === 0 ||
                      sourceMismatchFixMutation.isPending ||
                      fixAllSourcesMutation.isPending
                    }
                    onClick={handleFixSourceMismatches}
                  >
                    <CheckCircle2 className="h-4 w-4 me-1.5" />
                    {tNode("factory-raw.fixSelected", { size: selectedZeroCostSources.size })}
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ── Tab: Full Audit ────────────────────────────────────────────────── */}
      {activeTab === "audit" && (
        <RawStockFullAuditTab
          auditLoading={auditLoading}
          fullAudit={fullAudit}
          applyAllSafeMutation={applyAllSafeMutation}
          handleApplyAllSafe={handleApplyAllSafe}
          autoApplyFxMutation={autoApplyFxMutation}
        />
      )}
    </>
  );
}

function FixAllFixableMismatchesButton({
  sourceMismatchFixMutation,
  handleFixAllSources,
  fixableSourceMismatches,
}: {
  sourceMismatchFixMutation: ReturnType<typeof useRawStockOperationsPanelState>["sourceMismatchFixMutation"];
  handleFixAllSources: ReturnType<typeof useRawStockOperationsPanelState>["handleFixAllSources"];
  fixableSourceMismatches: ReturnType<typeof useRawStockOperationsPanelState>["fixableSourceMismatches"];
}) {
  const { t, tNode } = useModuleTranslation(factoryRawCatalog);
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={sourceMismatchFixMutation.isPending}
      onClick={handleFixAllSources}
      title={t("factory-raw.fixAllFixableMismatches")}
    >
      <RefreshCw className="h-4 w-4 me-1.5" />
      {tNode("factory-raw.fixAll", { count: fixableSourceMismatches.length })}
    </Button>
  );
}

function SourceMismatchIntro() {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <div>
      <h2 className="text-sm font-semibold leading-tight">{t("factory-raw.mixBatchSourceCost")}</h2>
      <p className="text-xs text-muted-foreground leading-tight">{t("factory-raw.sourcesWhoseRecordedCost")}</p>
    </div>
  );
}
