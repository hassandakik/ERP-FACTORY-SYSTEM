import { useEffect } from "react";
import { cartQuantityActions } from "./RetailQuantityInput";
import type { ChangeRate } from "./RetailRateInput";
// Extracted from ./RetailPOS.tsx to keep that module under the source-size cap.
import { RetailSaleExtras, RetailSaleTitle, useRetailShortcuts, type CustomerProps } from "./RetailSaleExtras";
import { PosWorkspaceColumns } from "./pos-components/PosWorkspaceColumns";
import { PosSaleSubmitButton } from "./pos-components/PosSaleHeader";
import { PosSaleGridWrap, PosSalePanel } from "./pos-components/PosSaleLayout";
import { RetailErpPosItemPicker, RetailErpPosSaleGrid } from "./RetailErpPosWorkspace";
import { RetailLastSaleSummary } from "./RetailPOSPanels";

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
  ...customerProps
}: CustomerProps &
  Pick<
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

  useRetailShortcuts();
  useEffect(() => {
    if (lastScan?.status !== "added" || lastScan.warning) return;
    const timer = window.setTimeout(() => setLastScan(null), 2800);
    return () => window.clearTimeout(timer);
  }, [lastScan, setLastScan]);
  const addAndReport = (item: Parameters<typeof addItem>[0]) => {
    const outcome = addItem(item);
    setLastScan(outcome);
    if (outcome.status !== "added") scanBeep(false);
  };
  return (
    <PosWorkspaceColumns layout="retail">
      <RetailErpPosItemPicker
        browse={itemsQuery.browse}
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
      <PosSalePanel className="gap-1">
        <RetailSaleTitle units={units} {...customerProps} />
        <PosSaleGridWrap>
          <RetailErpPosSaleGrid
            cart={cart}
            pricingLines={ladder?.lines ?? []}
            units={units}
            total={total}
            {...cartQuantityActions(setCart, focusScan)}
            onIncrease={addAndReport}
            onAdjust={setAdjustLine}
            onRateAdjust={onRateAdjust}
            onRemove={(variantId) => setCart((current) => current.filter((line) => line.variantId !== variantId))}
          />
        </PosSaleGridWrap>
        <div
          className="retail-payment px-4 pb-4"
          aria-label={mt("pos.retailPOSPosWorkspaceColumnsSection.retailCheckout")}
        >
          <div className="space-y-2">
            <RetailSaleExtras
              notes={notes}
              setNotes={setNotes}
              orderDiscount={orderDiscount}
              pending={saleMutation.isPending}
            />
            {(settings?.taxEnabled || !!ladder?.discountTotal) && (
              <RetailCheckoutTotals cart={cart} ladder={ladder} settings={settings} />
            )}
            <div className="flex items-center justify-between border-t pt-2 text-xl font-semibold">
              <span>{mt("pos.retailPOSPosWorkspaceColumnsSection.total")}</span>
              <span className="text-3xl font-bold tabular-nums" data-testid="cart-total">
                {money(total)}
              </span>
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
            data-testid="button-save-sale"
            className="mt-3 hidden h-14 w-full rounded-xl text-lg xl:flex"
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
    </PosWorkspaceColumns>
  );
}
