import type { OrderBale } from "./FactoryInvoiceCreateTypes";
import { Button } from "@/components/ui/button";
import { FactoryMobileActionBar } from "@/components/ui/factory-mobile";
import { Badge } from "@/components/ui/badge";
import { PackageCheck } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PageHeader } from "@/components/PageHeader";
import { useFactoryInvoiceCreateState } from "./useFactoryInvoiceCreateState";
import { FactoryInvoiceCreateSection } from "./FactoryInvoiceCreateSection";
import { FactoryInvoiceCreateContent } from "./FactoryInvoiceCreateContent";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

export default function FactoryInvoiceCreate() {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  const {
    activeProforma,
    addBaleMutation,
    addChargeMutation,
    bales,
    chargeAmount,
    chargeLedgerAccountId,
    chargeName,
    chargeType,
    charges,
    customerId,
    customers,
    finalizeMutation,
    freightCharges,
    grandTotal,
    groupedBales,
    handleAddCharge,
    handleCustomerChange,
    handleDateChange,
    handleScan,
    ledgerAccounts,
    locations,
    orderDate,
    orderDetail,
    orderId,
    otherCharges,
    proformaSummaries,
    relinkVouchersMutation,
    removeBaleMutation,
    removeChargeMutation,
    repriceMutation,
    scanCode,
    scanInputClass,
    scannerRef,
    selectedCustomerId,
    selectedLocationId,
    setChargeAmount,
    setChargeLedgerAccountId,
    setChargeName,
    setChargeType,
    setScanCode,
    setSelectedLocationId,
    setShowFinalizeDialog,
    showFinalizeDialog,
    subtotal,
  } = useFactoryInvoiceCreateState();

  return (
    <div
      className={`flex h-full flex-col sm:p-4 lg:p-6 ${bales.length > 0 ? "pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:pb-4 lg:pb-6" : ""}`}
    >
      <div className="flex items-center justify-between gap-4 mb-4">
        <div>
          <PageHeader title={t("factory-sales.createInvoice")} subtitle={t("factory-sales.posStyleBaleSales")} />
        </div>
        {orderId && (
          <Badge variant="secondary" data-testid="badge-draft-order">
            {tNode("factory-sales.draft2", { orderId })}
          </Badge>
        )}
      </div>

      <div className="flex flex-col lg:flex-row gap-4 flex-1 min-h-0">
        <FactoryInvoiceCreateContent
          activeProforma={activeProforma}
          bales={bales}
          groupedBales={groupedBales}
          removeBaleMutation={removeBaleMutation}
          subtotal={subtotal}
        />

        <FactoryInvoiceCreateSection
          activeProforma={activeProforma}
          addBaleMutation={addBaleMutation}
          addChargeMutation={addChargeMutation}
          bales={bales}
          chargeAmount={chargeAmount}
          chargeLedgerAccountId={chargeLedgerAccountId}
          chargeName={chargeName}
          chargeType={chargeType}
          charges={charges}
          customerId={customerId}
          customers={customers}
          finalizeMutation={finalizeMutation}
          freightCharges={freightCharges}
          grandTotal={grandTotal}
          handleAddCharge={handleAddCharge}
          handleCustomerChange={handleCustomerChange}
          handleDateChange={handleDateChange}
          handleScan={handleScan}
          ledgerAccounts={ledgerAccounts}
          locations={locations}
          orderDate={orderDate}
          orderDetail={orderDetail}
          orderId={orderId}
          otherCharges={otherCharges}
          proformaSummaries={proformaSummaries}
          relinkVouchersMutation={relinkVouchersMutation}
          removeChargeMutation={removeChargeMutation}
          repriceMutation={repriceMutation}
          scanCode={scanCode}
          scanInputClass={scanInputClass}
          scannerRef={scannerRef}
          selectedCustomerId={selectedCustomerId}
          selectedLocationId={selectedLocationId}
          setChargeAmount={setChargeAmount}
          setChargeLedgerAccountId={setChargeLedgerAccountId}
          setChargeName={setChargeName}
          setChargeType={setChargeType}
          setScanCode={setScanCode}
          setSelectedLocationId={setSelectedLocationId}
          setShowFinalizeDialog={setShowFinalizeDialog}
          subtotal={subtotal}
        />
      </div>

      {/* Phones: the finalize action stays reachable above the home indicator while bales are scanned. */}
      {bales.length > 0 && (
        <FactoryMobileActionBar
          className="min-[360px]:grid-cols-1 sm:hidden"
          data-testid="invoice-create-mobile-actions"
        >
          <Button
            size="lg"
            onClick={() => setShowFinalizeDialog(true)}
            disabled={!orderId || finalizeMutation.isPending}
            data-testid="button-finalize-mobile"
          >
            <PackageCheck className="me-2 h-5 w-5" />
            {tNode("factory-sales.finalizeInvoice", {
              grandTotal: formatNumber(grandTotal, { minimumFractionDigits: 0, maximumFractionDigits: 2 }),
            })}
          </Button>
        </FactoryMobileActionBar>
      )}

      <Dialog open={showFinalizeDialog} onOpenChange={setShowFinalizeDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("factory-sales.finalizeInvoice2")}</DialogTitle>
          </DialogHeader>
          <div className="py-4">
            <p className="mb-4">
              {tNode("factory-sales.areYouSureYou", {
                legalName: (
                  <span className="font-semibold">{customers.find((c) => c.id === customerId)?.legalName}</span>
                ),
              })}
            </p>
            <FinalizeTotals bales={bales} grandTotal={grandTotal} />
            <p className="text-sm text-muted-foreground mt-4 italic">{t("factory-sales.finalizingWillAssignThe")}</p>
          </div>
          <FinalizeActions setShowFinalizeDialog={setShowFinalizeDialog} finalizeMutation={finalizeMutation} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function GrandTotalSection({
  grandTotal,
}: {
  grandTotal: ReturnType<typeof useFactoryInvoiceCreateState>["grandTotal"];
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="flex justify-between font-bold border-t pt-2">
      <span>{t("factory-sales.grandTotal2")}</span>
      <span className="font-mono">
        {formatNumber(grandTotal, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
      </span>
    </div>
  );
}

function FinalizeTotals({ bales, grandTotal }: { bales: OrderBale[]; grandTotal: number }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="bg-muted p-4 rounded-lg space-y-2">
      <div className="flex justify-between">
        <span>{t("factory-sales.totalBales2")}</span>
        <span className="font-mono">{bales.length}</span>
      </div>
      <GrandTotalSection grandTotal={grandTotal} />
    </div>
  );
}

function FinalizeActions({
  setShowFinalizeDialog,
  finalizeMutation,
}: {
  setShowFinalizeDialog: (value: boolean) => void;
  finalizeMutation: { isPending: boolean; mutate: () => void };
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="flex justify-end gap-3">
      <Button variant="outline" onClick={() => setShowFinalizeDialog(false)} data-testid="button-cancel-finalize">
        {t("factory-sales.cancel")}
      </Button>
      <Button
        onClick={() => finalizeMutation.mutate()}
        disabled={finalizeMutation.isPending}
        data-testid="button-confirm-finalize"
      >
        {t("factory-sales.confirmFinalize")}
      </Button>
    </div>
  );
}
