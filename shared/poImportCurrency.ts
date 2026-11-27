/** Currency evidence shared by the ERP PO import wizard and its posting guard. */
export const IMPORT_CURRENCY_CHOICES = ["USD", "ZMW"] as const;
export type PurchaseImportCurrency = (typeof IMPORT_CURRENCY_CHOICES)[number];

export interface PurchaseImportCurrencyLine {
  currency?: string;
  /** True only when the worksheet actually supplied a nonblank Currency cell. */
  currencyExplicit?: boolean;
}

/**
 * Infer an invoice currency only from a complete, unanimous worksheet.
 * Legacy previews and parser-defaulted USD are not evidence of an invoice currency.
 */
export function getSheetImportCurrency(items: readonly PurchaseImportCurrencyLine[]): PurchaseImportCurrency | "" {
  const first = items[0]?.currency?.trim().toUpperCase();
  if (first !== "USD" && first !== "ZMW") return "";
  return items.every((item) => item.currencyExplicit === true && item.currency?.trim().toUpperCase() === first)
    ? first
    : "";
}
