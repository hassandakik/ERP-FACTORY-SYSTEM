// Extracted from ./RetailSupplierImportDialogView.tsx
import { FileText } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectContent, SelectItem, SelectTrigger, SelectValue, Select } from "@/components/ui/select";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { SupplierPurchaseResult } from "@/pages/retail/retailSupplierImportTypes";
import type { SupplierOption } from "@/pages/retail/retailSupplierImportTypes";
import type { Location } from "@/pages/retail/retailInventoryTypes";
import type { RefObject } from "react";

export function RetailSupplierImportDetailsFields({
  supplierId,
  setSupplierId,
  setPurchaseResult,
  setImportKey,
  suppliers,
  suppliersFailed,
  locationId,
  setLocationId,
  locations,
  locationsFailed,
  invoiceReference,
  setInvoiceReference,
  invoiceDate,
  setInvoiceDate,
  currency,
  setCurrency,
  partialReceipt,
  setPartialReceipt,
  setDeliveryReference,
  setPostingError,
  deliveryReference,
  setInvoiceFile,
  setInvoiceFileError,
  uploadedInvoiceCache,
  invoiceFile,
  invoiceFileError,
  needsRate,
  exchangeRate,
  setExchangeRate,
  validRate,
}: {
  supplierId: string;
  setSupplierId: Dispatch<SetStateAction<string>>;
  setPurchaseResult: Dispatch<SetStateAction<SupplierPurchaseResult | null>>;
  setImportKey: Dispatch<SetStateAction<string>>;
  suppliers: SupplierOption[];
  suppliersFailed: boolean;
  locationId: string;
  setLocationId: Dispatch<SetStateAction<string>>;
  locations: Location[];
  locationsFailed: boolean;
  invoiceReference: string;
  setInvoiceReference: Dispatch<SetStateAction<string>>;
  invoiceDate: string;
  setInvoiceDate: Dispatch<SetStateAction<string>>;
  currency: string;
  setCurrency: Dispatch<SetStateAction<string>>;
  partialReceipt: boolean;
  setPartialReceipt: Dispatch<SetStateAction<boolean>>;
  setDeliveryReference: Dispatch<SetStateAction<string>>;
  setPostingError: Dispatch<SetStateAction<string>>;
  deliveryReference: string;
  setInvoiceFile: Dispatch<SetStateAction<File | null>>;
  setInvoiceFileError: Dispatch<SetStateAction<string>>;
  uploadedInvoiceCache: RefObject<{ file: File; id: number } | null>;
  invoiceFile: File | null;
  invoiceFileError: string;
  needsRate: boolean;
  exchangeRate: string;
  setExchangeRate: Dispatch<SetStateAction<string>>;
  validRate: boolean;
}) {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <div className="space-y-1.5">
        <Label htmlFor="retail-import-supplier">Supplier *</Label>
        <Select
          value={supplierId || "__none__"}
          onValueChange={(v) => {
            setSupplierId(v === "__none__" ? "" : v);
            setPurchaseResult(null);
            setImportKey(`retail-supplier-${crypto.randomUUID()}`);
          }}
        >
          <SelectTrigger id="retail-import-supplier" className="h-10 w-full text-sm">
            <SelectValue placeholder="Select an existing supplier" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__none__">Select an existing supplier</SelectItem>
            {suppliers.map((supplier) => (
              <SelectItem key={supplier.id} value={String(supplier.id)}>
                {supplier.legalName || supplier.name || supplier.code || `Supplier #${supplier.id}`}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {suppliersFailed && <p className="text-xs text-destructive">Suppliers could not be loaded.</p>}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="retail-import-location">Receiving location *</Label>
        <Select
          value={locationId || "__none__"}
          onValueChange={(v) => {
            setLocationId(v === "__none__" ? "" : v);
            setPurchaseResult(null);
            setImportKey(`retail-supplier-${crypto.randomUUID()}`);
          }}
        >
          <SelectTrigger id="retail-import-location" className="h-10 w-full text-sm">
            <SelectValue placeholder="Select a stock location" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__none__">Select a stock location</SelectItem>
            {locations
              .filter((location) => location.active !== false)
              .map((location) => (
                <SelectItem key={location.id} value={String(location.id)}>
                  {location.name} ({location.code})
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
        {locationsFailed && <p className="text-xs text-destructive">Locations could not be loaded.</p>}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="retail-import-invoice">
          Supplier invoice / reference {partialReceipt ? "*" : "(optional)"}
        </Label>
        <Input
          id="retail-import-invoice"
          value={invoiceReference}
          onChange={(event) => {
            setInvoiceReference(event.target.value);
            setPurchaseResult(null);
            setImportKey(`retail-supplier-${crypto.randomUUID()}`);
          }}
          placeholder={partialReceipt ? "INV-0001" : "Auto-generated if left blank"}
          maxLength={100}
        />
        <p className="text-xs text-muted-foreground">
          {partialReceipt
            ? "Enter the original invoice reference for all deliveries of this invoice."
            : "Leave blank for a generated receipt reference. Enter the supplier invoice number if available to prevent duplicate invoices across separate imports."}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="retail-import-date">Receipt date *</Label>
          <Input
            id="retail-import-date"
            type="date"
            value={invoiceDate}
            onChange={(event) => {
              setInvoiceDate(event.target.value);
              setPurchaseResult(null);
              setImportKey(`retail-supplier-${crypto.randomUUID()}`);
            }}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="retail-import-currency">Invoice currency</Label>
          <Select
            value={currency}
            onValueChange={(v) => {
              setCurrency(v);
              setPurchaseResult(null);
              setImportKey(`retail-supplier-${crypto.randomUUID()}`);
            }}
          >
            <SelectTrigger id="retail-import-currency" className="h-10 w-full text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {["USD", "EUR", "CDF", "CFA", "GBP", "AUD"].map((code) => (
                <SelectItem key={code} value={code}>
                  {code}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="space-y-2 md:col-span-2">
        <label htmlFor="retail-supplier-partial" className="flex cursor-pointer items-start gap-2 text-sm">
          <input
            id="retail-supplier-partial"
            type="checkbox"
            className="mt-1"
            checked={partialReceipt}
            onChange={(event) => {
              setPartialReceipt(event.target.checked);
              setDeliveryReference("");
              setPurchaseResult(null);
              setPostingError("");
              setImportKey(`retail-supplier-${crypto.randomUUID()}`);
            }}
          />
          <span>
            <strong>Partial delivery against this supplier invoice</strong>
            <span className="block text-xs text-muted-foreground">
              Use only the actually received units in this Excel file. Each shipment needs a unique delivery reference;
              earlier delivered stock and debt remain unchanged.
            </span>
          </span>
        </label>
        {partialReceipt && (
          <div className="space-y-1">
            <Label htmlFor="retail-supplier-delivery">Delivery / packing list reference *</Label>
            <Input
              id="retail-supplier-delivery"
              value={deliveryReference}
              maxLength={100}
              placeholder="DELIVERY-001"
              onChange={(event) => {
                setDeliveryReference(event.target.value);
                setPurchaseResult(null);
                setPostingError("");
                setImportKey(`retail-supplier-${crypto.randomUUID()}`);
              }}
            />
          </div>
        )}
      </div>
      <div className="space-y-1.5 md:col-span-2">
        <Label htmlFor="retail-supplier-invoice-file">Supplier invoice attachment (optional)</Label>
        <Input
          id="retail-supplier-invoice-file"
          type="file"
          accept=".pdf,.jpg,.jpeg,.png"
          onChange={(event) => {
            const file = event.target.files?.[0] ?? null;
            const valid =
              !file ||
              (/\.(pdf|jpe?g|png)$/i.test(file.name) &&
                ["application/pdf", "image/jpeg", "image/png"].includes(file.type) &&
                file.size > 0 &&
                file.size <= 10 * 1024 * 1024);
            setInvoiceFile(valid ? file : null);
            setInvoiceFileError(valid ? "" : "Use a PDF, JPG or PNG invoice, maximum 10 MB.");
            uploadedInvoiceCache.current = null;
            setPurchaseResult(null);
            setPostingError("");
            setImportKey(`retail-supplier-${crypto.randomUUID()}`);
          }}
        />
        {invoiceFile && (
          <p className="text-xs text-muted-foreground">
            <FileText className="mr-1 inline h-3 w-3" />
            {invoiceFile.name} — saved with the receipt
          </p>
        )}
        {invoiceFileError && (
          <p role="alert" className="text-xs text-destructive">
            {invoiceFileError}
          </p>
        )}
      </div>
      {needsRate && (
        <div className="space-y-1.5">
          <Label htmlFor="retail-supplier-exchange">Historical exchange rate *</Label>
          <Input
            id="retail-supplier-exchange"
            inputMode="decimal"
            value={exchangeRate}
            onChange={(event) => {
              setExchangeRate(event.target.value);
              setPurchaseResult(null);
              setImportKey(`retail-supplier-${crypto.randomUUID()}`);
            }}
            placeholder="USD value of 1 unit of invoice currency"
          />
          <p className="text-xs text-muted-foreground">
            Enter USD per 1 unit of invoice currency (e.g. 1 EUR = 1.18 USD, enter 1.18). The converted historical rate
            is saved on the voucher.
          </p>
          {!validRate && <p className="text-xs text-destructive">A positive exchange rate is required.</p>}
        </div>
      )}
    </div>
  );
}
