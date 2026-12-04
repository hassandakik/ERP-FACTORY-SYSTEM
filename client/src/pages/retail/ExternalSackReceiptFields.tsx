import { useState } from "react";
import { ACCOUNTING_CURRENCY_CODES } from "@shared/currencyCatalog";
import { Input } from "@/components/ui/input";
import { localISODate } from "./retailSupplierImportSpreadsheet";
import type { SupplierOption } from "./retailSupplierImportTypes";
import type { Location } from "./retailInventoryTypes";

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
  const required = [fields.supplier, fields.location, fields.reference, fields.invoice, fields.date];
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
  return { fields, set, ready: externalDraftReady(fields), payload, saved };
}

type Props = {
  form: ReturnType<typeof useExternalSackDraft>;
  disabled: boolean;
  suppliers: SupplierOption[];
  locations: Location[];
};

const selectClass = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";
export function ExternalSackReceiptFields({ form, disabled, suppliers, locations }: Props) {
  const { fields, set } = form;
  const bind = (field: keyof DraftFields) => ({
    value: fields[field],
    disabled,
    onChange: (event: { target: { value: string } }) => set(field, event.target.value),
  });
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm">
        Supplier
        <select className={selectClass} {...bind("supplier")}>
          <option value="">Select supplier</option>
          {suppliers.map((s) => (
            <option key={s.id} value={s.id}>
              {s.legalName || s.name || s.code || s.id}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm">
        Receiving location
        <select className={selectClass} {...bind("location")}>
          <option value="">Select location</option>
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
        Sack reference
        <Input maxLength={100} {...bind("reference")} />
      </label>
      <label className="text-sm">
        Supplier invoice reference
        <Input maxLength={100} {...bind("invoice")} />
      </label>
      <label className="text-sm">
        Receipt date
        <Input type="date" {...bind("date")} />
      </label>
      <label className="text-sm">
        Bale type (optional)
        <Input maxLength={240} {...bind("baleType")} />
      </label>
      <label className="text-sm">
        Article code (optional)
        <Input maxLength={191} {...bind("articleCode")} />
      </label>
      <label className="text-sm">
        Invoice currency
        <select className={selectClass} {...bind("currency")}>
          {ACCOUNTING_CURRENCY_CODES.map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm">
        Total sack cost ({fields.currency})<Input inputMode="decimal" {...bind("cost")} />
      </label>
      {fields.currency !== "USD" && (
        <label className="text-sm">
          Exchange rate ({fields.currency} per 1 USD)
          <Input inputMode="decimal" {...bind("rate")} />
        </label>
      )}
    </div>
  );
}
