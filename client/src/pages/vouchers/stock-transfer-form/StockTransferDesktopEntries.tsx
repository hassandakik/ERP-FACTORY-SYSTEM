import { Boxes } from "lucide-react";
import { StockTransferDesktopRow } from "./StockTransferDesktopRow";
import { StockTransferRowAction } from "./StockTransferRowAction";
import type { StockTransferFormModel } from "./useStockTransferFormModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

export function StockTransferDesktopEntries({ model }: { model: StockTransferFormModel }) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
    <div className="hidden sm:block overflow-x-auto">
      <div className="min-w-[400px]">
        <div
          className={
            model.isPOS
              ? "pos-transfer-table-header flex border-b sticky top-0 z-30"
              : "flex bg-muted/50 border-b sticky top-0 z-30"
          }
        >
          <div className="w-10 sm:w-12 flex items-center justify-center border-e h-9 sm:h-10 font-medium text-xs">
            #
          </div>
          {!model.isPOS && (
            <div className="w-28 sm:w-40 flex items-center px-2 sm:px-3 border-e h-9 sm:h-10 font-medium text-xs sm:text-sm">
              {t("vouchers.source")}
            </div>
          )}
          <div className="flex-1 min-w-[120px] flex items-center px-2 sm:px-3 border-e h-9 sm:h-10 font-medium text-xs sm:text-sm">
            {t("vouchers.item")}
          </div>
          <div className="w-16 sm:w-24 flex items-center px-2 sm:px-3 border-e h-9 sm:h-10 font-medium text-xs sm:text-sm">
            {t("vouchers.qty")}
          </div>
          {!model.isPOS && (
            <>
              <div className="w-16 sm:w-24 flex items-center px-2 sm:px-3 border-e h-9 sm:h-10 font-medium text-xs sm:text-sm">
                {t("vouchers.rate")}
              </div>
              <div className="w-20 sm:w-28 flex items-center px-2 sm:px-3 border-e h-9 sm:h-10 font-medium text-xs sm:text-sm bg-muted/30">
                {t("vouchers.amt")}
              </div>
            </>
          )}
          <div className="w-10 sm:w-12 flex items-center justify-center h-9 sm:h-10" />
        </div>
        <div className="max-h-(--workspace-side-list-max-height) overflow-y-auto">
          {model.lines.transferFields.map((field, index) => (
            <div
              key={field.id}
              className={
                model.isPOS ? "pos-transfer-table-row flex border-b hover-elevate" : "flex border-b hover-elevate"
              }
            >
              <div className="w-10 sm:w-12 flex items-center justify-center border-e h-9 sm:h-10 text-xs text-muted-foreground">
                {index + 1}
              </div>
              <StockTransferDesktopRow model={model} index={index} />
              <div className="w-10 sm:w-12 flex items-center justify-center h-9 sm:h-10">
                {model.lines.transferFields.length > 1 && (
                  <StockTransferRowAction
                    onAction={() => model.lines.removeTransfer(index)}
                    testId={`button-remove-transfer-${index}`}
                  />
                )}
              </div>
            </div>
          ))}
          {model.isPOS && model.lines.transferEntries.every((entry) => !entry.stockItemId) && (
            <div className="pos-transfer-empty-state" data-testid="pos-transfer-empty-state">
              <div className="pos-transfer-empty-art">
                <Boxes className="h-8 w-8" aria-hidden="true" />
              </div>
              <p>{t("vouchers.addItemsToTransfer")}</p>
              <span>{t("vouchers.searchAndSelectItems")}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
