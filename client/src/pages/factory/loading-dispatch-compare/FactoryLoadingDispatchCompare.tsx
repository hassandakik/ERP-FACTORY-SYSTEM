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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

export default function FactoryLoadingDispatchCompare() {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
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
    return <div className="p-6 text-sm text-destructive">{t("factory-loading.invalidLoadingOrDispatch")}</div>;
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
            <DialogTitle>{t("factory-loading.confirmMissingBaleRemoval")}</DialogTitle>
            <RemoveUnscannedBaleSDialog selectedCurrent={selectedCurrent} selectedKg={selectedKg} />
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" disabled={removing} onClick={() => setRemoveOpen(false)}>
              {t("factory-loading.cancel")}
            </Button>
            <Button
              variant="destructive"
              disabled={!canReconcile || removing || selectedCurrent.length === 0}
              onClick={() => void removeSelected()}
              data-testid="button-confirm-remove-missing-bales"
            >
              {removing && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
              {t("factory-loading.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function RemoveUnscannedBaleSDialog({
  selectedCurrent,
  selectedKg,
}: {
  selectedCurrent: ReturnType<typeof useFactoryLoadingDispatchCompareState2>["selectedCurrent"];
  selectedKg: ReturnType<typeof useFactoryLoadingDispatchCompareState2>["selectedKg"];
}) {
  const { tNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <DialogDescription>
      {tNode("factory-loading.removeUnscannedBaleS", {
        count: selectedCurrent.length,
        printNumber: printNumber(selectedKg, 3),
      })}
    </DialogDescription>
  );
}
