/** True when the edit carries any amount or rate field (otherwise only the narration may change). */
export function entryAmountSubmitted(body: {
  debitAmount?: unknown;
  creditAmount?: unknown;
  transactionDebitAmount?: unknown;
  transactionCreditAmount?: unknown;
  historicalExchangeRate?: unknown;
}): boolean {
  return (
    body.debitAmount !== undefined ||
    body.creditAmount !== undefined ||
    body.transactionDebitAmount !== undefined ||
    body.transactionCreditAmount !== undefined ||
    body.historicalExchangeRate !== undefined
  );
}
