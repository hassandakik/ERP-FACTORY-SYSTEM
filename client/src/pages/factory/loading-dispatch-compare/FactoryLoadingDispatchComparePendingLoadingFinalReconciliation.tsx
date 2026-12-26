// Extracted from ./FactoryLoadingDispatchCompare.tsx to keep that module under the source-size cap.
import { AlertTriangle, Layers3, Printer, RefreshCw } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { dispatchBase, printNumber, tripLabel } from "./FactoryLoadingDispatchCompareParts";
import { useFactoryLoadingDispatchCompareState2 } from "./FactoryLoadingDispatchCompareCardSection";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

type MissingBalesTableProps = Pick<
  ReturnType<typeof useFactoryLoadingDispatchCompareState2>,
  "missingFromLoading" | "selectedCurrent" | "canReconcile" | "removing" | "setSelectedMissing"
>;

export function FactoryLoadingDispatchComparePendingLoadingFinalReconciliation({
  allTripsEnded,
  canReconcile,
  missingFromLoading,
  removing,
  selectAllMissing,
  selectedCurrent,
  setRemoveOpen,
  setSelectedMissing,
}: Pick<
  ReturnType<typeof useFactoryLoadingDispatchCompareState2>,
  | "allTripsEnded"
  | "canReconcile"
  | "missingFromLoading"
  | "removing"
  | "selectAllMissing"
  | "selectedCurrent"
  | "setRemoveOpen"
  | "setSelectedMissing"
>) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <Card
      className="border-blue-200 bg-white dark:border-blue-500/25 dark:bg-[hsl(var(--factory-hue)_53%_13%)]"
      data-testid="pending-loading-final-reconciliation"
    >
      <CardContent className="space-y-4 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-bold">{t("factory-loading.finalPendingLoadingReconciliat")}</h2>
            <p className="text-xs text-muted-foreground">{t("factory-loading.theseAreTheExact")}</p>
          </div>
          <Badge variant="outline">
            {tNode("factory-loading.notScanned", { printNumber: printNumber(missingFromLoading.length) })}
          </Badge>
        </div>
        {!allTripsEnded && (
          <p className="rounded-lg border border-warning-soft-border bg-warning-soft p-3 text-xs text-warning-soft-foreground">
            {t("factory-loading.youCanReviewMissing")}
          </p>
        )}
        {missingFromLoading.length === 0 ? (
          <p className="rounded-lg border border-success-soft-border bg-success-soft p-3 text-sm text-success-soft-foreground">
            {t("factory-loading.noMissingBaleReferences")}
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={selectAllMissing}
                disabled={!canReconcile || removing}
                data-testid="button-select-all-missing-bales"
              >
                {selectedCurrent.length === missingFromLoading.length
                  ? t("factory-loading.clearSelection")
                  : t("factory-loading.selectAllMissing")}
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={!canReconcile || removing || selectedCurrent.length === 0}
                onClick={() => setRemoveOpen(true)}
                data-testid="button-remove-selected-missing-bales"
              >
                {tNode("factory-loading.removeSelectedFromLoading", { count: selectedCurrent.length })}
              </Button>
            </div>
            <MissingBalesTable
              missingFromLoading={missingFromLoading}
              selectedCurrent={selectedCurrent}
              canReconcile={canReconcile}
              removing={removing}
              setSelectedMissing={setSelectedMissing}
            />
          </>
        )}
        <p className="text-[11px] text-muted-foreground">{t("factory-loading.onlyAnAdminOwner")}</p>
      </CardContent>
    </Card>
  );
}

export function FactoryLoadingDispatchCompareCardSection2({
  s,
  selectedId,
}: Pick<ReturnType<typeof useFactoryLoadingDispatchCompareState2>, "s" | "selectedId">) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <Card className="border-blue-100 bg-white dark:border-blue-500/20 dark:bg-[hsl(var(--factory-hue)_53%_13%)]">
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-bold">{t("factory-loading.verificationProgress")}</p>
          <p className="font-mono text-sm font-bold">
            {printNumber(s?.progressPercent ?? null)}
            {s?.progressPercent !== null && s?.progressPercent !== undefined ? "%" : ""}
          </p>
        </div>
        <div className="h-2.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
          <div
            className="h-full rounded-full bg-blue-600 transition-[width]"
            style={{ width: (s?.progressPercent ?? 0) + "%" }}
          />
        </div>
        <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
          <span>
            {selectedId
              ? t("factory-loading.tripScansAreRecorded")
              : t("factory-loading.pendingLoadingWeightKg", {
                  printNumber: String(printNumber(s?.expectedWeightKg ?? null, 3)),
                })}
          </span>
          <span>
            {tNode("factory-loading.scannedWeightKg", { printNumber: printNumber(s?.verifiedWeightKg ?? null, 3) })}
          </span>
          <span>
            {tNode("factory-loading.weightDifferenceKg", {
              printNumber: printNumber(s?.weightDifferenceKg ?? null, 3),
            })}
          </span>
          <span>
            {tNode("factory-loading.loadingBalesKg", {
              printNumber: printNumber(s?.loadedBales ?? null),
              printNumber2: printNumber(s?.loadedWeightKg ?? null, 3),
            })}
          </span>
        </div>
        {s && s.duplicateBales > 0 && (
          <p className="flex items-center gap-2 text-xs font-semibold text-destructive-soft-foreground">
            <AlertTriangle className="h-4 w-4" />
            {tNode("factory-loading.activeDuplicateAnomalies", { duplicateBales: s.duplicateBales })}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

export function FactoryLoadingDispatchComparePageHeaderSection({
  comparison,
  navigate,
  orderId,
  result,
  selectedId,
}: Pick<
  ReturnType<typeof useFactoryLoadingDispatchCompareState2>,
  "comparison" | "navigate" | "orderId" | "result" | "selectedId"
>) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <PageHeader
      title={t("factory-loading.dispatchComparison")}
      icon={<Layers3 className="h-5 w-5" />}
      backTarget={dispatchBase(orderId) + (selectedId ? "/" + selectedId : "")}
      meta={
        <>
          <Badge variant="secondary">{tNode("factory-loading.loading", { orderId })}</Badge>
          {result?.containerNumber && <Badge variant="outline">{result.containerNumber}</Badge>}
        </>
      }
      subtitle={
        <>
          {tNode("factory-loading.physicalVerificationVersusLoad", {
            value: result?.dispatch ? tripLabel(result.dispatch.dispatchNumber) : t("factory-loading.allTruckTrips2"),
          })}
        </>
      }
    >
      <Button
        size="sm"
        variant="outline"
        onClick={() => navigate(dispatchBase(orderId) + (selectedId ? "/" + selectedId : "") + "/report")}
        data-testid="button-compare-dispatch-report"
      >
        <Printer className="me-1.5 h-4 w-4" /> {t("factory-loading.printExport")}
      </Button>
      <Button size="sm" variant="outline" onClick={() => void comparison.refetch()} disabled={comparison.isFetching}>
        <RefreshCw className={"me-1.5 h-4 w-4" + (comparison.isFetching ? " animate-spin" : "")} />{" "}
        {t("factory-loading.refresh")}
      </Button>
    </PageHeader>
  );
}

function MissingBalesTable({
  missingFromLoading,
  selectedCurrent,
  canReconcile,
  removing,
  setSelectedMissing,
}: MissingBalesTableProps) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="max-h-[360px] overflow-auto max-sm:max-h-none max-sm:overflow-visible rounded-lg border dark:border-slate-700">
      <MobileCardsTable className="w-full min-w-[480px] text-start text-xs">
        <thead className="sticky top-0 bg-muted dark:bg-[hsl(var(--factory-hue)_58%_10%)]">
          <tr>
            <th className="px-3 py-2">{t("factory-loading.select")}</th>
            <th className="px-3 py-2">{t("factory-loading.baleReference2")}</th>
            <th className="px-3 py-2">{t("factory-loading.article")}</th>
            <th className="px-3 py-2 text-end">KG</th>
          </tr>
        </thead>
        <tbody>
          {missingFromLoading.map(
            ({ orderBaleId, ...bale }) =>
              orderBaleId !== undefined && (
                <tr key={orderBaleId} className="border-t dark:border-slate-700">
                  <td className="px-3 py-2">
                    <Checkbox
                      checked={selectedCurrent.includes(orderBaleId)}
                      disabled={!canReconcile || removing}
                      onCheckedChange={(value) =>
                        setSelectedMissing((ids) =>
                          value === true
                            ? [...ids.filter((id) => id !== orderBaleId), orderBaleId]
                            : ids.filter((id) => id !== orderBaleId)
                        )
                      }
                      aria-label={t("factory-loading.selectMissingBale", { baleReference: String(bale.baleReference) })}
                    />
                  </td>
                  <td className="px-3 py-2 font-mono font-semibold">{bale.baleReference}</td>
                  <td className="px-3 py-2">
                    {bale.articleCode} <span className="text-muted-foreground">{bale.productName}</span>
                  </td>
                  <td className="px-3 py-2 text-end font-mono">{printNumber(bale.weightKg, 3)}</td>
                </tr>
              )
          )}
        </tbody>
      </MobileCardsTable>
    </div>
  );
}
