/**
 * Amounts that are not in the ledger yet (accounting audit wave 10): factory
 * POS credit sales, unposted factory invoices, cache-only customer records.
 * The server lists them next to a customer's ledger statement; they are shown
 * here for information and are never part of the statement's balance.
 */
export interface NotInLedgerRow {
  id: string;
  voucherNumber: string;
  voucherDate: string;
  voucherDescription: string;
  destination?: string | null;
  debitAmount: string;
  creditAmount: string;
  currency?: string | null;
  amountUsd?: string | null;
}

export interface NotInLedgerData {
  label: string;
  total: string;
  rows: NotInLedgerRow[];
}

export function readNotInLedger(payload: unknown): NotInLedgerData | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const section = (payload as { notInLedger?: unknown }).notInLedger;
  if (!section || typeof section !== "object") return null;
  const rows = (section as { rows?: unknown }).rows;
  if (!Array.isArray(rows) || rows.length === 0) return null;
  return section as NotInLedgerData;
}
