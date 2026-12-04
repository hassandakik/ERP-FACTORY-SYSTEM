import { ClipboardList } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
  const {
    allowUncounted,
    canChangeCounts,
    canCount,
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
  } = useRetailStockCountState();

  if (!retailEnabled) return null;

  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-4 p-3 pb-24 md:p-5 xl:pb-5">
      <RetailNav />
      <PageHeader
        title="Physical stock count"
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
          selectedId={selectedId}
          sessionsQuery={sessionsQuery}
          setSelectedId={setSelectedId}
        />

        <div className="space-y-4">
          {!session ? (
            <Card>
              <CardContent className="p-8 text-center text-sm text-muted-foreground">
                Start a count or pick a session to continue.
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

          {session?.status === "finalized" && varianceQuery.data && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-lg">Variance report — {session.code}</CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                      <th className="p-2">Product</th>
                      <th className="p-2 text-right">Snapshot</th>
                      <th className="p-2 text-right">Counted</th>
                      <th className="p-2 text-right">Count variance</th>
                      <th className="p-2 text-right">Sales during count</th>
                      <th className="p-2 text-right">Movement</th>
                    </tr>
                  </thead>
                  <tbody>
                    {varianceQuery.data.lines.map((line) => (
                      <tr key={line.id} className="border-b last:border-0" data-no-translate>
                        <td className="p-2">
                          <div className="font-medium">{line.name}</div>
                          <div className="text-xs text-muted-foreground">
                            {line.color} · {line.size} · {line.barcode}
                          </div>
                        </td>
                        <td className="p-2 text-right">{line.expectedQuantity}</td>
                        <td className="p-2 text-right">{line.countedQuantity ?? "—"}</td>
                        <td className="p-2 text-right">{line.varianceQuantity ?? "—"}</td>
                        <td className="p-2 text-right">{line.movementDuringCount ?? "—"}</td>
                        <td className="p-2 text-right">{line.movementDelta ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}

          <RetailStockCountCardSection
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
            <h2 {...FINALIZE_TITLE}>Finalize {session.code}</h2>
            <p className="text-sm text-muted-foreground">
              {session.countedLineCount}/{session.lineCount} lines counted · variance {session.varianceQuantityTotal}{" "}
              units. Finalization writes one stock movement per counted line and cannot be repeated.
            </p>
            {session.uncountedLineCount > 0 && (
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={allowUncounted}
                  onChange={(event) => setAllowUncounted(event.target.checked)}
                  data-testid="stock-count-allow-uncounted"
                />
                Leave {session.uncountedLineCount} uncounted lines untouched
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
                I confirm the {session.varianceLineCount} variance lines are correct
              </label>
            )}
            <div>
              <Label htmlFor="stock-count-finalize-notes">Notes (optional)</Label>
              <Input
                id="stock-count-finalize-notes"
                value={finalizeNotes}
                onChange={(event) => setFinalizeNotes(event.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setFinalizeOpen(false)}>
                Cancel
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
