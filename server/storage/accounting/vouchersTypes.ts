// Extracted from ./vouchers.ts
/**
 * One statement line: a voucher's postings against a single account, already
 * summed and cast to text by the query. Amount columns are numeric-as-text; the
 * base columns are null when the voucher predates dual-currency capture.
 */
export type AccountStatementEntryRow = {
  voucherId: number;
  entryId: number;
  debitAmount: string;
  creditAmount: string;
  transactionDebitAmount: string;
  transactionCreditAmount: string;
  baseDebitAmount: string | null;
  baseCreditAmount: string | null;
  transactionCurrency: string | null;
  historicalExchangeRate: string | null;
  rateConvention: string | null;
  narration: string | null;
  voucherNumber: string;
  voucherType: string;
  voucherDate: string;
  voucherDescription: string | null;
  currency: string | null;
  companyId: number;
};

/** Positional parameters bound into the statement queries below. */
export type StatementQueryParams = (string | number)[];
