import { useState } from "react";
import { ACCOUNTING_CURRENCY_CODES } from "@shared/currencyCatalog";
import { Input } from "@/components/ui/input";
import { localISODate } from "./retailSupplierImportSpreadsheet";
import type { SupplierOption } from "./retailSupplierImportTypes";
import type { Location } from "./retailInventoryTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
import type { SackCommercialInvoice } from "./retailSackCommercialInvoice";

const initialFields = () => ({
  supplier: "",
  location: "",
  reference: "",
  invoice: "",
  date: localISODate(),
  baleType: "",
  articleCode: "",
  cost: "",
  currency: "USD",
  rate: "",
});
type DraftFields = ReturnType<typeof initialFields>;

const amountPattern = /^\d{1,14}(?:\.\d{1,6})?$/;
function validAmount(value: string) {
  return amountPattern.test(value.trim());
}

function externalDraftReady(fields: DraftFields) {
  const required = [fields.supplier, fields.location, fields.reference, fields.invoice, fields.date, fields.baleType];
  if (!required.every((value) => value.trim()) || !validAmount(fields.cost)) return false;
  return fields.currency === "USD" || (validAmount(fields.rate) && /[1-9]/.test(fields.rate));
}

export function useExternalSackDraft() {
  const [fields, setFields] = useState(initialFields);
  const set = (field: keyof DraftFields, value: string) => {
    setFields((previous) =>
      field === "currency" ? { ...previous, currency: value, rate: "" } : { ...previous, [field]: value }
    );
  };
  function payload(idempotencyKey: string) {
    return {
      sourceType: "external",
      idempotencyKey,
      supplierId: Number(fields.supplier),
      locationId: Number(fields.location),
      sackReference: fields.reference.trim(),
      invoiceReference: fields.invoice.trim(),
      invoiceDate: fields.date,
      baleType: fields.baleType.trim() || undefined,
      articleCode: fields.articleCode.trim() || undefined,
      totalCost: fields.cost.trim(),
      currency: fields.currency,
      exchangeRate: fields.currency === "USD" ? "1" : fields.rate.trim(),
    };
  }
  function saved() {
    setFields((previous) => ({
      ...initialFields(),
      supplier: previous.supplier,
      location: previous.location,
      date: previous.date,
    }));
  }
  function applyInvoice(invoice: SackCommercialInvoice) {
    setFields((previous) => ({
      ...previous,
      invoice: invoice.reference,
      date: invoice.date,
      currency: "USD",
      rate: "",
      cost: invoice.total.toFixed(2),
      baleType: previous.baleType || (invoice.lines.length === 1 ? invoice.lines[0].name.slice(0, 240) : ""),
      articleCode: invoice.lines.length === 1 ? invoice.lines[0].articleCode.slice(0, 191) : "",
    }));
  }
  return { fields, set, ready: externalDraftReady(fields), payload, saved, applyInvoice };
}

type Props = {
  form: ReturnType<typeof useExternalSackDraft>;
  disabled: boolean;
  suppliers: SupplierOption[];
  locations: Location[];
};

const selectClass = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";
export function ExternalSackReceiptFields({ form, disabled, suppliers, locations }: Props) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  const { fields, set } = form;
  const bind = (field: keyof DraftFields) => ({
    value: fields[field],
    disabled,
    onChange: (event: { target: { value: string } }) => set(field, event.target.value),
  });
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm">
        {t("retail.externalSackReceiptFields.supplier")}
        <select className={selectClass} {...bind("supplier")}>
          <option value="">{t("retail.externalSackReceiptFields.selectSupplier")}</option>
          {suppliers.map((s) => (
            <option key={s.id} value={s.id}>
              {s.legalName || s.name || s.code || s.id}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm">
        {t("retail.externalSackReceiptFields.receivingLocation")}
        <select className={selectClass} {...bind("location")}>
          <option value="">{t("retail.externalSackReceiptFields.selectLocation")}</option>
          {locations
            .filter((l) => l.active !== false)
            .map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
        </select>
      </label>
      <label className="text-sm">
        Sack barcode / reference
        <Input maxLength={100} required placeholder="Scan or enter a unique physical sack barcode" {...bind("reference")} />
      </label>
      <label className="text-sm">
        {t("retail.externalSackReceiptFields.supplierInvoiceReference")}
        <Input maxLength={100} {...bind("invoice")} />
      </label>
      <label className="text-sm">
        {t("retail.externalSackReceiptFields.receiptDate")}
        <Input type="date" {...bind("date")} />
      </label>
      <label className="text-sm">
        Sack item name
        <Input maxLength={240} required placeholder="Name of the sack or bale" {...bind("baleType")} />
      </label>
      <label className="text-sm">
        {t("retail.externalSackReceiptFields.articleCodeOptional")}
        <Input maxLength={191} {...bind("articleCode")} />
      </label>
      <label className="text-sm">
        {t("retail.externalSackReceiptFields.invoiceCurrency")}
        <select className={selectClass} {...bind("currency")}>
          {ACCOUNTING_CURRENCY_CODES.map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm">
        {tNode("retail.externalSackReceiptFields.totalSackCost", { currency: fields.currency })}
        <Input inputMode="decimal" {...bind("cost")} />
      </label>
      {fields.currency !== "USD" && (
        <label className="text-sm">
          {tNode("retail.externalSackReceiptFields.exchangeRatePer1Usd", { currency: fields.currency })}
          <Input inputMode="decimal" {...bind("rate")} />
        </label>
      )}
    </div>
  );
}
