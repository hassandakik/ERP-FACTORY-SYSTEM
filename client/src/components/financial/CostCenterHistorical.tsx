import { formatFixed } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle, History } from "lucide-react";
import { type CostCenter } from "@/api/costCentersApi";
import { useCostCenterHistoricalState } from "./useCostCenterHistoricalState";
import { CostCenterHistoricalReconciliation, CostCenterHistoricalPanels } from "./CostCenterHistoricalPanels";
import { CostCenterHistoricalContent } from "./CostCenterHistoricalContent";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { financialText, financialCatalog } from "@/i18n/catalog/financial";
import { type Batch } from "@/components/financial/CostCenterHistoricalTypes";

/** Rows drawn in the preview table; totals and Apply always cover the whole batch. */
const PREVIEW_ROWS_SHOWN = 500;

export function CostCenterHistorical(props: { baseUrl: string; centers: CostCenter[] }) {
  const { t, tNode } = useModuleTranslation(financialCatalog);
  const {
    accounts,
    applied,
    applyWrite,
    canWrite,
    centers,
    changeSplit,
    from,
    history,
    invalidatePreview,
    isFactory,
    kind,
    limit,
    pctTotal,
    preview,
    previewWrite,
    reason,
    reconError,
    reconErrorText,
    reconLoading,
    reconciliation,
    refreshHistory,
    refreshRecon,
    samePreview,
    selectedAccounts,
    setFrom,
    setKind,
    setLimit,
    setPreview,
    setReason,
    setSelectedAccounts,
    setShowBatchHistory,
    setSplits,
    setTo,
    showBatchHistory,
    splits,
    to,
    valid,
  } = useCostCenterHistoricalState(props);
  return (
    <Card data-testid="cost-center-historical">
      <HistoricalAssignmentCardHeader />
      <CardContent className="space-y-4">
        <CostCenterHistoricalContent
          accounts={accounts}
          from={from}
          invalidatePreview={invalidatePreview}
          isFactory={isFactory}
          kind={kind}
          limit={limit}
          selectedAccounts={selectedAccounts}
          setFrom={setFrom}
          setKind={setKind}
          setLimit={setLimit}
          setSelectedAccounts={setSelectedAccounts}
          setTo={setTo}
          to={to}
        />
        <CostCenterHistoricalReconciliation
          reconError={reconError}
          reconErrorText={reconErrorText}
          reconLoading={reconLoading}
          reconciliation={reconciliation}
          refreshRecon={refreshRecon}
        />
        {canWrite && (
          <CostCenterHistoricalPanels
            applyWrite={applyWrite}
            centers={centers}
            changeSplit={changeSplit}
            invalidatePreview={invalidatePreview}
            pctTotal={pctTotal}
            previewWrite={previewWrite}
            reason={reason}
            setReason={setReason}
            setSplits={setSplits}
            splits={splits}
            valid={valid}
          />
        )}
        {preview && (
          <div className="rounded-md border p-3 space-y-3">
            <div className="flex flex-wrap justify-between gap-2 items-center">
              <h3 className="font-semibold text-sm">
                {tNode("financial.dryRunSources", { candidateCount: preview.candidateCount })}
              </h3>
              <Badge variant="secondary">{t("financial.noAllocationsWritten")}</Badge>
            </div>
            <p className="text-sm">
              {tNode("financial.historicalSourceUsd", {
                sourceUsdTotal: formatFixed(preview.sourceUsdTotal),
                allocatedUsdTotal: formatFixed(preview.allocatedUsdTotal),
              })}
            </p>
            <p className="text-xs text-muted-foreground">
              {tNode("financial.previewExpiresAfter", { expiresInMinutes: preview.expiresInMinutes })}
            </p>
            <div className="max-h-64 overflow-auto rounded border">
              <MobileCardsTable className="text-xs w-full min-w-[560px]">
                <thead className="bg-muted/40 sticky top-0">
                  <tr>
                    <th className="text-start p-2">{t("financial.dateSource")}</th>
                    <th className="text-start p-2">{t("financial.account")}</th>
                    <th className="text-end p-2">{t("financial.originalValue")}</th>
                    <th className="text-end p-2">{t("financial.bookUsd")}</th>
                    <th className="text-end p-2">{t("financial.allocationUsd")}</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.slice(0, PREVIEW_ROWS_SHOWN).map((row) => (
                    <tr key={row.sourceId} className="border-t">
                      <td className="p-2">
                        {row.sourceDate?.slice(0, 10)}
                        <p>
                          {row.voucherNumber || financialText("financial.daybookSourceid", { sourceId: row.sourceId })}
                        </p>
                      </td>
                      <td className="p-2">{row.accountName}</td>
                      <td className="p-2 text-end">
                        {row.currency} {formatFixed(row.amountNative)}
                      </td>
                      <td className="p-2 text-end">{formatFixed(row.amountUsd)}</td>
                      <td className="p-2 text-end">
                        {formatFixed(row.allocations.reduce((s, a) => s + Number(a.amountUsd), 0))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </MobileCardsTable>
            </div>
            {preview.rows.length > PREVIEW_ROWS_SHOWN && (
              <p className="text-xs text-muted-foreground">
                {tNode("financial.showingFirstEntries", { PREVIEW_ROWS_SHOWN, candidateCount: preview.candidateCount })}
              </p>
            )}
            <div className="rounded-md border border-destructive/30 p-3 space-y-2">
              <p className="text-sm flex gap-2 items-center font-semibold">
                <AlertTriangle className="h-4 w-4" />
                {t("financial.confirmHistorical")}
              </p>
              <p className="text-xs text-muted-foreground">
                {tNode("financial.writesAnalytical", { candidateCount: preview.candidateCount })}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={!canApplyBatch(samePreview, canWrite, preview.candidateCount)}
                  onClick={() => applyWrite.mutate()}
                >
                  {applyWrite.isPending ? t("financial.applying") : t("financial.confirmApplyBatch")}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    setPreview(null);
                  }}
                >
                  {t("financial.discardPreview")}
                </Button>
              </div>
            </div>
          </div>
        )}
        {applied && (
          <p role="status" className="text-sm font-medium">
            {tNode("financial.appliedHistorical", {
              sourceCount: applied.sourceCount,
              allocatedUsdTotal: formatFixed(applied.allocatedUsdTotal),
            })}
          </p>
        )}
        <div className="space-y-2 border-t pt-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setShowBatchHistory((v) => !v);
              void refreshHistory();
            }}
          >
            {tNode("financial.recentHistorical", {
              value: showBatchHistory ? t("financial.hide") : t("financial.show"),
            })}
          </Button>
          {showBatchHistory && (
            <div className="space-y-1">
              {(history?.batches || []).map((row) => (
                <div key={row.id} className="border-b text-sm py-2 flex flex-wrap justify-between gap-2">
                  <EvidenceSourceSummary row={row} />
                  <Badge variant="secondary">
                    {row.status === "PREVIEW" && new Date(row.expiresAt).getTime() < Date.now()
                      ? t("financial.expired")
                      : row.status}
                  </Badge>
                </div>
              ))}
              {history?.batches.length === 0 && (
                <p className="text-xs text-muted-foreground">{t("financial.noHistoricalBatches")}</p>
              )}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function EvidenceSourceSummary({ row }: { row: Batch }) {
  const { t, tNode } = useModuleTranslation(financialCatalog);
  return (
    <div>
      <span className="font-medium">
        {row.sourceKind === "VOUCHER_ENTRY" ? t("financial.vouchers") : t("financial.factoryDaybook")}
      </span>
      <p className="text-xs text-muted-foreground">
        {tNode("financial.sourcesUsd", {
          fromDate: row.request.fromDate,
          toDate: row.request.toDate,
          candidateCount: row.candidateCount,
          sourceUsdTotal: formatFixed(row.sourceUsdTotal),
        })}
      </p>
      <p className="text-xs text-muted-foreground">{row.request.reason}</p>
    </div>
  );
}

function HistoricalAssignmentCardHeader() {
  const { t } = useModuleTranslation(financialCatalog);
  return (
    <CardHeader className="space-y-2">
      <CardTitle className="flex gap-2 items-center text-base">
        <History className="w-4 h-4" /> {t("financial.historicalAssignment")}
      </CardTitle>
      <p className="text-xs text-muted-foreground">{t("financial.priorExpense")}</p>
    </CardHeader>
  );
}

function canApplyBatch(current: boolean, writable: boolean, candidates: number) {
  return current && writable && candidates > 0;
}
