/**
 * The `voucher_entries` statements of the repair, reconciliation and migration
 * flows, which run as SQL (some on their own connection) and write exactly the
 * columns named here. Everyday flows use voucherEntryWrites.ts.
 *
 * As there, each function is one statement on the caller's transaction or
 * connection, and none of them checks the voucher's balance.
 */
import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../../db";
import { hasRows, resultRows } from "../../../lib/queryResult";

type Executor = Pick<DbTransaction, "execute">;
type Client = { query: (text: string, params?: unknown[]) => Promise<{ rowCount: number | null }> };

/** Values copied from another company's line arrive as the driver read them. */
interface CopiedLine {
  voucherId: number;
  ledgerAccountId: number;
  debitAmount: unknown;
  creditAmount: unknown;
  narration: unknown;
}

/** The amounts and narration of a source line, as the migration copies them. */
export function copiedLineValues(source: Record<string, unknown>) {
  return {
    debitAmount: source.debit_amount ?? "0",
    creditAmount: source.credit_amount ?? "0",
    narration: source.narration ?? null,
  };
}

/** Adds a line with no currency fields, as the SP migration copies them. Returns the new id. */
export async function insertCopiedLineTx(tx: Executor, line: CopiedLine): Promise<unknown> {
  const inserted = await tx.execute(sql`
    INSERT INTO voucher_entries (voucher_id, ledger_account_id, debit_amount, credit_amount, narration)
    VALUES (${line.voucherId}, ${line.ledgerAccountId}, ${line.debitAmount}, ${line.creditAmount}, ${line.narration})
    RETURNING id
  `);
  return resultRows(inserted)[0].id;
}

/** The same line, also naming a supplier. */
export async function insertCopiedSupplierLineTx(
  tx: Executor,
  line: CopiedLine & { supplierId: number | null }
): Promise<unknown> {
  const inserted = await tx.execute(sql`
    INSERT INTO voucher_entries
      (voucher_id, ledger_account_id, supplier_id, debit_amount, credit_amount, narration)
    VALUES (${line.voucherId}, ${line.ledgerAccountId}, ${line.supplierId}, ${line.debitAmount},
            ${line.creditAmount}, ${line.narration})
    RETURNING id
  `);
  return resultRows(inserted)[0].id;
}

/** Restates a copied line. With a voucher id, only while the line belongs to it. */
export async function restateCopiedLineTx(
  tx: Executor,
  target: { entryId: number; voucherId?: number },
  line: { supplierId?: number | null; debitAmount: unknown; creditAmount: unknown; narration: unknown }
): Promise<void> {
  await tx.execute(sql`
    UPDATE voucher_entries
    SET debit_amount = ${line.debitAmount},
        credit_amount = ${line.creditAmount},
        narration = ${line.narration}
        ${line.supplierId === undefined ? sql`` : sql`, supplier_id = ${line.supplierId}`}
    WHERE id = ${target.entryId}
      ${target.voucherId === undefined ? sql`` : sql`AND voucher_id = ${target.voucherId}`}
  `);
}

/** Re-links a line of the voucher to a supplier. */
export async function setLineSupplierTx(
  tx: Executor,
  line: { entryId: number; voucherId: number; supplierId: number | null }
): Promise<void> {
  await tx.execute(
    sql`UPDATE voucher_entries SET supplier_id = ${line.supplierId} WHERE id = ${line.entryId} AND voucher_id = ${line.voucherId}`
  );
}

/** Moves a line off the migration's suspense account. Returns false when it is not on it. */
export async function mapMigrationSuspenseLine(
  executor: Executor,
  line: { companyId: number; entryId: number; ledgerAccountId: number }
): Promise<boolean> {
  const updated = await executor.execute(sql`
    UPDATE voucher_entries e
    SET ledger_account_id = ${line.ledgerAccountId}
    FROM vouchers v, ledger_accounts suspense
    WHERE e.id = ${line.entryId}
      AND v.id = e.voucher_id
      AND v.company_id = ${line.companyId}
      AND suspense.id = e.ledger_account_id
      AND suspense.company_id = ${line.companyId}
      AND suspense.sub_type = 'gc_mig_suspense'
    RETURNING e.id
  `);
  return hasRows(updated);
}

/** Deletes a line, only when its voucher belongs to the company. */
export async function deleteCompanyLineTx(tx: Executor, line: { companyId: number; entryId: number }): Promise<void> {
  await tx.execute(sql`
    DELETE FROM voucher_entries
     WHERE id = ${line.entryId}
       AND voucher_id IN (SELECT id FROM vouchers WHERE company_id = ${line.companyId})
  `);
}

/** Swaps a line's debit and credit in every currency. No row changes when it no longer holds the reviewed amounts. */
export async function swapLineSidesTx(
  tx: Executor,
  line: { entryId: number; voucherId: number; debit: string; credit: string }
): Promise<{ rowCount: number | null }> {
  return await tx.execute(sql`
    UPDATE voucher_entries
       SET debit_amount = credit_amount, credit_amount = debit_amount,
           transaction_debit_amount = transaction_credit_amount,
           transaction_credit_amount = transaction_debit_amount,
           base_debit_amount = base_credit_amount, base_credit_amount = base_debit_amount
     WHERE id = ${line.entryId} AND voucher_id = ${line.voucherId}
       AND debit_amount = ${line.debit} AND credit_amount = ${line.credit}
  `);
}

/** Fills in the currency of a line saved before currencies were recorded. Returns whether it had none. */
export async function restateLineWithoutCurrencyTx(
  tx: Executor,
  entryId: number,
  line: {
    side: "debit" | "credit";
    currency: string;
    transactionAmount: string | null;
    baseAmount: string | null;
    rate: string | null;
  }
): Promise<boolean> {
  const debit = line.side === "debit";
  const updated = await tx.execute(sql`
    UPDATE voucher_entries
       SET transaction_currency = ${line.currency},
           transaction_debit_amount = ${debit ? line.transactionAmount : "0"},
           transaction_credit_amount = ${debit ? "0" : line.transactionAmount},
           base_debit_amount = ${debit ? line.baseAmount : "0"},
           base_credit_amount = ${debit ? "0" : line.baseAmount},
           historical_exchange_rate = ${line.rate},
           rate_convention = 'BASE_PER_TRANSACTION',
           debit_amount = ${debit ? line.baseAmount : "0"},
           credit_amount = ${debit ? "0" : line.baseAmount}
     WHERE id = ${entryId} AND transaction_currency IS NULL
  `);
  return updated.rowCount === 1;
}

/**
 * Removes the inventory, valuation and settlement lines a stock adjustment
 * generated for itself, so they can be written again. The reviewed backfill
 * line goes too, unless `backfillPattern` is null.
 */
export async function deleteGeneratedStockAdjustmentLinesTx(
  tx: Executor,
  voucher: { companyId: number; voucherId: number },
  narration: { inventory: string; valuation: string; settlement: string; backfillPattern: string | null }
): Promise<void> {
  const { companyId, voucherId } = voucher;
  await tx.execute(sql`
    DELETE FROM voucher_entries ve
     USING ledger_accounts la, vouchers v
     WHERE ve.voucher_id = ${voucherId} AND v.id = ve.voucher_id AND v.company_id = ${companyId}
       AND la.id = ve.ledger_account_id AND la.company_id = ${companyId}
       AND ((la.code = 'INVENTORY' AND ve.narration = ${narration.inventory})
         ${narration.backfillPattern === null ? sql`` : sql`OR (la.code = 'INVENTORY' AND ve.narration LIKE ${narration.backfillPattern})`}
         OR (la.code = 'INVENTORY_ADJUSTMENT' AND ve.narration = ${narration.valuation})
         OR (la.code = 'COGS' AND ve.narration = ${narration.settlement}))
  `);
}

/** Every amount a line holds: the USD pair, the transaction pair and how they relate. */
export interface LineAmounts {
  debitAmount: unknown;
  creditAmount: unknown;
  transactionCurrency: unknown;
  transactionDebitAmount: unknown;
  transactionCreditAmount: unknown;
  baseDebitAmount: unknown;
  baseCreditAmount: unknown;
  historicalExchangeRate: unknown;
  rateConvention: unknown;
}

const currencyParameters = (amounts: LineAmounts): unknown[] => [
  amounts.transactionCurrency,
  amounts.transactionDebitAmount,
  amounts.transactionCreditAmount,
  amounts.baseDebitAmount,
  amounts.baseCreditAmount,
  amounts.historicalExchangeRate,
  amounts.rateConvention,
];

/** Restates every amount of a line, on the caller's connection. */
export async function restateLineAmountsWithClient(
  client: Client,
  entryId: number,
  amounts: LineAmounts
): Promise<void> {
  await client.query(
    `UPDATE voucher_entries
        SET transaction_currency = $1, transaction_debit_amount = $2, transaction_credit_amount = $3,
            base_debit_amount = $4, base_credit_amount = $5, historical_exchange_rate = $6,
            rate_convention = $7, debit_amount = $8, credit_amount = $9
      WHERE id = $10`,
    [...currencyParameters(amounts), amounts.debitAmount, amounts.creditAmount, entryId]
  );
}

/** The same, only while the line belongs to the voucher. Returns whether exactly one line changed. */
export async function restateAmountsOfVoucherLineWithClient(
  client: Client,
  line: { entryId: number; voucherId: number },
  amounts: LineAmounts
): Promise<boolean> {
  const updated = await client.query(
    `UPDATE voucher_entries
        SET debit_amount = $1, credit_amount = $2, transaction_currency = $3,
            transaction_debit_amount = $4, transaction_credit_amount = $5,
            base_debit_amount = $6, base_credit_amount = $7,
            historical_exchange_rate = $8, rate_convention = $9
      WHERE id = $10 AND voucher_id = $11`,
    [amounts.debitAmount, amounts.creditAmount, ...currencyParameters(amounts), line.entryId, line.voucherId]
  );
  return updated.rowCount === 1;
}

/** Restates a purchase voucher's supplier credit; a currency already recorded on the line is kept. */
export async function restateSupplierCreditWithClient(client: Client, entryId: number, credit: string): Promise<void> {
  await client.query(
    `UPDATE voucher_entries
        SET debit_amount = '0',
            credit_amount = $1,
            transaction_currency = COALESCE(transaction_currency, 'USD'),
            transaction_debit_amount = '0',
            transaction_credit_amount = $1,
            base_debit_amount = '0',
            base_credit_amount = $1,
            historical_exchange_rate = COALESCE(historical_exchange_rate, 1),
            rate_convention = COALESCE(rate_convention, 'IDENTITY')
      WHERE id = $2`,
    [credit, entryId]
  );
}

/** Adds one USD line with its currency fields, on the caller's connection. */
export async function insertUsdLineWithClient(
  client: Client,
  line: {
    voucherId: number;
    companyId: number;
    ledgerAccountId: number;
    debit: string;
    credit: string;
    narration: string;
  }
): Promise<void> {
  await client.query(
    `INSERT INTO voucher_entries
       (voucher_id, company_id, ledger_account_id, debit_amount, credit_amount,
        transaction_currency, transaction_debit_amount, transaction_credit_amount,
        base_debit_amount, base_credit_amount, historical_exchange_rate, rate_convention, narration)
     VALUES ($1, $2, $3, $4, $5, 'USD', $4, $5, $4, $5, 1, 'IDENTITY', $6)`,
    [line.voucherId, line.companyId, line.ledgerAccountId, line.debit, line.credit, line.narration]
  );
}

/** Deletes lines by id, on the caller's connection; returns how many there were. */
export async function deleteEntriesWithClient(client: Client, entryIds: number[]): Promise<number> {
  const deleted = await client.query("DELETE FROM voucher_entries WHERE id = ANY($1::int[])", [entryIds]);
  return deleted.rowCount ?? 0;
}
