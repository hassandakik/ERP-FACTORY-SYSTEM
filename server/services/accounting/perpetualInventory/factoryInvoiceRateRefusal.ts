// Extracted from ./factoryInvoice.ts
import { HttpError } from "../../../lib/httpHandlers";

export const FACTORY_INVOICE_RATE_UNCONFIRMED = "FACTORY_INVOICE_RATE_UNCONFIRMED" as const;
export const FACTORY_INVOICE_RATE_UNCONFIRMED_MESSAGE =
  "This invoice is in a currency with no confirmed exchange rate on or before its date. Enter the factory exchange rate for that currency first.";

/** A factory invoice the ledger cannot carry (no confirmed rate): refused before anything is posted. */
export class FactoryInvoiceRateRefusalError extends HttpError {
  readonly code = FACTORY_INVOICE_RATE_UNCONFIRMED;
  constructor(
    readonly currency: string,
    readonly invoiceDate: string
  ) {
    super(409, FACTORY_INVOICE_RATE_UNCONFIRMED_MESSAGE);
    this.name = "FactoryInvoiceRateRefusalError";
  }

  get body() {
    return { code: this.code, message: this.message, currency: this.currency, invoiceDate: this.invoiceDate };
  }
}
