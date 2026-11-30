// Extracted from ./RetailPOS.tsx to keep that module under the source-size cap.
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { PosWorkspaceColumns } from "./pos-components/PosWorkspaceColumns";
import { PosSaleSubmitButton } from "./pos-components/PosSaleHeader";
import { PosSaleGridWrap, PosSaleNotes, PosSalePanel } from "./pos-components/PosSaleLayout";
import { RetailErpPosItemPicker, RetailErpPosSaleGrid } from "./RetailErpPosWorkspace";
import { RetailLastSaleSummary } from "./RetailPOSPanels";
import { RetailOrderDiscountControl } from "./RetailOrderDiscountControl";
import { money, scanBeep, type CartLine } from "./retailPosTypes";
import { useRetailPOSState } from "./useRetailPOSState";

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
  orderDiscountOpen,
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
  setOrderDiscount,
  setOrderDiscountOpen,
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
  | "orderDiscountOpen"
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
  | "setOrderDiscount"
  | "setOrderDiscountOpen"
  | "setReceiptPaperWidth"
  | "setScanText"
  | "settings"
  | "total"
  | "units"
> & { onRateAdjust: (line: CartLine) => void }) {
  const { t } = useApplicationLanguage();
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
            onIncrease={(line) => {
              const outcome = addItem(line);
              setLastScan(outcome);
              if (outcome.status !== "added") scanBeep(false);
            }}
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
        <div className="mx-3 mb-3 rounded-lg border bg-background p-3" aria-label="Retail checkout">
          <div className="space-y-2 border-t pt-3">
            <RetailOrderDiscountControl
              value={orderDiscount}
              open={orderDiscountOpen}
              onChange={setOrderDiscount}
              onOpenChange={setOrderDiscountOpen}
              disabled={saleMutation.isPending}
            />
            <div className="space-y-1 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Subtotal</span>
                <span data-testid="cart-list-subtotal">
                  {money(ladder?.listSubtotal ?? cart.reduce((sum, line) => sum + line.price * line.cartQuantity, 0))}
                </span>
              </div>
              {Boolean(ladder && ladder.discountTotal > 0) && (
                <>
                  <div className="flex justify-between text-destructive" data-testid="cart-discount-total">
                    <span>Discount</span>
                    <span>-{money(ladder!.discountTotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Net</span>
                    <span>{money(ladder!.subtotal)}</span>
                  </div>
                </>
              )}
              {settings?.taxEnabled && (
                <div className="flex justify-between" data-testid="cart-tax">
                  <span className="text-muted-foreground">
                    {settings.taxLabel}
                    {settings.taxRatePercent
                      ? ` (${settings.taxRatePercent}%${settings.taxInclusive ? ", incl." : ""})`
                      : ""}
                  </span>
                  <span>{money(ladder?.taxAmount ?? 0)}</span>
                </div>
              )}
            </div>
            <div className="flex items-center justify-between border-t pt-2 text-lg font-semibold">
              <span>Total</span>
              <span data-testid="cart-total">{money(total)}</span>
            </div>
            {requiresApproval && (
              <div
                className="rounded-md border border-amber-400 bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
                data-testid="retail-approval-hint"
              >
                Manager approval will be requested when the sale is completed.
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
            pendingLabel="Completing sale…"
            label="Complete Sale"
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
        items={itemsQuery.data ?? []}
        cart={cart}
        loading={itemsQuery.isLoading}
        hasLocation={Boolean(selectedLocation?.id)}
        searchText={scanText}
        onSearchChange={setScanText}
        onBarcodeSubmit={(barcode) => void scanBarcode(barcode)}
        scanInputRef={scanInputRef}
        lastScan={lastScan}
        onPick={(item) => {
          const outcome = addItem(item);
          setLastScan(outcome);
          if (outcome.status !== "added") scanBeep(false);
          focusScan();
        }}
      />
    </PosWorkspaceColumns>
  );
}
