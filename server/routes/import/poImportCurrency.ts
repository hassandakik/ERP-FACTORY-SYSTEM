/** Explicit or worksheet-confirmed invoice currency, before validation or posting. */
import { getSheetImportCurrency, IMPORT_CURRENCY_CHOICES } from "@shared/poImportCurrency";
import type { PoImportPreviewItem } from "../../services/import/po-import-preview";

export { IMPORT_CURRENCY_CHOICES, type PurchaseImportCurrency } from "@shared/poImportCurrency";

export interface ImportCurrencyCompany {
  baseCurrency?: string | null;
  displayCurrency?: string | null;
}

export function requiresExplicitImportCurrency(company: ImportCurrencyCompany | null | undefined): boolean {
  return (
    String(company?.baseCurrency ?? "").toUpperCase() === "USD" &&
    String(company?.displayCurrency ?? "").toUpperCase() === "ZMW"
  );
}

/**
 * Use a unanimous explicitly labelled worksheet when the wizard does not send
 * a selection. Blank cells still require an operator decision: the parser's
 * legacy USD fallback is not proof. Validate every label before stamping lines.
 * Other companies keep their existing sheet-driven behaviour.
 */
export function applyExplicitImportCurrency(
  items: PoImportPreviewItem[],
  requested: unknown,
  company: ImportCurrencyCompany | null | undefined
): string[] {
  const requiresCurrency = requiresExplicitImportCurrency(company);
  const requestedCurrency = typeof requested === "string" ? requested.trim().toUpperCase() : "";
  const selected = requestedCurrency || (requiresCurrency ? getSheetImportCurrency(items) : "");
  if (selected && !(IMPORT_CURRENCY_CHOICES as readonly string[]).includes(selected)) {
    return [`Unsupported import currency "${selected}". Choose USD or ZMW.`];
  }
  if (selected === "ZMW" && !requiresCurrency) {
    return ["Kwacha purchase imports require the active company to be configured USD base / ZMW display."];
  }
  if (!selected) {
    return requiresCurrency
      ? ["Select the invoice currency (USD or ZMW) before validating a purchase import for this company."]
      : [];
  }

  const errors: string[] = [];
  items.forEach((item, index) => {
    const sheetCurrency = item.currency?.trim().toUpperCase();
    // Only a known parser default is replaceable. A legacy preview without
    // provenance must be reparsed to override a conflicting USD label.
    const defaultedUsd = item.currencyExplicit === false && sheetCurrency === "USD";
    if (sheetCurrency && !defaultedUsd && sheetCurrency !== selected) {
      errors.push(
        `Row ${index + 1}: the spreadsheet Currency column says ${sheetCurrency} but ${selected} was selected for this import.`
      );
    }
  });
  if (errors.length === 0) items.forEach((item) => (item.currency = selected));
  return errors;
}
