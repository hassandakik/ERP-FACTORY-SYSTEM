// Extracted from ./FactoryInvoiceCreate.tsx to keep that module under the source-size cap.
import { Button } from "@/components/ui/button";
import { MobileBarcodeScanner } from "@/components/MobileBarcodeScanner";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Calculator, FileText, MapPin, PackageCheck, RefreshCw, ScanLine } from "lucide-react";
import { useFactoryInvoiceCreateState } from "./useFactoryInvoiceCreateState";
import { InvoiceSectionTitle } from "./InvoiceSectionTitle";
import { FactoryInvoiceCreateSectionCard } from "./FactoryInvoiceCreateSectionCard";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

const labelFor = (htmlFor: string) => ({ htmlFor, className: "text-sm font-medium mb-1 block" });
const DATE_INPUT = { id: "invoice-create-date", type: "date" } as const;
const SCAN_INPUT = { id: "invoice-create-scan", "data-testid": "input-scan-code" } as const;

export function FactoryInvoiceCreateSection({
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
  subtotal,
}: Pick<
  ReturnType<typeof useFactoryInvoiceCreateState>,
  | "activeProforma"
  | "addBaleMutation"
  | "addChargeMutation"
  | "bales"
  | "chargeAmount"
  | "chargeLedgerAccountId"
  | "chargeName"
  | "chargeType"
  | "charges"
  | "customerId"
  | "customers"
  | "finalizeMutation"
  | "freightCharges"
  | "grandTotal"
  | "handleAddCharge"
  | "handleCustomerChange"
  | "handleDateChange"
  | "handleScan"
  | "ledgerAccounts"
  | "locations"
  | "orderDate"
  | "orderDetail"
  | "orderId"
  | "otherCharges"
  | "proformaSummaries"
  | "relinkVouchersMutation"
  | "removeChargeMutation"
  | "repriceMutation"
  | "scanCode"
  | "scanInputClass"
  | "scannerRef"
  | "selectedCustomerId"
  | "selectedLocationId"
  | "setChargeAmount"
  | "setChargeLedgerAccountId"
  | "setChargeName"
  | "setChargeType"
  | "setScanCode"
  | "setSelectedLocationId"
  | "setShowFinalizeDialog"
  | "subtotal"
>) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  const renderMobileBarcodeScanner = () => (
    <div className="rounded-lg border bg-muted/30 p-3 sm:col-span-2">
      <label htmlFor="invoice-create-scan" className="text-sm font-medium mb-1 block">
        <ScanLine className="inline h-3 w-3 me-1" />
        {t("factory-sales.scanBale")}
      </label>
      <Input
        ref={scannerRef}
        value={scanCode}
        onChange={(e) => setScanCode(e.target.value)}
        onKeyDown={handleScan}
        placeholder={t("factory-sales.scanOrTypeBale")}
        disabled={!orderId || !selectedLocationId}
        className={scanInputClass}
        {...SCAN_INPUT}
      />
      <MobileBarcodeScanner
        onScan={(code) => {
          if (orderId && selectedLocationId && !addBaleMutation.isPending) {
            addBaleMutation.mutate({ scanCode: code, locationId: parseInt(selectedLocationId) });
          }
        }}
        disabled={!orderId || !selectedLocationId || addBaleMutation.isPending}
      />
      {(!orderId || !selectedLocationId) && (
        <p className="text-xs text-muted-foreground mt-1">
          {!orderId ? t("factory-sales.selectACustomerWith") : t("factory-sales.selectALocationTo")}
        </p>
      )}
    </div>
  );
  return (
    <div className="lg:w-[40%] flex flex-col gap-4">
      <Card className="grid gap-4 p-4 sm:grid-cols-2 [&>*]:min-w-0">
        <InvoiceSectionTitle icon={FileText} className="sm:col-span-2">
          {t("factory-sales.invoiceDetails")}
        </InvoiceSectionTitle>
        <div>
          <label {...labelFor("invoice-create-customer")}>{t("factory-sales.customer")}</label>
          <Select value={selectedCustomerId} onValueChange={handleCustomerChange} disabled={!!orderId}>
            <SelectTrigger id="invoice-create-customer" data-testid="select-customer">
              <SelectValue placeholder={t("factory-sales.selectCustomer")} />
            </SelectTrigger>
            <SelectContent>
              {customers.map((c) => (
                <SelectItem key={c.id} value={c.id.toString()} data-testid={`select-customer-option-${c.id}`}>
                  {c.legalName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div>
          <label {...labelFor("invoice-create-date")}>{t("factory-sales.date")}</label>
          <Input
            {...DATE_INPUT}
            value={orderDate}
            onChange={(e) => handleDateChange(e.target.value)}
            data-testid="input-order-date"
          />
        </div>

        {activeProforma && (
          <div className="flex items-center gap-2 sm:col-span-2">
            <Badge
              variant="success"
              className="no-default-hover-elevate no-default-active-elevate"
              data-testid="badge-active-proforma"
            >
              {activeProforma.name}
            </Badge>
            <span className="text-sm text-muted-foreground">
              {tNode("factory-sales.priceLines", { count: activeProforma.lines.length })}
            </span>
          </div>
        )}

        {customerId && !activeProforma && proformaSummaries.length === 0 && (
          <p className="text-sm text-destructive sm:col-span-2" data-testid="text-no-proforma">
            {t("factory-sales.noActiveProformaFound")}
          </p>
        )}

        <div className="sm:col-span-2">
          <label htmlFor="invoice-create-location" className="text-sm font-medium mb-1 block">
            <MapPin className="inline h-3 w-3 me-1" />
            {t("factory-sales.pickingLocation")}
          </label>
          <Select value={selectedLocationId} onValueChange={setSelectedLocationId}>
            <SelectTrigger id="invoice-create-location" data-testid="select-location">
              <SelectValue placeholder={t("factory-sales.selectLocation")} />
            </SelectTrigger>
            <SelectContent>
              {locations.map((loc) => (
                <SelectItem key={loc.id} value={loc.id.toString()} data-testid={`select-location-option-${loc.id}`}>
                  {loc.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {renderMobileBarcodeScanner()}
      </Card>

      <FactoryInvoiceCreateSectionCard
        addChargeMutation={addChargeMutation}
        chargeAmount={chargeAmount}
        chargeLedgerAccountId={chargeLedgerAccountId}
        chargeName={chargeName}
        charges={charges}
        chargeType={chargeType}
        handleAddCharge={handleAddCharge}
        ledgerAccounts={ledgerAccounts}
        orderDetail={orderDetail}
        orderId={orderId}
        relinkVouchersMutation={relinkVouchersMutation}
        removeChargeMutation={removeChargeMutation}
        setChargeAmount={setChargeAmount}
        setChargeLedgerAccountId={setChargeLedgerAccountId}
        setChargeName={setChargeName}
        setChargeType={setChargeType}
      />

      <Card className="p-4 space-y-2">
        <InvoiceSectionTitle icon={Calculator}>{t("factory-sales.invoiceSummary")}</InvoiceSectionTitle>
        <SubtotalSection subtotal={subtotal} />
        <div className="flex items-center justify-between gap-2 text-sm">
          <span>{t("factory-sales.freight")}</span>
          <span className="font-mono" data-testid="text-summary-freight">
            {formatNumber(freightCharges, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 text-sm">
          <span>{t("factory-sales.otherCharges")}</span>
          <span className="font-mono" data-testid="text-summary-other">
            {formatNumber(otherCharges, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
          </span>
        </div>
        <div className="border-t pt-2 flex items-center justify-between gap-2">
          <span className="font-semibold">{t("factory-sales.grandTotal")}</span>
          <span className="text-xl font-bold tabular-nums text-primary" data-testid="text-grand-total">
            {formatNumber(grandTotal, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
          <span>{t("factory-sales.totalBales")}</span>
          <span data-testid="text-total-bales">{bales.length}</span>
        </div>
      </Card>

      {orderId && bales.length > 0 && (
        <Button
          variant="outline"
          className="w-full"
          onClick={() => repriceMutation.mutate()}
          disabled={repriceMutation.isPending}
          data-testid="button-apply-prices"
        >
          <RefreshCw className={`me-2 h-4 w-4 ${repriceMutation.isPending ? "animate-spin" : ""}`} />
          {t("factory-sales.applyCurrentPrices")}
        </Button>
      )}

      <Button
        className={`w-full ${bales.length > 0 ? "hidden sm:inline-flex" : ""}`}
        size="lg"
        onClick={() => setShowFinalizeDialog(true)}
        disabled={!orderId || bales.length === 0 || finalizeMutation.isPending}
        data-testid="button-finalize"
      >
        <PackageCheck className="me-2 h-5 w-5" />
        {t("factory-sales.finalizeInvoice2")}
      </Button>
    </div>
  );
}

function SubtotalSection({ subtotal }: { subtotal: number }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="flex items-center justify-between gap-2 text-sm">
      <span>{t("factory-sales.subtotal")}</span>
      <span className="font-mono" data-testid="text-summary-subtotal">
        {formatNumber(subtotal, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
      </span>
    </div>
  );
}
