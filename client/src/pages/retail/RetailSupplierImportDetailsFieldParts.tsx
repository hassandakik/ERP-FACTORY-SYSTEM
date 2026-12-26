// Field groups of RetailSupplierImportDetailsFields.
import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectContent, SelectItem, SelectTrigger, SelectValue, Select } from "@/components/ui/select";
import type { RefObject } from "react";
import type { SupplierOption } from "@/pages/retail/retailSupplierImportTypes";
import type { Location } from "@/pages/retail/retailInventoryTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

const INVOICE_CURRENCIES = ["USD", "EUR", "CDF", "CFA", "GBP", "AUD"];

/** A PDF, JPG or PNG of at most 10 MB (or no file). */
export function isValidInvoiceFile(file: File | null): boolean {
  return (
    !file ||
    (/\.(pdf|jpe?g|png)$/i.test(file.name) &&
      ["application/pdf", "image/jpeg", "image/png"].includes(file.type) &&
      file.size > 0 &&
      file.size <= 10 * 1024 * 1024)
  );
}

export function SupplierField({
  supplierId,
  suppliers,
  suppliersFailed,
  onChange,
}: {
  supplierId: string;
  suppliers: SupplierOption[];
  suppliersFailed: boolean;
  onChange: (supplierId: string) => void;
}) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <div className="space-y-1.5">
      <Label htmlFor="retail-import-supplier">{t("retail.retailSupplierImportDetailsFields.supplier")}</Label>
      <Select value={supplierId || "__none__"} onValueChange={(v) => onChange(v === "__none__" ? "" : v)}>
        <SelectTrigger id="retail-import-supplier" className="h-10 w-full text-sm">
          <SelectValue placeholder={t("retail.retailSupplierImportDetailsFields.selectAnExistingSupplier")} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="__none__">
            {t("retail.retailSupplierImportDetailsFields.selectAnExistingSupplier")}
          </SelectItem>
          {suppliers.map((supplier) => (
            <SelectItem key={supplier.id} value={String(supplier.id)}>
              {supplier.legalName || supplier.name || supplier.code || `Supplier #${supplier.id}`}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {suppliersFailed && (
        <p className="text-xs text-destructive">
          {t("retail.retailSupplierImportDetailsFields.suppliersCouldNotBeLoaded")}
        </p>
      )}
    </div>
  );
}

export function LocationField({
  locationId,
  locations,
  locationsFailed,
  onChange,
}: {
  locationId: string;
  locations: Location[];
  locationsFailed: boolean;
  onChange: (locationId: string) => void;
}) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <div className="space-y-1.5">
      <Label htmlFor="retail-import-location">{t("retail.retailSupplierImportDetailsFields.receivingLocation")}</Label>
      <Select value={locationId || "__none__"} onValueChange={(v) => onChange(v === "__none__" ? "" : v)}>
        <SelectTrigger id="retail-import-location" className="h-10 w-full text-sm">
          <SelectValue placeholder={t("retail.retailSupplierImportDetailsFields.selectAStockLocation")} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="__none__">{t("retail.retailSupplierImportDetailsFields.selectAStockLocation")}</SelectItem>
          {locations
            .filter((location) => location.active !== false)
            .map((location) => (
              <SelectItem key={location.id} value={String(location.id)}>
                {location.name} ({location.code})
              </SelectItem>
            ))}
        </SelectContent>
      </Select>
      {locationsFailed && (
        <p className="text-xs text-destructive">
          {t("retail.retailSupplierImportDetailsFields.locationsCouldNotBeLoaded")}
        </p>
      )}
    </div>
  );
}

export function ReceiptDateCurrencyFields({
  invoiceDate,
  onInvoiceDateChange,
  currency,
  onCurrencyChange,
}: {
  invoiceDate: string;
  onInvoiceDateChange: (value: string) => void;
  currency: string;
  onCurrencyChange: (value: string) => void;
}) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <div className="grid grid-cols-2 gap-3 md:col-span-2">
      <div className="space-y-1.5">
        <Label htmlFor="retail-import-date">{t("retail.retailSupplierImportDetailsFields.receiptDate")}</Label>
        <Input
          id="retail-import-date"
          type="date"
          value={invoiceDate}
          onChange={(event) => onInvoiceDateChange(event.target.value)}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="retail-import-currency">{t("retail.retailSupplierImportDetailsFields.invoiceCurrency")}</Label>
        <Select value={currency} onValueChange={onCurrencyChange}>
          <SelectTrigger id="retail-import-currency" className="h-10 w-full text-sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {INVOICE_CURRENCIES.map((code) => (
              <SelectItem key={code} value={code}>
                {code}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}

export function SackReferenceField({
  sackReference,
  onChange,
}: {
  sackReference: string;
  onChange: (value: string) => void;
}) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <div className="space-y-1.5 md:col-span-2">
      <Label htmlFor="retail-supplier-sack">
        {t("retail.retailSupplierImportDetailsFields.sackReferenceOptional")}
      </Label>
      <Input
        id="retail-supplier-sack"
        value={sackReference}
        maxLength={100}
        placeholder={t("retail.retailSupplierImportDetailsFields.physicalSackNumberEGSack")}
        onChange={(event) => onChange(event.target.value)}
      />
      <p className="text-xs text-muted-foreground">
        {t("retail.retailSupplierImportDetailsFields.oneImportPerSackAUnique")}
      </p>
      {/^SACK-ID-/i.test(sackReference.trim()) && (
        <p role="alert" className="text-xs text-destructive">
          {t("retail.retailSupplierImportDetailsFields.sackIdIsReservedForAutomatically")}
          <ErrorHelpButton />
        </p>
      )}
    </div>
  );
}

export function InvoiceFileField({
  inputRef,
  invoiceFileError,
  onChange,
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  invoiceFileError: string;
  onChange: (file: File | null) => void;
}) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <div className="space-y-1.5 md:col-span-2">
      <Label htmlFor="retail-supplier-invoice-file">
        {t("retail.retailSupplierImportDetailsFields.supplierInvoiceAttachmentOptional")}
      </Label>
      <Input
        id="retail-supplier-invoice-file"
        ref={inputRef}
        type="file"
        accept=".pdf,.jpg,.jpeg,.png"
        onChange={(event) => onChange(event.target.files?.[0] ?? null)}
      />
      {invoiceFileError && (
        <p role="alert" className="text-xs text-destructive">
          {invoiceFileError}
          <ErrorHelpButton />
        </p>
      )}
    </div>
  );
}

export function ExchangeRateField({
  exchangeRate,
  validRate,
  onChange,
}: {
  exchangeRate: string;
  validRate: boolean;
  onChange: (value: string) => void;
}) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <div className="space-y-1.5">
      <Label htmlFor="retail-supplier-exchange">
        {t("retail.retailSupplierImportDetailsFields.historicalExchangeRate")}
      </Label>
      <Input
        id="retail-supplier-exchange"
        inputMode="decimal"
        value={exchangeRate}
        onChange={(event) => onChange(event.target.value)}
        placeholder={t("retail.retailSupplierImportDetailsFields.usdPer1UnitOfInvoice")}
      />
      {!validRate && (
        <p className="text-xs text-destructive">
          {t("retail.retailSupplierImportDetailsFields.aPositiveExchangeRateIsRequired")}
        </p>
      )}
    </div>
  );
}
