// Extracted from ./MixBatchList.tsx to keep that module under the source-size cap.
import { useMemo } from "react";
import { MixIntegrityAuditResults } from "./MixIntegrityAuditResults";
import { formatNumber, formatQuantity } from "@/lib/formatNumber";
import { recordedMixBatchCost, summarizeRecordedMixBatches } from "@/lib/recordedMixBatchCost";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/page-state";
import { Card, CardContent } from "@/components/ui/card";
import { Layers } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import type { MixBatchListProps } from "./MixBatchListTypes";
import { MixBatchListHeader } from "./MixBatchListHeader";
import { MixBatchMobileActions } from "./MixBatchMobileActions";
import { MixBatchRowActions } from "./MixBatchRowActions";
import { useMixBatchListExport } from "./useMixBatchListExport";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { mixBatchColumns } from "./mixBatchColumns";
import { renderButtonToggleShowAllBatchesMobile, renderTableHeader } from "./mobileBatchToggle";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

export function MixBatchList({
  mixBatches,
  isLoading,
  onEdit,
  onDelete,
  onViewDetail,
  onSendWhatsApp,
  isSendingWhatsApp,
  mixBatchDate,
  setMixBatchDate,
  mixBatchesByDate,
  mixBatchPrintRef,
  reportCategories,
  reportSuppliers,
  reportAllocations,
  reportLoading,
  formatDisplayDate,
}: MixBatchListProps) {
  const { t, tNode } = useModuleTranslation(factoryRawCatalog);
  const mixBatchListExport = useMixBatchListExport(mixBatches);
  const {
    recordChanges,
    recordChangeReason,
    showAllMixBatches,
    setShowAllMixBatches,
    isExportingExcel,
    exportPeriod,
    setExportPeriod,
    exportMonth,
    setExportMonth,
    audits,
    handleExportExcel,
  } = mixBatchListExport;

  const BATCH_PREVIEW_COUNT = 15;

  const companyId = useOptionalCompany()?.selectedCompany?.id;
  const columnRules = useToolbarColumnRules(
    mixBatches,
    mixBatchColumns,
    `factory-mix-batches:${companyId ?? "none"}`,
    "factory-mix-batches",
    t("factory-raw.mixBatches")
  );
  // Rules run before the preview cut, so "Show all" counts the matching batches.
  const matchingBatches = columnRules.filteredRows;
  const visibleMixBatches = useMemo(
    () => (showAllMixBatches ? matchingBatches : matchingBatches.slice(0, BATCH_PREVIEW_COUNT)),
    [matchingBatches, showAllMixBatches]
  );

  const { totalWeightKg: sumTotal, costPerKg: blendedCost } = summarizeRecordedMixBatches(mixBatches);
  const sumUsed = mixBatches.reduce((sum, batch) => sum + (parseFloat(batch.usedKg) || 0), 0);
  const sumRemaining = mixBatches.reduce((sum, batch) => sum + (parseFloat(batch.remainingKg) || 0), 0);

  return (
    <Card
      className="min-w-0 overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm"
      data-testid="mix-batch-list"
    >
      <MixBatchListHeader
        mixBatchDate={mixBatchDate}
        setMixBatchDate={setMixBatchDate}
        onSendWhatsApp={onSendWhatsApp}
        isSendingWhatsApp={isSendingWhatsApp}
        reportLoading={reportLoading}
        reportAllocations={reportAllocations}
        mixBatchesByDate={mixBatchesByDate}
        exportPeriod={exportPeriod}
        setExportPeriod={setExportPeriod}
        exportMonth={exportMonth}
        setExportMonth={setExportMonth}
        handleExportExcel={handleExportExcel}
        isLoading={isLoading}
        isExportingExcel={isExportingExcel}
        mixBatches={mixBatches}
        audits={audits}
        mixBatchPrintRef={mixBatchPrintRef}
        reportCategories={reportCategories}
        reportSuppliers={reportSuppliers}
      />

      <CardContent className="min-w-0 p-4 sm:p-5">
        <MixIntegrityAuditResults audits={audits} />
        {isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : mixBatches.length > 0 ? (
          <>
            {columnRules.controls}
            {columnRules.noMatches && (
              <p className="py-6 text-center text-sm text-muted-foreground">{t("factory-raw.noBatchesMatchThe")}</p>
            )}
            <div className="space-y-3 md:hidden phone-land:block" data-testid="mix-batch-mobile-list">
              <div className="grid grid-cols-2 gap-2 rounded-xl border border-border/60 bg-muted/25 p-3">
                <div>
                  <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
                    {t("factory-raw.totalWeight")}
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-bold" data-testid="text-mix-mobile-summary-total">
                    {tNode("factory-raw.kg3", { sumTotal: formatQuantity(sumTotal) })}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
                    {t("factory-raw.blendedCost")}
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-bold" data-testid="text-mix-mobile-summary-cost">
                    ${blendedCost.toFixed(4)}/kg
                  </div>
                </div>
                <div>
                  <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
                    {t("factory-raw.used")}
                  </div>
                  <div className="mt-0.5 font-mono text-xs font-medium">
                    {tNode("factory-raw.kg4", { sumUsed: formatQuantity(sumUsed) })}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
                    {t("factory-raw.remaining")}
                  </div>
                  <div className="mt-0.5 font-mono text-xs font-medium">
                    {tNode("factory-raw.kg5", { sumRemaining: formatQuantity(sumRemaining) })}
                  </div>
                </div>
              </div>

              {visibleMixBatches.map((batch) => {
                const total = parseFloat(batch.totalWeightKg) || 0;
                const used = parseFloat(batch.usedKg) || 0;
                const remaining = parseFloat(batch.remainingKg) || 0;
                const cost = recordedMixBatchCost(batch).costPerKg;
                return (
                  <div
                    key={`mobile-${batch.id}`}
                    className="rounded-2xl border border-border/70 bg-card p-3 shadow-sm"
                    data-testid={`card-mix-batch-mobile-${batch.id}`}
                  >
                    <MixBatchMobileActions
                      onViewDetail={onViewDetail}
                      batch={batch}
                      formatDisplayDate={formatDisplayDate}
                      onEdit={onEdit}
                      recordChanges={recordChanges}
                      recordChangeReason={recordChangeReason}
                      onDelete={onDelete}
                    />
                    <TotalSection total={total} cost={cost} used={used} remaining={remaining} />
                  </div>
                );
              })}

              {matchingBatches.length > BATCH_PREVIEW_COUNT &&
                renderButtonToggleShowAllBatchesMobile(
                  setShowAllMixBatches,
                  showAllMixBatches,
                  matchingBatches,
                  BATCH_PREVIEW_COUNT
                )}
            </div>

            <div className="hidden overflow-x-auto rounded-xl border border-border/70 md:block phone-land:hidden">
              <Table mobileLayout="cards">
                {renderTableHeader()}
                <TableBody>
                  {visibleMixBatches.map((batch) => {
                    const total = parseFloat(batch.totalWeightKg) || 0;
                    return (
                      <TableRow
                        key={batch.id}
                        className="even:bg-muted/15 transition-colors hover:bg-blue-50/50 dark:hover:bg-blue-400/5"
                        data-testid={`row-mix-batch-${batch.id}`}
                      >
                        <TableCell
                          className="font-mono font-medium text-sm cursor-pointer hover:underline text-primary"
                          onClick={() => onViewDetail(batch)}
                          data-testid={`link-mix-batch-detail-${batch.id}`}
                        >
                          {batch.batchCode}
                        </TableCell>
                        <TableCell
                          className="text-sm cursor-pointer hover:underline"
                          onClick={() => onViewDetail(batch)}
                        >
                          {batch.name || <span className="text-muted-foreground">—</span>}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {batch.batchDate ? formatDisplayDate(batch.batchDate) : formatDisplayDate(batch.createdAt)}
                        </TableCell>
                        <TableCell className="text-end font-mono text-sm">{formatNumber(total)}</TableCell>
                        <TableCell className="text-end font-mono text-sm">
                          ${recordedMixBatchCost(batch).costPerKg.toFixed(4)}/kg
                        </TableCell>
                        <MixBatchRowActions
                          onEdit={onEdit}
                          batch={batch}
                          recordChanges={recordChanges}
                          recordChangeReason={recordChangeReason}
                          onDelete={onDelete}
                        />
                      </TableRow>
                    );
                  })}
                </TableBody>
                {matchingBatches.length > BATCH_PREVIEW_COUNT && (
                  <tbody>
                    <tr>
                      <td colSpan={6} className="py-2 text-center">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setShowAllMixBatches(!showAllMixBatches)}
                          data-testid="button-toggle-show-all-batches"
                          className="text-xs text-muted-foreground"
                        >
                          {showAllMixBatches
                            ? t("factory-raw.showLess")
                            : t("factory-raw.showAllBatchesHidden", {
                                count: String(matchingBatches.length),
                                value: String(matchingBatches.length - BATCH_PREVIEW_COUNT),
                              })}
                        </Button>
                      </td>
                    </tr>
                  </tbody>
                )}
                <tfoot className="border-t-2 border-border bg-slate-100/60 dark:bg-slate-800/50">
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={3} className="px-4 py-3 text-sm font-semibold text-foreground">
                      {t("factory-raw.combinedTotal")}
                      <div className="text-xs text-muted-foreground font-normal mt-0.5">
                        {tNode("factory-raw.batchesUsedRemaining", {
                          count: mixBatches.length,
                          sumUsed: formatQuantity(sumUsed),
                          sumRemaining: formatQuantity(sumRemaining),
                        })}
                      </div>
                    </TableCell>
                    <TableCell
                      className="px-4 py-3 text-end font-mono font-semibold text-sm"
                      data-testid="text-mix-summary-total"
                    >
                      {formatQuantity(sumTotal)}
                    </TableCell>
                    <TableCell
                      className="px-4 py-3 text-end font-mono font-semibold text-sm"
                      data-testid="text-mix-summary-cost"
                    >
                      ${blendedCost.toFixed(4)}/kg
                    </TableCell>
                    <TableCell />
                  </TableRow>
                </tfoot>
              </Table>
            </div>
          </>
        ) : (
          <NoMixBatchesSection />
        )}
      </CardContent>
    </Card>
  );
}

function NoMixBatchesSection() {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <EmptyState
      icon={Layers}
      title={t("factory-raw.noMixBatches")}
      description={t("factory-raw.noMixBatchesYet")}
      className="py-10"
    />
  );
}

function TotalSection({
  total,
  cost,
  used,
  remaining,
}: {
  total: number;
  cost: number;
  used: number;
  remaining: number;
}) {
  const { t, tNode } = useModuleTranslation(factoryRawCatalog);
  return (
    <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
      <div className="rounded-lg bg-muted/40 p-2">
        <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{t("factory-raw.total")}</div>
        <div className="mt-0.5 font-mono font-semibold">{tNode("factory-raw.kg6", { total: formatNumber(total) })}</div>
      </div>
      <div className="rounded-lg bg-muted/40 p-2">
        <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{t("factory-raw.costKg")}</div>
        <div className="mt-0.5 font-mono font-semibold">${cost.toFixed(4)}</div>
      </div>
      <div className="rounded-lg bg-muted/40 p-2">
        <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{t("factory-raw.used")}</div>
        <div className="mt-0.5 font-mono font-medium">{tNode("factory-raw.kg7", { used: formatQuantity(used) })}</div>
      </div>
      <div className="rounded-lg bg-muted/40 p-2">
        <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{t("factory-raw.remaining")}</div>
        <div className="mt-0.5 font-mono font-medium">
          {tNode("factory-raw.kg8", { remaining: formatQuantity(remaining) })}
        </div>
      </div>
    </div>
  );
}
