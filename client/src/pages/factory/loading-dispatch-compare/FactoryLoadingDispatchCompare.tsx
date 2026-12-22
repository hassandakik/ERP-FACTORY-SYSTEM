import { Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

import { printNumber } from "./FactoryLoadingDispatchCompareParts";
import { useFactoryLoadingDispatchCompareState2 } from "./FactoryLoadingDispatchCompareCardSection";
import { FactoryLoadingDispatchCompareContent } from "./FactoryLoadingDispatchCompareContent";

export default function FactoryLoadingDispatchCompare() {
  const {
    allTripsEnded,
    canReconcile,
    companyId,
    comparison,
    filter,
    financialReconciliation,
    isSupervisor,
    missingFromLoading,
    navigate,
    orderId,
    refreshAllReconciliation,
    removeOpen,
    removeSelected,
    removing,
    result,
    rows,
    s,
    search,
    selectAllMissing,
    selectedCurrent,
    selectedId,
    selectedKg,
    setFilter,
    setRemoveOpen,
    setSearch,
    setSelectedMissing,
    setVisibleCount,
    valid,
    visibleCount,
  } = useFactoryLoadingDispatchCompareState2();

  if (!valid) {
    return <div className="p-6 text-sm text-destructive">Invalid loading or dispatch number.</div>;
  }

  return (
    <div
      className="h-full min-w-0 overflow-y-auto bg-slate-50/80 p-3 pb-10 dark:bg-[hsl(var(--factory-hue)_56%_7%)] sm:p-5 lg:p-7"
      data-testid="factory-dispatch-comparison-page"
    >
      <FactoryLoadingDispatchCompareContent
        comparison={comparison}
        navigate={navigate}
        orderId={orderId}
        result={result}
        selectedId={selectedId}
        setFilter={setFilter}
        setSearch={setSearch}
        s={s}
        financialReconciliation={financialReconciliation}
        companyId={companyId}
        isSupervisor={isSupervisor}
        refreshAllReconciliation={refreshAllReconciliation}
        allTripsEnded={allTripsEnded}
        canReconcile={canReconcile}
        missingFromLoading={missingFromLoading}
        removing={removing}
        selectAllMissing={selectAllMissing}
        selectedCurrent={selectedCurrent}
        setRemoveOpen={setRemoveOpen}
        setSelectedMissing={setSelectedMissing}
        filter={filter}
        rows={rows}
        search={search}
        setVisibleCount={setVisibleCount}
        visibleCount={visibleCount}
      />
      <Dialog
        open={removeOpen}
        onOpenChange={(open) => {
          if (!removing) setRemoveOpen(open);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Confirm missing-bale removal</DialogTitle>
            <DialogDescription>
              Remove {selectedCurrent.length} unscanned bale(s), totalling {printNumber(selectedKg, 3)} kg, from Pending
              Loading? They will return to stock using the existing loading correction process. Dispatch scan history
              remains unchanged.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" disabled={removing} onClick={() => setRemoveOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={!canReconcile || removing || selectedCurrent.length === 0}
              onClick={() => void removeSelected()}
              data-testid="button-confirm-remove-missing-bales"
            >
              {removing && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
              Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
