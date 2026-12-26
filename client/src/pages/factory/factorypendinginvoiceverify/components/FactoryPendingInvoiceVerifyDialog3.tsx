import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertTriangle } from "lucide-react";
import type { useFactoryPendingInvoiceVerifyModel } from "../useFactoryPendingInvoiceVerifyModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

type Model = ReturnType<typeof useFactoryPendingInvoiceVerifyModel>;

export function FactoryPendingInvoiceVerifyDialog3({ model }: { model: Model }) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  const {
    setShowFinalizePreview,
    setFinalizePreview,
    showPriceWarning,
    setShowPriceWarning,
    unpricedItems,
    pendingFinalizeData,
  } = model;
  return (
    <Dialog open={showPriceWarning} onOpenChange={setShowPriceWarning}>
      <DialogContent className="max-w-md flex flex-col max-h-[80vh]">
        <DialogHeader className="shrink-0">
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-warning-soft-foreground" />
            {tNode("factory-sales.itemsWithNoPrice", { count: unpricedItems.length })}
          </DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground shrink-0">{t("factory-sales.theseItemsHaveNo")}</p>
        <div className="overflow-y-auto rounded-md border border-warning-soft-border bg-warning-soft divide-y divide-amber-200 dark:divide-amber-800 min-h-0">
          {unpricedItems.map((name, i) => (
            <div key={i} className="flex items-center gap-2 px-3 py-2">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-warning-soft-foreground" />
              <span className="text-sm font-medium text-warning-soft-foreground">{name}</span>
            </div>
          ))}
        </div>
        <div className="flex items-center justify-end gap-2 pt-1 shrink-0">
          <Button variant="outline" onClick={() => setShowPriceWarning(false)} data-testid="button-price-warning-back">
            {t("factory-sales.goBackFixPrices")}
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              setShowPriceWarning(false);
              setFinalizePreview(pendingFinalizeData);
              setShowFinalizePreview(true);
            }}
            data-testid="button-price-warning-proceed"
          >
            {t("factory-sales.proceedAnyway")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
