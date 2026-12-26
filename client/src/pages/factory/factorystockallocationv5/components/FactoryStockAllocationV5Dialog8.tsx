import { FileDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import type { useFactoryStockAllocationV5Model } from "../useFactoryStockAllocationV5Model";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

type Model = ReturnType<typeof useFactoryStockAllocationV5Model>;
export function FactoryStockAllocationV5Dialog8({ model }: { model: Model }) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  const {
    exportDialogOpen,
    setExportDialogOpen,
    exportIncludePositive,
    setExportIncludePositive,
    exportIncludeNegative,
    setExportIncludeNegative,
    exportIncludeZero,
    setExportIncludeZero,
    rows,
    handleExportExcel,
  } = model;
  return (
    <Dialog open={exportDialogOpen} onOpenChange={setExportDialogOpen}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileDown className="h-4 w-4 text-muted-foreground" />
            {t("factory-sales.exportStockAllocation")}
          </DialogTitle>
          <DialogDescription>{t("factory-sales.chooseWhichRowsTo")}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4 py-1">
          <p className="text-xs text-muted-foreground">{t("factory-sales.theExportIncludesArticle")}</p>

          <div className="rounded-md border divide-y">
            <label
              className="flex items-center gap-3 px-4 py-3 cursor-pointer hover-elevate"
              data-testid="checkbox-export-positive"
            >
              <Checkbox checked={exportIncludePositive} onCheckedChange={(v) => setExportIncludePositive(!!v)} />
              <PositiveBalanceSection />
              <span className="ms-auto text-xs font-mono text-success-soft-foreground">
                {rows.filter((r) => r.freeToPromise > 0).length} {t("factory-sales.rows")}
              </span>
            </label>

            <label
              className="flex items-center gap-3 px-4 py-3 cursor-pointer hover-elevate"
              data-testid="checkbox-export-negative"
            >
              <Checkbox checked={exportIncludeNegative} onCheckedChange={(v) => setExportIncludeNegative(!!v)} />
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-medium text-destructive">
                  {t("factory-sales.negativeBalanceShortages")}
                </span>
                <span className="text-xs text-muted-foreground">{t("factory-sales.stockIsBelowWhat")}</span>
              </div>
              <span className="ms-auto text-xs font-mono text-destructive">
                {rows.filter((r) => r.freeToPromise < 0).length} {t("factory-sales.rows")}
              </span>
            </label>

            <label
              className="flex items-center gap-3 px-4 py-3 cursor-pointer hover-elevate"
              data-testid="checkbox-export-zero"
            >
              <Checkbox checked={exportIncludeZero} onCheckedChange={(v) => setExportIncludeZero(!!v)} />
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-medium text-muted-foreground">{t("factory-sales.zeroBalance")}</span>
                <span className="text-xs text-muted-foreground">{t("factory-sales.exactlyMeetsRequirements")}</span>
              </div>
              <span className="ms-auto text-xs font-mono text-muted-foreground">
                {rows.filter((r) => r.freeToPromise === 0).length} {t("factory-sales.rows")}
              </span>
            </label>
          </div>

          {/* Preview count */}
          <div className="text-xs text-center text-muted-foreground">
            {(() => {
              const count = rows.filter(
                (r) =>
                  (r.freeToPromise > 0 && exportIncludePositive) ||
                  (r.freeToPromise < 0 && exportIncludeNegative) ||
                  (r.freeToPromise === 0 && exportIncludeZero)
              ).length;
              return count > 0 ? (
                <span>
                  {tNode("factory-sales.rowsWillBeExported", {
                    count: <span className="font-semibold text-foreground">{count}</span>,
                  })}
                </span>
              ) : (
                <span className="text-destructive font-medium">{t("factory-sales.selectAtLeastOne")}</span>
              );
            })()}
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => setExportDialogOpen(false)} data-testid="button-export-cancel">
            {t("factory-sales.cancel")}
          </Button>
          <Button
            onClick={voidAsync(handleExportExcel)}
            disabled={!exportIncludePositive && !exportIncludeNegative && !exportIncludeZero}
            data-testid="button-export-confirm"
          >
            <FileDown className="h-4 w-4 me-2" />
            {t("factory-sales.downloadExcel")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PositiveBalanceSection() {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-sm font-medium text-success-soft-foreground">{t("factory-sales.positiveBalance")}</span>
      <span className="text-xs text-muted-foreground">{t("factory-sales.moreStockThanRequired")}</span>
    </div>
  );
}
