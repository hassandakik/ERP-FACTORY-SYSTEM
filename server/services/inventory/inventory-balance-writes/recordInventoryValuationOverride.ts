import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../../db";
import { HttpError } from "../../../lib/httpError";
import { toInventoryDecimal } from "../../../lib/inventoryMath";

export type InventoryValuationState = {
  quantity: string;
  averageRate: string;
  totalValue: string;
};

type ValuationChange = { before: InventoryValuationState; after: InventoryValuationState };

/** The evidence rates are numeric(18,6); a balance can hold a rate ten times larger. */
const RATE_LIMIT = "1000000000000";

const isUnchanged = ({ before, after }: ValuationChange) =>
  Number(before.quantity) === Number(after.quantity) &&
  Number(before.averageRate) === Number(after.averageRate) &&
  Number(before.totalValue) === Number(after.totalValue);

/** Refuses, before anything is written, an overwrite whose evidence the table cannot hold. */
export function assertOverrideRecordable(change: ValuationChange): void {
  if (isUnchanged(change)) return;
  for (const { averageRate } of [change.before, change.after]) {
    if (toInventoryDecimal(averageRate).abs().toDecimalPlaces(6).gte(RATE_LIMIT)) {
      throw HttpError.coded(409, "INVENTORY_RATE_TOO_LARGE");
    }
  }
}

/**
 * Record a direct overwrite of an inventory row's valuation, inside the same
 * transaction that writes the row. See 031-inventory-valuation-overrides.ts.
 * Nothing is recorded when the valuation did not change.
 */
export async function recordInventoryValuationOverride(
  tx: DbTransaction,
  input: {
    companyId: number;
    locationId: number;
    stockItemId: number;
    inventoryId?: number | null;
    sourceType: string;
    before: InventoryValuationState;
    after: InventoryValuationState;
  }
): Promise<void> {
  if (isUnchanged(input)) return;

  await tx.execute(sql`
    INSERT INTO inventory_valuation_overrides (
      company_id, location_id, stock_item_id, inventory_id, source_type,
      before_quantity, before_average_rate, before_total_value,
      after_quantity, after_average_rate, after_total_value
    ) VALUES (
      ${input.companyId}, ${input.locationId}, ${input.stockItemId}, ${input.inventoryId ?? null}, ${input.sourceType},
      ${input.before.quantity}, ${input.before.averageRate}, ${input.before.totalValue},
      ${input.after.quantity}, ${input.after.averageRate}, ${input.after.totalValue}
    )
  `);
}
