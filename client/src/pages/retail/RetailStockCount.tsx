import { ClipboardList } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RetailNav } from "./RetailNav";
import { useRetailStockCountState } from "./useRetailStockCountState";
import {
  RetailStockCountCardSection,
  RetailStockCountCardSection2,
  RetailStockCountSection3,
} from "./RetailStockCountCardSection";
import { RetailStockCountSessionCard } from "./RetailStockCountSessionCard";
import { RetailStockCountVarianceTable } from "./RetailStockCountVarianceTable";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

const FINALIZE_TITLE = { id: "stock-count-finalize-title", className: "text-lg font-semibold" };
const FINALIZE_DIALOG = { role: "dialog", "aria-modal": true, "aria-labelledby": FINALIZE_TITLE.id } as const;

/**
 * Physical stock count workspace.
 *
 * Sessions move Draft → Counting → Review → Finalized (with an optional Recount loop).
 * Cashiers scan barcodes repeatedly or key quantities; finalization writes one
 * `retail_stock_movements` row per counted line and is atomic + idempotent.
 */
export default function RetailStockCount() {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  const state = useRetailStockCountState();
  const {
    allowUncounted,
    canChangeCounts,
    canCount,
    companyId,
    confirmVariance,
    createMutation,
    exportStockCountCsv,
    exportingCsv,
    finalizeMutation,
    finalizeNotes,
    finalizeOpen,
    includeAllVariants,
    lineMutation,
    lines,
    locationId,
    locations,
    recordChanges,
    report,
    retailEnabled,
    scanMutation,
    scanRef,
    scanText,
    selectedId,
    session,
    sessionsQuery,
    setAllowUncounted,
    setConfirmVariance,
    setFinalizeNotes,
    setFinalizeOpen,
    setIncludeAllVariants,
    setLocationId,
    setScanText,
    setSelectedId,
    transitionMutation,
    varianceQuery,
  } = state;

  if (!retailEnabled) return null;

  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-4 p-3 pb-24 md:p-5 xl:pb-5">
      <RetailNav />
      <PageHeader
        title={t("retail.retailStockCount.physicalStockCount")}
        icon={<ClipboardList className="h-6 w-6" />}
        subtitle="Snapshot expected quantities, scan or key what is on the shelf, review variances, then finalize — inventory only changes through the movements written at finalization."
      />
      <RetailStockCountSection3
        createMutation={createMutation}
        includeAllVariants={includeAllVariants}
        locationId={locationId}
        locations={locations}
        recordChanges={recordChanges}
        setIncludeAllVariants={setIncludeAllVariants}
        setLocationId={setLocationId}
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
        <RetailStockCountCardSection2
          state={state}
          selectedId={selectedId}
          sessionsQuery={sessionsQuery}
          setSelectedId={setSelectedId}
        />

        <div className="space-y-4">
          {!session ? (
            <Card>
              <CardContent className="p-8 text-center text-sm text-muted-foreground">
                {t("retail.retailStockCount.startACountOrPickA")}
              </CardContent>
            </Card>
          ) : (
            <RetailStockCountSessionCard
              session={session}
              canChangeCounts={canChangeCounts}
              transitionMutation={transitionMutation}
              setFinalizeOpen={setFinalizeOpen}
              canCount={canCount}
              scanMutation={scanMutation}
              scanRef={scanRef}
              scanText={scanText}
              setScanText={setScanText}
              lines={lines}
              lineMutation={lineMutation}
            />
          )}

          {companyId && session?.status === "finalized" && varianceQuery.data && (
            <RetailStockCountVarianceTable companyId={companyId} session={session} report={varianceQuery.data} />
          )}

          <RetailStockCountCardSection
            state={state}
            exportStockCountCsv={exportStockCountCsv}
            exportingCsv={exportingCsv}
            report={report}
            setSelectedId={setSelectedId}
          />
        </div>
      </div>

      {finalizeOpen && session && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" {...FINALIZE_DIALOG}>
          <div className="w-full max-w-md space-y-3 rounded-xl border bg-background p-4 shadow-lg">
            <h2 {...FINALIZE_TITLE}>{tNode("retail.retailStockCount.finalize", { code: session.code })}</h2>
            <p className="text-sm text-muted-foreground">
              {tNode("retail.retailStockCount.linesCountedVarianceUnitsFinalizationWrites", {
                countedLineCount: session.countedLineCount,
                lineCount: session.lineCount,
                varianceQuantityTotal: session.varianceQuantityTotal,
              })}
            </p>
            {session.uncountedLineCount > 0 && (
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={allowUncounted}
                  onChange={(event) => setAllowUncounted(event.target.checked)}
                  data-testid="stock-count-allow-uncounted"
                />
                {tNode("retail.retailStockCount.leaveUncountedLinesUntouched", {
                  uncountedLineCount: session.uncountedLineCount,
                })}
              </label>
            )}
            {session.varianceLineCount > 0 && (
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={confirmVariance}
                  onChange={(event) => setConfirmVariance(event.target.checked)}
                  data-testid="stock-count-confirm-variance"
                />
                {tNode("retail.retailStockCount.iConfirmTheVarianceLinesAre", {
                  varianceLineCount: session.varianceLineCount,
                })}
              </label>
            )}
            <div>
              <Label htmlFor="stock-count-finalize-notes">{t("retail.retailStockCount.notesOptional")}</Label>
              <Input
                id="stock-count-finalize-notes"
                value={finalizeNotes}
                onChange={(event) => setFinalizeNotes(event.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setFinalizeOpen(false)}>
                {t("retail.retailStockCount.cancel")}
              </Button>
              <Button
                disabled={finalizeMutation.isPending}
                onClick={() => finalizeMutation.mutate()}
                data-testid="stock-count-finalize"
              >
                {finalizeMutation.isPending ? "Finalizing…" : "Finalize count"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
