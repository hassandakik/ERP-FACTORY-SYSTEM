import { searchAny } from "@shared/searchNormalization";
import { ArrowRight, Package, Plus, Trash2, Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NumericInput } from "@/components/ui/numeric-input";
import { SearchField } from "@/components/ui/search-field";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { formatQuantity } from "@/lib/format";
import type { useStockTransferOrderModel } from "./useStockTransferOrderModel";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockTransferOrderCatalog } from "@/i18n/catalog/stock-transfer-order";
import { type ImportPreviewRow } from "@/pages/stock-transfer-order/types";

import { type Dispatch, type SetStateAction } from "react";

type Model = ReturnType<typeof useStockTransferOrderModel>;

function AutosaveStatusText({ status }: { status: Model["autosaveStatus"] }) {
  const { t } = useModuleTranslation(stockTransferOrderCatalog);
  return (
    <p
      className={`text-xs text-center ${
        status === "saved"
          ? "text-success-soft-foreground"
          : status === "failed"
            ? "text-destructive"
            : "text-muted-foreground"
      }`}
      data-testid="text-autosave-status"
    >
      {status === "saving"
        ? t("stock-transfer-order.savingDraft")
        : status === "saved"
          ? t("stock-transfer-order.draftSaved")
          : t("stock-transfer-order.draftSaveFailed")}
    </p>
  );
}

export function StockTransferOrderPanel({ model }: { model: Model }) {
  const { t, tNode } = useModuleTranslation(stockTransferOrderCatalog);
  const {
    destinationLocationId,
    locations,
    orderItems,
    totalBales,
    setImportPreview,
    setImportDialogOpen,
    removeFromOrder,
    editVoucherId,
    autosaveStatus,
  } = model;

  return (
    <div className="min-w-0 flex-1 flex flex-col gap-4">
      <MobileAddTransferItem model={model} />

      {destinationLocationId && (
        <Card className="bg-primary/5 border-primary/20">
          <CardContent className="py-3">
            <div className="flex items-center gap-2 text-sm">
              <ArrowRight className="h-4 w-4 text-primary rtl:-scale-x-100" />
              <span className="text-muted-foreground">{t("stock-transfer-order.sendingTo")}</span>
              <span className="font-medium">
                {locations.find((location) => location.id === destinationLocationId)?.name}
              </span>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">{t("stock-transfer-order.transferOrder")}</CardTitle>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <Badge variant="secondary">{tNode("stock-transfer-order.items", { count: orderItems.length })}</Badge>
              <Badge variant="default" className="font-mono">
                {tNode("stock-transfer-order.bales", { totalBales: formatQuantity(totalBales, 0) })}
              </Badge>
              <ImportFromExcelButton setImportPreview={setImportPreview} setImportDialogOpen={setImportDialogOpen} />
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {orderItems.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <Package className="w-8 h-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm hidden md:block phone-land:hidden">
                {t("stock-transfer-order.clickOnQuantitiesOr")}
              </p>
              <p className="text-sm md:hidden phone-land:block">{t("stock-transfer-order.tapAddItemAbove")}</p>
            </div>
          ) : (
            <>
              <div className="max-h-(--workspace-side-list-max-height) overflow-y-auto overscroll-y-contain max-sm:max-h-none">
                <div className="space-y-2">
                  {orderItems.map((item, index) => (
                    <div
                      key={`${item.stockItemId}-${item.sourceLocationId}`}
                      className="flex items-center justify-between gap-2 p-2 rounded-md bg-muted/50"
                      data-testid={`order-item-${index}`}
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{item.stockItemName}</p>
                        <p className="text-xs text-muted-foreground">
                          {tNode("stock-transfer-order.from", {
                            sourceLocationName: item.sourceLocationName,
                            quantity: formatQuantity(item.quantity, 0),
                            uom: item.uom,
                          })}
                        </p>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={voidAsync(() => removeFromOrder(index))}
                        aria-label={t("stock-transfer-order.remove")}
                        data-testid={`button-remove-order-item-${index}`}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-2 border-t space-y-3">
                <div className="flex justify-between text-sm font-medium">
                  <span>{t("stock-transfer-order.totalBales")}</span>
                  <span className="font-mono text-lg">{formatQuantity(totalBales, 0)}</span>
                </div>

                {!editVoucherId && autosaveStatus !== "idle" && <AutosaveStatusText status={autosaveStatus} />}
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function ImportFromExcelButton({
  setImportPreview,
  setImportDialogOpen,
}: {
  setImportPreview: Dispatch<SetStateAction<ImportPreviewRow[]>>;
  setImportDialogOpen: Dispatch<SetStateAction<boolean>>;
}) {
  const { t } = useModuleTranslation(stockTransferOrderCatalog);
  return (
    <Button
      size="icon"
      variant="outline"
      onClick={() => {
        setImportPreview([]);
        setImportDialogOpen(true);
      }}
      data-testid="button-open-import"
      title={t("stock-transfer-order.importFromExcel")}
    >
      <Upload className="h-4 w-4" />
    </Button>
  );
}

function MobileAddTransferItem({ model }: { model: Model }) {
  const { t } = useModuleTranslation(stockTransferOrderCatalog);
  const { mobileSheetOpen, setMobileSheetOpen, mobileQty, setMobileQty, handleMobileAddItem } = model;
  return (
    <div className="lg:hidden phone-land:block">
      <Sheet open={mobileSheetOpen} onOpenChange={setMobileSheetOpen}>
        <Button className="w-full" onClick={() => setMobileSheetOpen(true)} data-testid="button-mobile-add-item">
          <Plus className="h-4 w-4 me-2" />
          {t("stock-transfer-order.addItem")}
        </Button>
        <SheetContent side="bottom" className="h-[85vh] flex flex-col">
          <SheetHeader className="border-b pb-3 shrink-0">
            <SheetTitle>{t("stock-transfer-order.addItemToOrder")}</SheetTitle>
          </SheetHeader>
          <div className="flex-1 overflow-y-auto py-4 space-y-4">
            <MobileStockItemPicker model={model} />

            <MobileSourcePicker model={model} />

            <div className="space-y-2">
              <Label className="text-sm font-medium">{t("stock-transfer-order.quantity")}</Label>
              <NumericInput
                step="0.001"
                min="0"
                placeholder="0"
                value={mobileQty}
                onChange={(event) => setMobileQty(event.target.value)}
                className="font-mono"
                data-testid="input-mobile-qty"
              />
            </div>
          </div>
          <SheetFooter className="border-t pt-3 shrink-0">
            <Button className="w-full" onClick={handleMobileAddItem} data-testid="button-mobile-confirm-add">
              <Plus className="h-4 w-4 me-2" />
              {t("stock-transfer-order.addToOrder")}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}

function MobileStockItemPicker({ model }: { model: Model }) {
  const { t } = useModuleTranslation(stockTransferOrderCatalog);
  const { mobileSearchTerm, setMobileSearchTerm, stockItems, mobileSelectedItemId, setMobileSelectedItemId } = model;
  return (
    <div className="space-y-2">
      <Label className="text-sm font-medium">{t("stock-transfer-order.stockItem")}</Label>
      <SearchField
        placeholder={t("stock-transfer-order.searchStockItems")}
        value={mobileSearchTerm}
        onValueChange={setMobileSearchTerm}
        data-testid="input-mobile-search"
      />
      <div className="max-h-48 overflow-y-auto border rounded-md">
        <div className="p-1 space-y-0.5">
          {stockItems
            .filter((item) => mobileSearchTerm.trim() === "" || searchAny(mobileSearchTerm, item.name, item.code))
            .map((item) => (
              <button
                key={item.id}
                type="button"
                className={cn(
                  "w-full text-start px-3 py-2 rounded-md text-sm transition-colors",
                  mobileSelectedItemId === item.id ? "bg-primary text-primary-foreground" : "hover:bg-muted"
                )}
                onClick={() => setMobileSelectedItemId(item.id)}
                data-testid={`mobile-item-option-${item.id}`}
              >
                <span className="font-medium">{item.name}</span>
                <span className="ms-2 text-xs opacity-70">{item.code}</span>
              </button>
            ))}
        </div>
      </div>
    </div>
  );
}

function MobileSourcePicker({ model }: { model: Model }) {
  const { t } = useModuleTranslation(stockTransferOrderCatalog);
  const { selectedLocations, mobileSourceLocationId, setMobileSourceLocationId } = model;
  return (
    <div className="space-y-2">
      <Label htmlFor="sto-mobile-source" className="text-sm font-medium">
        {t("stock-transfer-order.sourceLocation")}
      </Label>
      {selectedLocations.length === 0 ? (
        <div className="rounded-md border border-dashed px-3 py-2 text-sm text-muted-foreground">
          {t("stock-transfer-order.noSourceLocationsSelected")}
        </div>
      ) : (
        <Select
          value={mobileSourceLocationId?.toString() || ""}
          onValueChange={(value) => setMobileSourceLocationId(parseInt(value))}
        >
          <SelectTrigger id="sto-mobile-source" data-testid="select-mobile-source">
            <SelectValue placeholder={t("stock-transfer-order.pickSourceLocation")} />
          </SelectTrigger>
          <SelectContent>
            {selectedLocations.map((location) => (
              <SelectItem
                key={location.id}
                value={location.id.toString()}
                data-testid={`mobile-source-option-${location.id}`}
              >
                {location.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  );
}
