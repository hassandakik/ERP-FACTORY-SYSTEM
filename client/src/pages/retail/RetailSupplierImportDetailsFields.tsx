// Extracted from ./RetailSupplierImportDialogView.tsx
import { useEffect, useRef, type Dispatch } from "react";
import type { SetStateAction } from "react";
import type { SupplierPurchaseResult } from "@/pages/retail/retailSupplierImportTypes";
import type { SupplierOption } from "@/pages/retail/retailSupplierImportTypes";
import type { Location } from "@/pages/retail/retailInventoryTypes";
import type { RefObject } from "react";
import {
  ExchangeRateField,
  InvoiceFileField,
  isValidInvoiceFile,
  LocationField,
  ReceiptDateCurrencyFields,
  SackReferenceField,
  SupplierField,
} from "./RetailSupplierImportDetailsFieldParts";
import { retailText as text } from "@/i18n/catalog/retail";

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
  invoiceDate,
  setInvoiceDate,
  sackReference,
  setSackReference,
  currency,
  setCurrency,
  setPostingError,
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
  invoiceDate: string;
  setInvoiceDate: Dispatch<SetStateAction<string>>;
  sackReference: string;
  setSackReference: Dispatch<SetStateAction<string>>;
  currency: string;
  setCurrency: Dispatch<SetStateAction<string>>;
  setPostingError: Dispatch<SetStateAction<string>>;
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
  const invoiceInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!invoiceFile && invoiceInput.current) invoiceInput.current.value = "";
  }, [invoiceFile]);
  // Any change to the receipt details makes the earlier result stale and needs a new import key.
  const restart = () => {
    setPurchaseResult(null);
    setImportKey(`retail-supplier-${crypto.randomUUID()}`);
  };
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <SupplierField
        supplierId={supplierId}
        suppliers={suppliers}
        suppliersFailed={suppliersFailed}
        onChange={(value) => {
          setSupplierId(value);
          restart();
        }}
      />
      <LocationField
        locationId={locationId}
        locations={locations}
        locationsFailed={locationsFailed}
        onChange={(value) => {
          setLocationId(value);
          restart();
        }}
      />
      <ReceiptDateCurrencyFields
        invoiceDate={invoiceDate}
        onInvoiceDateChange={(value) => {
          setInvoiceDate(value);
          restart();
        }}
        currency={currency}
        onCurrencyChange={(value) => {
          setCurrency(value);
          restart();
        }}
      />
      <SackReferenceField
        sackReference={sackReference}
        onChange={(value) => {
          setSackReference(value);
          setPostingError("");
          restart();
        }}
      />
      <InvoiceFileField
        inputRef={invoiceInput}
        invoiceFileError={invoiceFileError}
        onChange={(file) => {
          const valid = isValidInvoiceFile(file);
          setInvoiceFile(valid ? file : null);
          setInvoiceFileError(valid ? "" : text("retail.useAPdfJpg"));
          uploadedInvoiceCache.current = null;
          setPostingError("");
          restart();
        }}
      />
      {needsRate && (
        <ExchangeRateField
          exchangeRate={exchangeRate}
          validRate={validRate}
          onChange={(value) => {
            setExchangeRate(value);
            restart();
          }}
        />
      )}
    </div>
  );
}
