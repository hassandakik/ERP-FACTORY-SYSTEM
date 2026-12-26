/**
 * Mobile-only surfaces of the Factory POS page: the product browse sheet, the
 * row edit sheet, the add FAB and the sticky save bar.
 *
 * Split out of FactoryPOS.tsx unchanged, including the Enter-to-add barcode
 * shortcut in the browse sheet and the sticky bar's net-vs-gross label.
 */
import { Check, ChevronRight, Plus, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { MobileBarcodeScanner } from "@/components/MobileBarcodeScanner";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { formatNum } from "./utils";
import type { FactoryPosModel } from "./useFactoryPosModel";
import { phoneActionBarClasses } from "@/components/ui/phone-action-bar";
import { cn } from "@/lib/utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

function MobileBrowseSheet({ model }: { model: FactoryPosModel }) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  const { ccPrefix, mobileFilteredInventory } = model;
  return (
    <Sheet open={model.mobileBrowseOpen} onOpenChange={model.setMobileBrowseOpen}>
      <SheetContent side="bottom" className="h-[80vh] flex flex-col">
        <div className="pb-3 border-b">
          <SheetTitle className="text-base mb-3">{t("factory-sales.addProduct")}</SheetTitle>
          <div className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder={t("factory-sales.scanBarcodeOrSearch")}
                value={model.mobileBrowseSearch}
                onChange={(e) => model.setMobileBrowseSearch(e.target.value)}
                onKeyDown={model.handleMobileSearchKeyDown}
                className="ps-9"
                autoFocus
              />
            </div>
            <MobileBarcodeScanner
              onScan={(code) => model.scanProductFromCamera(code, true)}
              disabled={!model.locationId}
            />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto space-y-1 pt-3">
          {!model.locationId ? (
            <div className="text-center text-muted-foreground text-sm py-8">
              {t("factory-sales.selectALocationFirst")}
            </div>
          ) : mobileFilteredInventory.length === 0 ? (
            <div className="text-center text-muted-foreground text-sm py-8">{t("factory-sales.noProductsInStock")}</div>
          ) : (
            mobileFilteredInventory.map((item) => {
              const price = parseFloat(item.sellingPrice || "0");
              return (
                <button
                  key={item.productId}
                  onClick={() => model.addProductFromMobile(item)}
                  className="w-full text-start rounded-md px-3 py-2.5 border hover-elevate active-elevate-2 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{item.productName}</div>
                    <div className="text-xs text-muted-foreground">
                      {tNode("factory-sales.stock2", {
                        quantity: item.quantity,
                        value: price > 0 ? ` · ${ccPrefix}${formatNum(price)}` : "",
                      })}
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0 rtl:-scale-x-100" />
                </button>
              );
            })
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function MobileRowEditSheet({ model }: { model: FactoryPosModel }) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  const { mobileRow, mobileRowEditIdx, ccPrefix } = model;
  return (
    <Sheet open={model.mobileRowEditOpen} onOpenChange={model.setMobileRowEditOpen}>
      <SheetContent side="bottom" className="h-auto">
        {mobileRow && mobileRowEditIdx !== null && (
          <>
            <div className="pb-3 border-b">
              <SheetTitle className="text-base truncate">{mobileRow.productName}</SheetTitle>
              {mobileRow.articleCode && <div className="text-xs text-muted-foreground">{mobileRow.articleCode}</div>}
            </div>
            <div className="space-y-4 pt-4">
              <div className="space-y-1.5">
                <Label htmlFor="mobile-row-quantity" className="text-sm font-medium">
                  {tNode("factory-sales.quantityMax", { availableQty: mobileRow.availableQty || "∞" })}
                </Label>
                <NumericInput
                  id="mobile-row-quantity"
                  inputMode="decimal"
                  value={mobileRow.quantity}
                  readOnly={!!mobileRow.refSacReference}
                  onChange={(e) => model.updateRow(mobileRowEditIdx, "quantity", e.target.value)}
                  className="text-end font-mono h-12 text-lg"
                  style={{ fontSize: "18px" }}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="mobile-row-price" className="text-sm font-medium">
                  {tNode("factory-sales.unitPrice", { currencyCode: model.currencyCode })}
                </Label>
                <NumericInput
                  id="mobile-row-price"
                  inputMode="decimal"
                  value={mobileRow.unitPrice}
                  readOnly={!!mobileRow.refSacReference}
                  onChange={(e) => model.updateRow(mobileRowEditIdx, "unitPrice", e.target.value)}
                  className="text-end font-mono h-12 text-lg"
                  placeholder="0"
                  style={{ fontSize: "18px" }}
                />
              </div>
              <div className="rounded-md bg-muted/30 border px-3 py-2.5 flex items-center justify-between">
                <span className="text-sm text-muted-foreground">{t("factory-sales.amount")}</span>
                <span className="text-lg font-semibold font-mono">
                  {ccPrefix}
                  {formatNum(mobileRow.quantity * mobileRow.unitPrice)}
                </span>
              </div>
              <div className="flex gap-2 pt-1 pb-2">
                <Button
                  variant="destructive"
                  size="sm"
                  className="flex-1"
                  onClick={() => {
                    model.deleteRow(mobileRowEditIdx);
                    model.setMobileRowEditOpen(false);
                  }}
                >
                  <Trash2 className="h-4 w-4 me-1.5" />
                  {t("factory-sales.remove")}
                </Button>
                <Button size="sm" className="flex-1" onClick={() => model.setMobileRowEditOpen(false)}>
                  <Check className="h-4 w-4 me-1.5" />
                  {t("factory-sales.done")}
                </Button>
              </div>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

export function FactoryPosMobileSheets({ model }: { model: FactoryPosModel }) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  const { ccPrefix, validRows, totalQty, totalWeight, total, netTotal, totalExpenseAmount } = model;
  return (
    <>
      <MobileBrowseSheet model={model} />
      <MobileRowEditSheet model={model} />

      {/* ── MOBILE: Sticky save bar, with Add product beside Save (a floating "+" here covered Save) ── */}
      <div data-phone-action-bar="true" className={cn(phoneActionBarClasses, "flex items-center gap-2 pt-2 md:hidden")}>
        <div className="flex-1 min-w-0">
          <div className="text-xs text-muted-foreground">
            {tNode("factory-sales.itemsQty", {
              count: validRows.length,
              totalQty,
              value:
                totalWeight > 0 ? ` ${t("factory-sales.kg9", { totalWeight: String(formatNum(totalWeight)) })}` : "",
            })}
          </div>
          <div className="text-base font-semibold font-mono leading-tight" data-testid="text-sticky-total">
            {totalExpenseAmount > 0
              ? t("factory-sales.net", { ccPrefix: String(ccPrefix), netTotal: String(formatNum(netTotal)) })
              : `${ccPrefix}${formatNum(total)}`}
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="h-10 w-10 shrink-0"
          onClick={model.openMobileBrowse}
          data-testid="button-mobile-fab-add"
          aria-label={t("factory-sales.addProduct2")}
        >
          <Plus className="h-5 w-5" />
        </Button>
        <Button
          onClick={model.handleSubmit}
          disabled={
            model.saleMutation.isPending ||
            model.editMutation.isPending ||
            model.refSacScanning ||
            !!model.editSaleData?.hasRefSacs ||
            validRows.length === 0
          }
          className="shrink-0 h-10 px-5"
          data-testid="button-mobile-sticky-save"
        >
          {model.saleMutation.isPending ? (
            "..."
          ) : (
            <>
              <Check className="h-4 w-4 me-1.5" />
              {model.editSaleId ? t("factory-sales.update") : t("factory-sales.save")}
            </>
          )}
        </Button>
      </div>
    </>
  );
}
