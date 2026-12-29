import type { ChangeRate } from "./RetailRateInput";
// Extracted from ./RetailPOS.tsx to keep that module under the source-size cap.
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { PosWorkspaceColumns } from "./pos-components/PosWorkspaceColumns";
import { PosSaleSubmitButton } from "./pos-components/PosSaleHeader";
import { PosSaleGridWrap, PosSaleNotes, PosSalePanel } from "./pos-components/PosSaleLayout";
import { RetailErpPosItemPicker, RetailErpPosSaleGrid } from "./RetailErpPosWorkspace";
import { RetailLastSaleSummary } from "./RetailPOSPanels";
import { RetailOrderDiscountControl } from "./RetailOrderDiscountControl";
import { RetailCheckoutTotals } from "./RetailCheckoutTotals";
import { money, scanBeep, type RetailPosItem } from "./retailPosTypes";
import { useRetailPOSState } from "./useRetailPOSState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

const NO_ITEMS: RetailPosItem[] = [];

export function RetailPOSPosWorkspaceColumnsSection({
  addItem,
  canCompleteSale,
  cart,
  focusScan,
  itemsQuery,
  ladder,
  lastSale,
  lastScan,
  notes,
  orderDiscount,
  onRateAdjust,
  printReceipt,
  receiptPaperWidth,
  requiresApproval,
  saleMutation,
  scanBarcode,
  scanInputRef,
  scanText,
  selectedLocation,
  setAdjustLine,
  setCart,
  setLastScan,
  setNotes,
  setReceiptPaperWidth,
  setScanText,
  settings,
  total,
  units,
}: Pick<
  ReturnType<typeof useRetailPOSState>,
  | "addItem"
  | "canCompleteSale"
  | "cart"
  | "focusScan"
  | "itemsQuery"
  | "ladder"
  | "lastSale"
  | "lastScan"
  | "notes"
  | "orderDiscount"
  | "printReceipt"
  | "receiptPaperWidth"
  | "requiresApproval"
  | "saleMutation"
  | "scanBarcode"
  | "scanInputRef"
  | "scanText"
  | "selectedLocation"
  | "setAdjustLine"
  | "setCart"
  | "setLastScan"
  | "setNotes"
  | "setReceiptPaperWidth"
  | "setScanText"
  | "settings"
  | "total"
  | "units"
> & { onRateAdjust: ChangeRate }) {
  const { t: mt } = useModuleTranslation(posCatalog);

  const { t } = useApplicationLanguage();
  const addAndReport = (item: Parameters<typeof addItem>[0]) => {
    const outcome = addItem(item);
    setLastScan(outcome);
    if (outcome.status !== "added") scanBeep(false);
  };
  return (
    <PosWorkspaceColumns layout="retail">
      <PosSalePanel className="gap-1">
        <PosSaleGridWrap>
          <RetailErpPosSaleGrid
            cart={cart}
            pricingLines={ladder?.lines ?? []}
            units={units}
            total={total}
            onDecrease={(variantId) =>
              setCart((current) =>
                current.map((line) =>
                  line.variantId === variantId ? { ...line, cartQuantity: Math.max(1, line.cartQuantity - 1) } : line
                )
              )
            }
            onIncrease={addAndReport}
            onAdjust={setAdjustLine}
            onRateAdjust={onRateAdjust}
            onRemove={(variantId) => setCart((current) => current.filter((line) => line.variantId !== variantId))}
          />
        </PosSaleGridWrap>
        <PosSaleNotes
          id="retail-pos-notes"
          label={t("pos.modern.notes")}
          optionalLabel={t("pos.modern.optional")}
          placeholder={t("pos.modern.notesPlaceholder")}
          value={notes}
          maxLength={2000}
          onChange={setNotes}
          testId="retail-pos-notes"
          className="px-3"
        />
        <div
          className="mx-3 mb-3 rounded-lg border bg-background p-3"
          aria-label={mt("pos.retailPOSPosWorkspaceColumnsSection.retailCheckout")}
        >
          <div className="space-y-2 border-t pt-3">
            <RetailOrderDiscountControl
              value={orderDiscount.draft}
              open={orderDiscount.open}
              onChange={orderDiscount.setDraft}
              onOpenChange={orderDiscount.setOpen}
              disabled={saleMutation.isPending}
            />
            <RetailCheckoutTotals cart={cart} ladder={ladder} settings={settings} />
            <div className="flex items-center justify-between border-t pt-2 text-lg font-semibold">
              <span>{mt("pos.retailPOSPosWorkspaceColumnsSection.total")}</span>
              <span data-testid="cart-total">{money(total)}</span>
            </div>
            {requiresApproval && (
              <div
                className="rounded-md border border-warning bg-warning-soft p-2 text-xs text-warning-soft-foreground"
                data-testid="retail-approval-hint"
              >
                {mt("pos.retailPOSPosWorkspaceColumnsSection.managerApprovalWillBeRequestedWhen")}
              </div>
            )}
          </div>

          <PosSaleSubmitButton
            type="button"
            size="lg"
            className="mt-3 h-11 w-full"
            disabled={!canCompleteSale}
            onClick={() => saleMutation.mutate()}
            pending={saleMutation.isPending}
            pendingLabel={mt("pos.completingSale")}
            label={mt("pos.retailPOSPosWorkspaceColumnsSection.completeSale")}
          />
          {lastSale && (
            <RetailLastSaleSummary
              sale={lastSale}
              onPrint={() => printReceipt(lastSale)}
              paperWidth={receiptPaperWidth}
              onPaperWidthChange={setReceiptPaperWidth}
            />
          )}
        </div>
      </PosSalePanel>
      <RetailErpPosItemPicker
        items={itemsQuery.data ?? NO_ITEMS}
        cart={cart}
        loading={itemsQuery.isLoading}
        onRetry={itemsQuery.isError ? () => void itemsQuery.refetch() : undefined}
        hasLocation={Boolean(selectedLocation?.id)}
        searchText={scanText}
        onSearchChange={setScanText}
        onBarcodeSubmit={(barcode) => void scanBarcode(barcode)}
        scanInputRef={scanInputRef}
        lastScan={lastScan}
        onPick={(item) => {
          addAndReport(item);
          focusScan();
        }}
      />
    </PosWorkspaceColumns>
  );
}
