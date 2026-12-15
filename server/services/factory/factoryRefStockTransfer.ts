import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { auditLog, factoryBales } from "@shared/schema";
import {
  factoryTransferRef,
  type FactoryTransferConfirm,
  type FactoryTransferReceipt,
} from "@shared/factoryRefStockTransfer";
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

const TABLE = "factory_ref_stock_transfer";
const itemSchema = z.object({
  reference: z.string(),
  baleId: z.number(),
  stockItemId: z.number(),
  updatedAt: z.string(),
  articleCode: z.string().nullish(),
  productName: z.string().nullish(),
  weightKg: z.string().optional(),
});
const headerSchema = z.object({
  voucherNumber: z.string(),
  sourceLocationId: z.number(),
  destinationLocationId: z.number(),
  sourceLocationName: z.string(),
  destinationLocationName: z.string(),
  businessDate: z.string(),
  createdAt: z.string(),
  createdBy: z.string(),
  notes: z.string(),
  reversalOf: z.string().optional(),
});
const legSchema = z.object({ stockItemId: z.number(), quantity: z.number(), value: z.string() });
const recordSchema = z.object({
  header: z.object({ new: headerSchema }),
  items: z.object({ new: z.array(itemSchema) }),
  lines: z.object({ new: z.array(legSchema) }),
});
type StoredRecord = z.infer<typeof recordSchema>;
type Actor = { userId: string; username: string };
const adapter = createDatabaseStockMovementAdapter();

function decode(changes: unknown): StoredRecord {
  const parsed = recordSchema.safeParse(changes);
  if (!parsed.success) throw new HttpError(409, "Transfer record is incomplete; contact an administrator.");
  return parsed.data;
}
function receipt(record: StoredRecord, reversed = false): FactoryTransferReceipt {
  return { ...record.header.new, items: record.items.new.map(publicTransferRow), reversed };
}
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
const reverseNumber = (number: string) => "ST-R-" + number.slice(3);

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
  const results: FactoryTransferReceipt[] = [];
  for (const row of rows) {
    const record = decode(row.changes);
    const header = record.header.new;
    const reversed = !header.reversalOf && !!(await findReceipt(tx, companyId, reverseNumber(header.voucherNumber)));
    results.push(receipt(record, reversed));
  }
  return results;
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
    const previous = existing.header.new;
    if (
      !reversalOf &&
      (previous.sourceLocationId !== input.sourceLocationId ||
        previous.destinationLocationId !== input.destinationLocationId ||
        previous.notes !== (input.notes ?? "") ||
        JSON.stringify(existing.items.new.map((row) => factoryTransferRef(row.reference))) !==
          JSON.stringify(input.references.map(factoryTransferRef)))
    ) {
      throw new HttpError(409, "This request ID belongs to a different transfer.");
    }
    return receipt(existing, !reversalOf && !!(await findReceipt(tx, companyId, reverseNumber(number))));
  }

  const original = reversalOf ? await findReceipt(tx, companyId, reversalOf) : null;
  if (reversalOf && (!original || original.header.new.reversalOf))
    throw new HttpError(404, "Original transfer not found.");
  const actual = original
    ? {
        expectedCompanyId: companyId,
        sourceLocationId: original.header.new.destinationLocationId,
        destinationLocationId: original.header.new.sourceLocationId,
        references: original.items.new.map((row) => row.reference),
        notes: "Reversal of " + reversalOf,
      }
    : input;
  const validation = await validateFactoryRefTransfer(tx, companyId, actual, true);
  const invalid = validation.rows.find((row) => row.error || !row.baleId || !row.stockItemId);
  if (invalid)
    throw new HttpError(
      409,
      invalid.reference + ": " + (invalid.error ?? "Invalid stock mapping") + ". No stock was moved."
    );
  const postedAt = new Date();
  const items = validation.rows.map((row) =>
    itemSchema.parse({ ...publicTransferRow(row), stockItemId: row.stockItemId, updatedAt: postedAt.toISOString() })
  );
  if (original) {
    const oldRows = new Map(original.items.new.map((row) => [row.baleId, row]));
    if (
      validation.rows.some((row) => {
        const old = row.baleId == null ? undefined : oldRows.get(row.baleId);
        return !old || old.stockItemId !== row.stockItemId || old.updatedAt !== row.updatedAt;
      })
    )
      throw new HttpError(409, "A transferred bale has changed since posting. Reverse only untouched stock.");
  }

  const counts = new Map<number, number>();
  for (const item of items) counts.set(item.stockItemId, (counts.get(item.stockItemId) ?? 0) + 1);
  const legs: z.infer<typeof legSchema>[] = [];
  for (const [stockItemId, quantity] of [...counts].sort((a, b) => a[0] - b[0])) {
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
  const record: StoredRecord = {
    header: {
      new: {
        voucherNumber: number,
        sourceLocationId: actual.sourceLocationId,
        destinationLocationId: actual.destinationLocationId,
        sourceLocationName: validation.source.name,
        destinationLocationName: validation.destination.name,
        businessDate: await companyBusinessDate(companyId, tx),
        createdAt: postedAt.toISOString(),
        createdBy: actor.username,
        notes: actual.notes ?? "",
        reversalOf,
      },
    },
    items: { new: items },
    lines: { new: legs },
  };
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
