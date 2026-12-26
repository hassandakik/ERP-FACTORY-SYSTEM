import { sql } from "drizzle-orm";
import type { stockTransferItems, stockTransferVouchers, vouchers } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { toMoney } from "../../../lib/money";
import {
  readChargeSnapshot,
  stockChargeConflict,
  stockChargeState,
  type StockChargeLifecycleState,
} from "../stockTransferChargeLifecycleState";

export interface ExpectedOrder {
  voucherDate: string;
  destinationLocationId: number;
  optional: boolean;
  lines: string;
}

type Order = { transfer: typeof stockTransferVouchers.$inferSelect; voucher: typeof vouchers.$inferSelect };
type Line = typeof stockTransferItems.$inferSelect;

export function assertFirstChargeOrder({ transfer, voucher }: Order, items: Line[], expected?: ExpectedOrder) {
  const lines = items
    .map((item) => `${item.sourceLocationId}:${item.stockItemId}:${Number(item.quantity)}`)
    .sort()
    .join("|");
  if (
    !expected ||
    expected.voucherDate !== voucher.voucherDate ||
    expected.destinationLocationId !== transfer.destinationLocationId ||
    expected.optional !== voucher.optional ||
    expected.lines !== lines ||
    voucher.voucherType !== "Stock Transfer" ||
    transfer.inventoryApplied !== !expected.optional ||
    transfer.chargeLifecycle != null ||
    transfer.chargePosting != null ||
    transfer.chargeVoucherId != null
  ) {
    throw stockChargeConflict("The order changed or already has charges. Refresh it before continuing.");
  }
  const keys = new Set(items.map((item) => `${item.sourceLocationId}:${item.stockItemId}`));
  if (
    keys.size !== items.length ||
    items.some((item) => item.sourceLocationId === transfer.destinationLocationId || !toMoney(item.quantity).gt(0))
  ) {
    throw stockChargeConflict("Use one positive bale quantity per source and item, separate from the destination.");
  }
}

/**
 * Clearing the charges empties the order's charge state. When those charges had
 * been posted before, continue from the last revision: starting again at one
 * would reuse the posting identities of the earlier journals and movements.
 */
export async function readFirstChargeStart(
  tx: DbTransaction,
  companyId: number,
  transferId: number
): Promise<StockChargeLifecycleState> {
  const cleared = await tx.execute<{ state: unknown }>(sql`
    SELECT changes->'chargeLifecycle'->'old' AS state FROM audit_log
    WHERE company_id = ${companyId} AND table_name = 'stock_transfer_charge_lifecycle'
      AND action = 'clear-draft-charges' AND record_id = ${transferId}
    ORDER BY id DESC LIMIT 1
  `);
  const last = stockChargeState(cleared.rows[0]?.state);
  if (!last?.suspendedJournalIds && !last?.reopenedFromJournalId) return { status: "draft", revision: 0, charges: [] };
  return {
    status: "draft",
    revision: last.revision + 1,
    charges: [],
    suspendedJournalIds: last.suspendedJournalIds,
    reopenedFromJournalId: last.reopenedFromJournalId,
  };
}

// Lock the balances before checking for intervening issues. A later replenishment
// must not let a historical cost be assigned to replacement stock.
export async function assertFirstChargeStock(
  tx: DbTransaction,
  companyId: number,
  { transfer, voucher }: Order,
  items: Line[]
) {
  const locationId = transfer.destinationLocationId;
  const ids = items.map((line) => line.stockItemId);
  const snapshot = await readChargeSnapshot(tx, companyId, locationId, ids);
  const required = new Map<number, ReturnType<typeof toMoney>>();
  for (const item of items) {
    const prior = required.get(item.stockItemId) ?? toMoney(0);
    required.set(item.stockItemId, prior.plus(item.quantity));
  }
  if (snapshot.some((row) => toMoney(row.quantity).lt(required.get(row.itemId) ?? 0))) {
    throw stockChargeConflict("All transferred bales must still be on hand at the destination.");
  }
  const movements = await tx.execute<{ item: number; safe: boolean }>(sql`
    SELECT stock_item_id AS item,
      max(id) FILTER (WHERE quantity_delta > 0 AND (
        (source_type = 'stock-transfer' AND source_id = ${String(transfer.id)}) OR
        (source_type = 'stock_transfer_edit_apply' AND source_id = ${String(voucher.id)})
      )) > coalesce(max(id) FILTER (WHERE quantity_delta < 0), 0) AS safe
    FROM canonical_stock_movements
    WHERE company_id = ${companyId} AND location_id = ${locationId}
      AND stock_item_id IN (${sql.join(
        [...required.keys()].map((id) => sql`${id}`),
        sql`, `
      )})
    GROUP BY stock_item_id
  `);
  if (movements.rows.length !== required.size || movements.rows.some((row) => !row.safe)) {
    throw stockChargeConflict("Check destination movements. The original receipt is missing or stock moved out later.");
  }
}
