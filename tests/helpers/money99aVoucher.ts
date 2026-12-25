/** Vouchers, ledgers and guarded evidence rows for the group-a money rule tests, inside one rolled-back world. */
import { rowInserter } from "./insertRow";
import type { FactoryWorld } from "./rolledBackFactoryApp";

export type Row = Record<string, unknown>;

export async function ledgerOf(w: FactoryWorld, code: string, accountType: string, over: Row = {}): Promise<number> {
  return rowInserter(w.one)("ledger_accounts", {
    company_id: w.companyId,
    code,
    name: code,
    account_type: accountType,
    ...over,
  });
}

/** One journal line: the account, its debit and its credit, plus any other columns. */
export type Line = [account: number, debit: string, credit: string, over?: Row];

let voucherSeq = 0;

export async function voucherOf(w: FactoryWorld, lines: Line[], over: Row = {}): Promise<number> {
  const insert = rowInserter(w.one);
  const total = lines.reduce((sum, [, debit]) => sum + Number(debit), 0);
  const id = await insert("vouchers", {
    company_id: w.companyId,
    voucher_number: `${w.tag}V${++voucherSeq}`,
    voucher_type: "Journal",
    voucher_date: "2026-06-15",
    total_amount: total.toFixed(2),
    currency: "USD",
    optional: false,
    ...over,
  });
  for (const [account, debit, credit, extra] of lines) {
    await insert("voucher_entries", {
      company_id: w.companyId,
      voucher_id: id,
      ledger_account_id: account,
      debit_amount: debit,
      credit_amount: credit,
      ...extra,
    });
  }
  return id;
}

/** The posting identity the engine stores next to a voucher it posted. */
export function postedAs(w: FactoryWorld, voucherId: number, sourceType: string, sourceId = String(voucherId)) {
  return rowInserter(w.one)("accounting_posting_requests", {
    company_id: w.companyId,
    voucher_id: voucherId,
    source_type: sourceType,
    source_id: sourceId,
    idempotency_key: `${sourceType}:${sourceId}`,
    request_fingerprint: "0".repeat(64),
  });
}

/**
 * Writes evidence rows whose parents do not matter to the rule under test
 * (foreign keys and row triggers are off for these statements only).
 */
export async function asStoredEvidence<T>(w: FactoryWorld, work: () => Promise<T>): Promise<T> {
  await w.q("SET LOCAL session_replication_role = replica");
  try {
    return await work();
  } finally {
    await w.q("SET LOCAL session_replication_role = origin");
  }
}

/** A voucher's entries as [account, debit, credit]. */
export async function linesOf(w: FactoryWorld, voucherId: number) {
  const rows = await w.q<{ ledger_account_id: number; debit: string; credit: string }>(
    `SELECT ledger_account_id, debit_amount::numeric(18,2)::text AS debit, credit_amount::numeric(18,2)::text AS credit
       FROM voucher_entries WHERE voucher_id = $1 ORDER BY id`,
    [voucherId]
  );
  return rows.map((row) => [row.ledger_account_id, row.debit, row.credit]);
}
