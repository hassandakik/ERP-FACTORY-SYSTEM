import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { auditLog, factoryBales } from "@shared/schema";
import { type FactoryTransferConfirm, type FactoryTransferReceipt } from "@shared/factoryRefStockTransfer";
import type { DbTransaction } from "../../db";
import { HttpError } from "../../lib/httpError";
import { toMoney } from "../../lib/money";
import { lockPriorityScanQueueTx } from "../../routes/factory/bales/baleStatusWriteGuards";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { writeAuditEvent } from "../audit/auditService";
import { moveTransferLegConservedTx, reverseTransferLegExactTx } from "../inventory/conservedStockTransfer";
import { createDatabaseStockMovementAdapter } from "../inventory/databaseStockMovementAdapter";
import { postStockMovementTx } from "../inventory/stockMovementIntegrityService";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { publicTransferRow, validateFactoryRefTransfer } from "./factoryRefTransferValidation";
import {
  assertSameTransferRequest,
  assertTransferableRows,
  assertUntouchedSinceTransfer,
  decode,
  itemSchema,
  legSchema,
  receipt,
  reversalTransferInput,
  reverseNumber,
  stockItemCounts,
  transferRecord,
  type Actor,
  type StoredRecord,
} from "./factoryRefStockTransferRecord";

const TABLE = "factory_ref_stock_transfer";
const adapter = createDatabaseStockMovementAdapter();

async function findReceipt(tx: DbTransaction, companyId: number, voucherNumber: string) {
  const [row] = await tx
    .select({ changes: auditLog.changes })
    .from(auditLog)
    .where(
      and(
        eq(auditLog.companyId, companyId),
        eq(auditLog.tableName, TABLE),
        eq(auditLog.recordIdentifier, voucherNumber)
      )
    )
    .limit(1);
  return row ? decode(row.changes) : null;
}

/** Receipt snapshots are immutable audit records. No generic ERP voucher may
 * edit or delete a physical REF transfer; an exact compensating record is used. */
export async function listFactoryRefTransfers(tx: DbTransaction, companyId: number) {
  await assertTransactionCompanyScope(tx, companyId);
  const rows = await tx
    .select({ changes: auditLog.changes })
    .from(auditLog)
    .where(and(eq(auditLog.companyId, companyId), eq(auditLog.tableName, TABLE)))
    .orderBy(desc(auditLog.id))
    .limit(100);
  const records = rows.map((row) => decode(row.changes));
  const reversed = await findReversedNumbers(
    tx,
    companyId,
    records.filter((record) => !record.header.new.reversalOf).map((record) => record.header.new.voucherNumber)
  );
  return records.map((record) => receipt(record, reversed.has(record.header.new.voucherNumber)));
}

/** Which of these original transfers have a readable reversal record. */
async function findReversedNumbers(
  tx: DbTransaction,
  companyId: number,
  voucherNumbers: string[]
): Promise<Set<string>> {
  if (voucherNumbers.length === 0) return new Set();
  const reversals = await tx
    .select({ number: auditLog.recordIdentifier, changes: auditLog.changes })
    .from(auditLog)
    .where(
      and(
        eq(auditLog.companyId, companyId),
        eq(auditLog.tableName, TABLE),
        inArray(auditLog.recordIdentifier, voucherNumbers.map(reverseNumber))
      )
    );
  for (const reversal of reversals) decode(reversal.changes);
  const found = new Set(reversals.map((reversal) => reversal.number));
  return new Set(voucherNumbers.filter((number) => found.has(reverseNumber(number))));
}

/** One stock item's leg of a transfer: moved at conserved value, or a reversal
 * restoring the original leg's exact value. Returns the value moved. */
async function postTransferLegTx(
  tx: DbTransaction,
  input: {
    companyId: number;
    stockItemId: number;
    quantity: number;
    actual: { sourceLocationId: number; destinationLocationId: number; notes?: string | null };
    original: StoredRecord | null;
    number: string;
    postedAt: Date;
    actor: Actor;
  }
): Promise<string> {
  const { companyId, stockItemId, quantity, actual, original, number, postedAt, actor } = input;
  const leg = {
    companyId,
    stockItemId,
    quantity,
    sourceLocationId: actual.sourceLocationId,
    destinationLocationId: actual.destinationLocationId,
  };
  let value: string;
  if (original) {
    const old = original.lines.new.find((row) => row.stockItemId === stockItemId);
    if (!old || old.quantity !== quantity) throw new HttpError(409, "Original stock movement does not match.");
    const result = await reverseTransferLegExactTx(tx, {
      ...leg,
      sourceLocationId: actual.destinationLocationId,
      destinationLocationId: actual.sourceLocationId,
      value: old.value,
    });
    if (!result.sourceDelta.eq(toMoney(old.value)) || !result.destinationDelta.eq(toMoney(old.value).negated()))
      throw new HttpError(409, "Exact stock value cannot be restored. No stock was moved.");
    value = old.value;
  } else {
    const result = await moveTransferLegConservedTx(tx, leg);
    if (!result.sourceDelta.plus(result.destinationDelta).isZero() || !result.destinationDelta.eq(result.relieved))
      throw new HttpError(409, "Stock value would change. No stock was moved.");
    value = result.relieved.toFixed(2);
  }
  // Historical factory imports may predate canonical movement logging. The
  // locked materialized inventory was checked above; it may never go short.
  await postStockMovementTx(
    tx,
    {
      companyId,
      stockItemId,
      kind: "transfer",
      quantity: String(quantity),
      unitCost: toMoney(value).div(quantity).toFixed(8),
      fromLocationId: actual.sourceLocationId,
      toLocationId: actual.destinationLocationId,
      occurredAt: postedAt.toISOString(),
      source: { sourceType: TABLE, sourceId: number, idempotencyKey: number + ":" + stockItemId },
      actor: { ...actor, reason: actual.notes ?? "" },
      allowNegativeStock: true,
    },
    adapter
  );
  return value;
}

export async function postFactoryRefTransfer(
  tx: DbTransaction,
  companyId: number,
  input: FactoryTransferConfirm,
  actor: Actor,
  reversalOf?: string
): Promise<FactoryTransferReceipt> {
  await assertTransactionCompanyScope(tx, companyId);
  await lockPriorityScanQueueTx(tx, companyId);
  const number = reversalOf ? reverseNumber(reversalOf) : "ST-" + input.requestId;
  const existing = await findReceipt(tx, companyId, number);
  if (existing) {
    if (!reversalOf) assertSameTransferRequest(existing, input);
    return receipt(existing, !reversalOf && !!(await findReceipt(tx, companyId, reverseNumber(number))));
  }

  const original = reversalOf ? await findReceipt(tx, companyId, reversalOf) : null;
  if (reversalOf && (!original || original.header.new.reversalOf))
    throw new HttpError(404, "Original transfer not found.");
  const actual = original ? reversalTransferInput(original, companyId, reversalOf) : input;
  const validation = await validateFactoryRefTransfer(tx, companyId, actual, true);
  assertTransferableRows(validation.rows);
  const postedAt = new Date();
  const items = validation.rows.map((row) =>
    itemSchema.parse({ ...publicTransferRow(row), stockItemId: row.stockItemId, updatedAt: postedAt.toISOString() })
  );
  if (original) assertUntouchedSinceTransfer(original, validation.rows);

  const legs: z.infer<typeof legSchema>[] = [];
  for (const [stockItemId, quantity] of stockItemCounts(items)) {
    const value = await postTransferLegTx(tx, {
      companyId,
      stockItemId,
      quantity,
      actual,
      original,
      number,
      postedAt,
      actor,
    });
    legs.push({ stockItemId, quantity, value });
  }

  const changed = await tx
    .update(factoryBales)
    .set({
      erpLocationId: actual.destinationLocationId,
      updatedAt: postedAt,
    })
    .where(
      and(
        eq(factoryBales.companyId, companyId),
        eq(factoryBales.erpLocationId, actual.sourceLocationId),
        eq(factoryBales.status, "IN_STOCK"),
        isNull(factoryBales.deletedAt),
        inArray(
          factoryBales.id,
          items.map((item) => item.baleId)
        )
      )
    )
    .returning({ id: factoryBales.id });
  if (changed.length !== items.length) throw new HttpError(409, "Stock changed concurrently. No stock was moved.");
  const businessDate = await companyBusinessDate(companyId, tx);
  const record = transferRecord({ number, actual, validation, businessDate, postedAt, actor, reversalOf, items, legs });
  await writeAuditEvent(
    {
      ...actor,
      companyId,
      action: reversalOf ? "reverse" : "transfer",
      tableName: TABLE,
      recordIdentifier: number,
      changes: record,
    },
    tx
  );
  return receipt(record);
}
