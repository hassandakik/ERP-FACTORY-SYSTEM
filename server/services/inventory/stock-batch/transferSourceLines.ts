/** What a transfer attached to an existing voucher reads for its lines, once per request rather than per line. */
import { and, eq, inArray } from "drizzle-orm";
import { inventory, locations } from "@shared/schema";
import { db } from "../../../db";
import { parseMoneyInput } from "../../../lib/money";
import { stockRowKey, stockRowKeyCondition } from "./stockRowKeys";

interface SourcedLine {
  sourceLocationId: number;
  stockItemId: number;
  rate?: unknown;
}

/** Which of the lines' source locations exist. */
export async function existingSourceLocationIds(lines: readonly SourcedLine[]): Promise<Set<number>> {
  const ids = [...new Set(lines.map((line) => line.sourceLocationId))];
  if (ids.length === 0) return new Set();
  const rows = await db.select({ id: locations.id }).from(locations).where(inArray(locations.id, ids));
  return new Set(rows.map((row) => row.id));
}

const isUnpriced = (line: SourcedLine) => !line.rate || (parseMoneyInput(line.rate)?.isZero() ?? false);

/** Costs a line sent without a rate from its source row (a POS user does not see cost); "0" when there is none. */
export async function withSourceRates<TLine extends SourcedLine>(
  lines: readonly TLine[],
  companyId: number
): Promise<Array<TLine & { rate: string }>> {
  const keys = lines
    .filter(isUnpriced)
    .map(({ sourceLocationId, stockItemId }) => ({ locationId: sourceLocationId, stockItemId }));
  const rows = keys.length
    ? await db
        .select({
          locationId: inventory.locationId,
          stockItemId: inventory.stockItemId,
          averageRate: inventory.averageRate,
        })
        .from(inventory)
        .where(
          and(
            eq(inventory.companyId, companyId),
            stockRowKeyCondition(inventory.locationId, inventory.stockItemId, keys)
          )
        )
    : [];
  const rates = new Map(rows.map((row) => [stockRowKey(row.locationId, row.stockItemId), row.averageRate]));
  return lines.map((line) => ({
    ...line,
    rate: String(
      isUnpriced(line) ? (rates.get(stockRowKey(line.sourceLocationId, line.stockItemId)) ?? "0") : line.rate
    ),
  }));
}
