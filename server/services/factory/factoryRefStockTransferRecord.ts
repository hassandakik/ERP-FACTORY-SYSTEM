// The stored REF transfer record and the pure checks postFactoryRefTransfer runs on it.
import { z } from "zod";
import {
  factoryTransferRef,
  type FactoryTransferConfirm,
  type FactoryTransferReceipt,
} from "@shared/factoryRefStockTransfer";
import { HttpError } from "../../lib/httpError";
import { publicTransferRow, type TransferCandidate, type TransferValidation } from "./factoryRefTransferValidation";

export const itemSchema = z.object({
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
export const legSchema = z.object({ stockItemId: z.number(), quantity: z.number(), value: z.string() });
const recordSchema = z.object({
  header: z.object({ new: headerSchema }),
  items: z.object({ new: z.array(itemSchema) }),
  lines: z.object({ new: z.array(legSchema) }),
});
export type StoredRecord = z.infer<typeof recordSchema>;
export type Actor = { userId: string; username: string };
type TransferItem = z.infer<typeof itemSchema>;
type TransferLeg = z.infer<typeof legSchema>;

export function decode(changes: unknown): StoredRecord {
  const parsed = recordSchema.safeParse(changes);
  if (!parsed.success) throw new HttpError(409, "Transfer record is incomplete; contact an administrator.");
  return parsed.data;
}
export function receipt(record: StoredRecord, reversed = false): FactoryTransferReceipt {
  return { ...record.header.new, items: record.items.new.map(publicTransferRow), reversed };
}
export const reverseNumber = (number: string) => "ST-R-" + number.slice(3);

/** A repeated request ID must carry the transfer it first posted. */
export function assertSameTransferRequest(existing: StoredRecord, input: FactoryTransferConfirm): void {
  const previous = existing.header.new;
  if (
    previous.sourceLocationId !== input.sourceLocationId ||
    previous.destinationLocationId !== input.destinationLocationId ||
    previous.notes !== (input.notes ?? "") ||
    JSON.stringify(existing.items.new.map((row) => factoryTransferRef(row.reference))) !==
      JSON.stringify(input.references.map(factoryTransferRef))
  ) {
    throw new HttpError(409, "This request ID belongs to a different transfer.");
  }
}

/** The transfer that moves an original transfer's bales back. */
export function reversalTransferInput(original: StoredRecord, companyId: number, reversalOf: string | undefined) {
  return {
    expectedCompanyId: companyId,
    sourceLocationId: original.header.new.destinationLocationId,
    destinationLocationId: original.header.new.sourceLocationId,
    references: original.items.new.map((row) => row.reference),
    notes: "Reversal of " + reversalOf,
  };
}

/** Every row must resolve to a bale and a stock item before stock moves. */
export function assertTransferableRows(rows: TransferCandidate[]): void {
  const invalid = rows.find((row) => row.error || !row.baleId || !row.stockItemId);
  if (invalid)
    throw new HttpError(
      409,
      invalid.reference + ": " + (invalid.error ?? "Invalid stock mapping") + ". No stock was moved."
    );
}

/** A reversal moves back only bales untouched since the original transfer. */
export function assertUntouchedSinceTransfer(original: StoredRecord, rows: TransferCandidate[]): void {
  const oldRows = new Map(original.items.new.map((row) => [row.baleId, row]));
  if (
    rows.some((row) => {
      const old = row.baleId == null ? undefined : oldRows.get(row.baleId);
      return !old || old.stockItemId !== row.stockItemId || old.updatedAt !== row.updatedAt;
    })
  )
    throw new HttpError(409, "A transferred bale has changed since posting. Reverse only untouched stock.");
}

/** Bales per stock item, in stock item order. */
export function stockItemCounts(items: TransferItem[]): [number, number][] {
  const counts = new Map<number, number>();
  for (const item of items) counts.set(item.stockItemId, (counts.get(item.stockItemId) ?? 0) + 1);
  return [...counts].sort((a, b) => a[0] - b[0]);
}

/** The immutable audit record of a posted transfer. */
export function transferRecord(input: {
  number: string;
  actual: { sourceLocationId: number; destinationLocationId: number; notes?: string | null };
  validation: TransferValidation;
  businessDate: string;
  postedAt: Date;
  actor: Actor;
  reversalOf: string | undefined;
  items: TransferItem[];
  legs: TransferLeg[];
}): StoredRecord {
  const { number, actual, validation, postedAt, actor, reversalOf } = input;
  return {
    header: {
      new: {
        voucherNumber: number,
        sourceLocationId: actual.sourceLocationId,
        destinationLocationId: actual.destinationLocationId,
        sourceLocationName: validation.source.name,
        destinationLocationName: validation.destination.name,
        businessDate: input.businessDate,
        createdAt: postedAt.toISOString(),
        createdBy: actor.username,
        notes: actual.notes ?? "",
        reversalOf,
      },
    },
    items: { new: input.items },
    lines: { new: input.legs },
  };
}
