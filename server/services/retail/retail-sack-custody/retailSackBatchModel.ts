import type Decimal from "decimal.js";
import { MoneyDecimal } from "../../../lib/money";
import { z } from "zod";
import { retailSackRangeCost } from "./retailSackCostAllocation.mjs";

const id = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const money = z.string().regex(/^\d{1,14}(?:\.\d{1,6})?$/);
const rangeSchema = z.object({
  sackId: id,
  rowNumber: id.min(2),
  variantId: id,
  barcode: z.string().min(1),
  locationId: id,
  offset: z.number().int().nonnegative(),
  quantity: id,
  status: z.enum(["receiving", "available", "sold", "discarded", "in_transit"]),
  saleItemId: id.optional(),
  inventoryAccountId: id.optional(),
  transferOperationId: id.optional(),
});
const allocationLine = z.object({
  rowNumber: id.min(2),
  quantity: id,
  unitCostFloor: money,
  higherCostQuantity: z.number().int().nonnegative(),
  totalCost: money,
});
const submittedSchema = z
  .object({
    status: z.literal("submitted"),
    version: z.number().int().nonnegative(),
    sackReference: z.string().min(1),
    supplierId: id,
    locationId: id,
    baseTotal: money,
    quantity: id,
    allocation: z.object({ totalCost: money, quantity: id, lines: z.array(allocationLine) }),
    batches: z.array(rangeSchema),
  })
  .passthrough();

export type SackRange = z.infer<typeof rangeSchema>;
export type SubmittedSack = z.infer<typeof submittedSchema>;

function validRangeProvenance(range: SackRange) {
  return (
    Boolean(range.transferOperationId) === Boolean(range.inventoryAccountId) &&
    !(range.status === "receiving" && range.transferOperationId !== undefined) &&
    !(range.status === "in_transit" && !range.transferOperationId) &&
    !(range.status === "sold" && !range.saleItemId) &&
    !(range.status !== "sold" && range.saleItemId !== undefined)
  );
}

function validRangeCoverage(
  sackId: number,
  range: SackRange,
  previous: { end: number; variantId: number; barcode: string } | undefined
) {
  return (
    range.sackId === sackId &&
    range.offset === (previous?.end ?? 0) &&
    (!previous || (previous.variantId === range.variantId && previous.barcode === range.barcode))
  );
}

function checkAllocationTotals(
  sack: SubmittedSack,
  coverage: Map<number, { end: number }>,
  quantity: number,
  total: Decimal
) {
  if (
    sack.allocation.lines.some((line) => coverage.get(line.rowNumber)?.end !== line.quantity) ||
    quantity !== sack.quantity ||
    quantity !== sack.allocation.quantity ||
    !total.eq(sack.baseTotal) ||
    !total.eq(sack.allocation.totalCost)
  ) {
    throw new Error("Sack allocation no longer reconciles");
  }
}

/** Validate full coverage, source identity, cost, and original quantity.
 * Missing or overlapping ranges must never be silently valued as zero. */
export function readSubmittedSack(sackId: number, metadata: unknown): SubmittedSack {
  const sack = submittedSchema.parse(metadata);
  const lines = new Map(sack.allocation.lines.map((line) => [line.rowNumber, line]));
  if (lines.size !== sack.allocation.lines.length) throw new Error("Duplicate sack allocation line");
  const sorted = [...sack.batches].sort((a, b) => a.rowNumber - b.rowNumber || a.offset - b.offset);
  const coverage = new Map<number, { end: number; variantId: number; barcode: string }>();
  let total = new MoneyDecimal(0);
  let quantity = 0;
  for (const range of sorted) {
    const line = lines.get(range.rowNumber);
    const previous = coverage.get(range.rowNumber);
    if (!line || !validRangeCoverage(sackId, range, previous) || !validRangeProvenance(range)) {
      throw new Error("Invalid sack range coverage or provenance");
    }
    total = total.plus(retailSackRangeCost(line, range.offset, range.quantity));
    quantity += range.quantity;
    if (!Number.isSafeInteger(quantity)) throw Error("Sack range quantity exceeds safe integer precision");
    coverage.set(range.rowNumber, {
      end: range.offset + range.quantity,
      variantId: range.variantId,
      barcode: range.barcode,
    });
  }
  checkAllocationTotals(sack, coverage, quantity, total);
  return { ...sack, batches: sorted };
}

export function exactSackRangeValue(sack: SubmittedSack, range: SackRange): Decimal {
  const line = sack.allocation.lines.find((line) => line.rowNumber === range.rowNumber);
  if (!line) throw new Error("Missing original sack allocation");
  return new MoneyDecimal(retailSackRangeCost(line, range.offset, range.quantity));
}
