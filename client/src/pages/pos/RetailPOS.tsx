import { useUnsavedEdits } from "@/hooks/use-unsaved-edits";
import { RotateCcw } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { PosSaleHeader, PosSaleSubmitButton } from "./pos-components/PosSaleHeader";
import { PosSaleScreen } from "./pos-components/PosSaleLayout";
import { RetailExchangeDialog } from "./RetailExchangeDialog";
import { RetailReturnDialog } from "./RetailReturnDialog";
import { RetailApprovalDialog } from "./RetailApprovalDialog";
import { RetailLineAdjustDialog, type LineAdjustment } from "./RetailLineAdjustDialog";
import { useRetailPOSState } from "./useRetailPOSState";
import { RetailPOSPosWorkspaceColumnsSection } from "./RetailPOSPosWorkspaceColumnsSection";
import { RetailPOSPosCheckoutPanel } from "./RetailPOSPosCheckoutPanel";
import { RetailPOSMobileCartBar } from "./RetailPOSMobileCartBar";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

function useGuardedRetailSale() {
  const sale = useRetailPOSState();
  useUnsavedEdits(sale.cart.length > 0 || Boolean(sale.notes?.trim()), sale.saleMutation.isPending);
  return sale;
}

export default function RetailPOS() {
  const { t: mt } = useModuleTranslation(posCatalog);

  const {
    addItem,
    adjustLine,
    approvalMutation,
    approvalRequest,
    canCompleteSale,
    cart,
    creditAmount,
    customer,
    exchangeSale,
    focusScan,
    hasCreditTender,
    isPosRole,
    itemsQuery,
    ladder,
    lastSale,
    lastScan,
    locations,
    notes,
    orderDiscount,
    paymentAccounts,
    settlementAccount,
    printReceipt,
    receiptPaperWidth,
    receiptPortal,
    refreshRetailPos,
    requiresApproval,
    returnDialogOpen,
    saleMutation,
    scanBarcode,
    scanInputRef,
    scanText,
    selectCustomer,
    selectedCompany,
    selectedLocation,
    setAdjustLine,
    setApprovalRequest,
    setCart,
    setExchangeSale,
    setLastSale,
    setLastScan,
    setNotes,
    setSettlementAccount,
    setReceiptPaperWidth,
    setReturnDialogOpen,
    setScanText,
    setSelectedLocation,
    settings,
    total,
    units,
  } = useGuardedRetailSale();
  const { t } = useApplicationLanguage();
  const [editRate, setEditRate] = useState(false);

  if (selectedCompany?.companyType !== "retail") return null;

  return (
    <PosSaleScreen variant="retail">
      {receiptPortal}
      {/* Retail shares the ERP POS header, fields, cart grid and buttons; posting stays on variant-aware retail services. */}
      <PosSaleHeader
        title={mt("pos.retailPOS.pointOfSale")}
        subtitle={t("pos.modern.createSale")}
        actions={
          <>
            <RetailReturnButton disabled={!selectedLocation?.id} onClick={() => setReturnDialogOpen(true)} />
            <PosSaleSubmitButton
              type="button"
              disabled={!canCompleteSale}
              onClick={() => saleMutation.mutate()}
              data-testid="button-save-sale"
              pending={saleMutation.isPending}
              pendingLabel={mt("pos.saving")}
              label={mt("pos.retailPOS.save")}
            />
          </>
        }
      />

      <RetailPOSPosCheckoutPanel
        creditAmount={creditAmount}
        customer={customer}
        hasCreditTender={hasCreditTender}
        isPosRole={isPosRole}
        locations={locations}
        paymentAccounts={paymentAccounts}
        settlementAccount={settlementAccount}
        selectCustomer={selectCustomer}
        selectedLocation={selectedLocation}
        setSettlementAccount={setSettlementAccount}
        setSelectedLocation={setSelectedLocation}
        t={t}
      />

      <RetailPOSPosWorkspaceColumnsSection
        addItem={addItem}
        canCompleteSale={canCompleteSale}
        cart={cart}
        focusScan={focusScan}
        itemsQuery={itemsQuery}
        ladder={ladder}
        lastSale={lastSale}
        lastScan={lastScan}
        notes={notes}
        orderDiscount={orderDiscount}
        printReceipt={printReceipt}
        receiptPaperWidth={receiptPaperWidth}
        requiresApproval={requiresApproval}
        saleMutation={saleMutation}
        scanBarcode={scanBarcode}
        scanInputRef={scanInputRef}
        scanText={scanText}
        selectedLocation={selectedLocation}
        setAdjustLine={(line) => {
          setEditRate(false);
          setAdjustLine(line);
        }}
        onRateAdjust={(line) => {
          setEditRate(true);
          setAdjustLine(line);
        }}
        setCart={setCart}
        setLastScan={setLastScan}
        setNotes={setNotes}
        setReceiptPaperWidth={setReceiptPaperWidth}
        setScanText={setScanText}
        settings={settings}
        total={total}
        units={units}
      />

      {cart.length > 0 && (
        <RetailPOSMobileCartBar
          units={units}
          total={total}
          canCompleteSale={canCompleteSale}
          pending={saleMutation.isPending}
          onComplete={() => saleMutation.mutate()}
        />
      )}

      <RetailLineAdjustDialog
        line={adjustLine}
        initialMode={editRate ? "override" : undefined}
        onClose={() => setAdjustLine(null)}
        onApply={(line, adjustment: LineAdjustment) => {
          setCart((current) =>
            current.map((entry) => (entry.variantId === line.variantId ? { ...entry, ...adjustment } : entry))
          );
          setAdjustLine(null);
          focusScan();
        }}
      />

      <RetailApprovalDialog
        open={approvalRequest.open}
        reasons={approvalRequest.reasons}
        pending={approvalRequest.pending}
        error={approvalRequest.error}
        onClose={() => setApprovalRequest({ open: false, reasons: [], pending: false, error: null })}
        onApprove={(username, password) => {
          setApprovalRequest((current) => ({ ...current, pending: true, error: null }));
          approvalMutation.mutate({ username, password });
        }}
      />

      <RetailReturnDialog
        open={returnDialogOpen}
        locationId={selectedLocation?.id ?? null}
        shiftId={null}
        canOverride={["Admin", "Owner", "Manager", "Developer"].includes(selectedCompany?.role ?? "")}
        onOpenChange={setReturnDialogOpen}
        onExchange={setExchangeSale}
        onPrint={printReceipt}
        onCompleted={async (sale) => {
          // Make the updated sale (with its refund lines) available for reprinting.
          setLastSale(sale);
          await refreshRetailPos();
          focusScan();
        }}
      />
      <RetailExchangeDialog
        sale={exchangeSale}
        locationId={selectedLocation?.id ?? null}
        shiftId={null}
        canOverride={["Admin", "Owner", "Manager", "Developer"].includes(selectedCompany?.role ?? "")}
        onOpenChange={(open) => {
          if (!open) {
            setExchangeSale(null);
            focusScan();
          }
        }}
        onCompleted={async (sale) => {
          setExchangeSale(null);
          setLastSale(sale);
          await refreshRetailPos();
          focusScan();
        }}
      />
    </PosSaleScreen>
  );
}

/** Phones drop the icon so the label stays on one line beside Save. */
function RetailReturnButton({ disabled, onClick }: { disabled: boolean; onClick: () => void }) {
  const { t } = useModuleTranslation(posCatalog);
  return (
    <Button
      type="button"
      variant="outline"
      onClick={onClick}
      disabled={disabled}
      data-testid="retail-open-returns"
      className="max-sm:flex-auto! max-sm:whitespace-nowrap!"
    >
      <RotateCcw className="h-4 w-4 max-sm:hidden" /> {t("pos.retailPOS.returnExchange")}
    </Button>
  );
}
