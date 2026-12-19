import { and, eq, sql } from "drizzle-orm";
import { auditLog, inventory, stockTransferVouchers } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { HttpError } from "../../lib/httpError";
import { MoneyDecimal, toMoney } from "../../lib/money";
import type { ErpVoucherLine } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import type { NormalizedStockTransferCharges } from "./stockTransferChargePosting";

export const CHARGE_CORRECTION_MODULE = "STOCK_TRANSFER_ORDER_CHARGE_CORRECTION";
const ZERO = new MoneyDecimal(0);

export type StockChargeSnapshot = {
  itemId: number;
  rowId: number;
  quantity: string;
  value: string;
  updated: string | null;
};

export interface StockChargeLifecycleState {
  status: "draft" | "finalizing" | "posted" | "reversed";
  revision: number;
  charges: NormalizedStockTransferCharges;
  snapshot?: StockChargeSnapshot[];
  createFingerprint?: string;
  lastRequest?: { id: string; digest: string };
  lastJournalId?: number | null;
}

export function stockChargeState(value: unknown): StockChargeLifecycleState | null {
  if (!value || typeof value !== "object") return null;
  const state = value as StockChargeLifecycleState;
  return ["draft", "finalizing", "posted", "reversed"].includes(state.status) &&
    Number.isSafeInteger(state.revision) &&
    Array.isArray(state.charges)
    ? state
    : null;
}

export function stockChargeConflict(message: string) {
  return new HttpError(409, message, "STOCK_TRANSFER_CHARGE_LIFECYCLE_CONFLICT");
}

export function buildChargeCorrectionLines(
  previous: NormalizedStockTransferCharges,
  next: NormalizedStockTransferCharges
): ErpVoucherLine[] {
  const balance = new Map<number, ReturnType<typeof toMoney>>();
  const add = (id: number, value: ReturnType<typeof toMoney>) => balance.set(id, (balance.get(id) ?? ZERO).plus(value));
  previous.forEach((charge) => {
    const amount = toMoney(charge.amountUsd);
    add(charge.debitAccountId, amount.negated());
    add(charge.creditAccountId, amount);
  });
  next.forEach((charge) => {
    const amount = toMoney(charge.amountUsd);
    add(charge.debitAccountId, amount);
    add(charge.creditAccountId, amount.negated());
  });
  return Array.from(balance)
    .sort(([a], [b]) => a - b)
    .filter(([, amount]) => !amount.isZero())
    .map(([id, amount]) => ({
      ledgerAccountId: id,
      ...(amount.gt(0) ? { debit: amount.toFixed(2) } : { credit: amount.abs().toFixed(2) }),
      narration: "Stock transfer charge correction",
    }));
}

export async function readChargeSnapshot(
  tx: DbTransaction,
  companyId: number,
  locationId: number,
  itemIds: readonly number[]
): Promise<StockChargeSnapshot[]> {
  const sorted = [...new Set(itemIds)].sort((a, b) => a - b);
  const result = await tx.execute<StockChargeSnapshot>(sql`
    SELECT stock_item_id AS "itemId", id AS "rowId", quantity::text AS quantity,
           total_value::text AS value, last_updated::text AS updated
    FROM inventory
    WHERE company_id = ${companyId} AND location_id = ${locationId}
      AND stock_item_id IN (${sql.join(
        sorted.map((id) => sql`${id}`),
        sql`, `
      )})
    ORDER BY stock_item_id FOR UPDATE
  `);
  if (result.rows.length !== sorted.length) throw stockChargeConflict("The destination items are no longer on hand.");
  return result.rows.map(({ itemId, rowId, quantity, value, updated }) => ({
    itemId,
    rowId,
    quantity,
    value,
    updated,
  }));
}

export function assertUnchangedChargeSnapshot(saved: StockChargeSnapshot[] | undefined, actual: StockChargeSnapshot[]) {
  const same =
    saved?.length === actual.length &&
    actual.every((current, i) => {
      const prior = saved[i];
      return (
        current.itemId === prior.itemId &&
        current.rowId === prior.rowId &&
        current.quantity === prior.quantity &&
        current.value === prior.value &&
        current.updated === prior.updated
      );
    });
  if (!saved?.length || !same) {
    throw stockChargeConflict(
      "Destination stock changed after the charged order. Review later movements before correcting it."
    );
  }
}

export async function writeChargeLifecycleState(
  tx: DbTransaction,
  companyId: number,
  transferId: number,
  userId: string,
  action: string,
  state: StockChargeLifecycleState
) {
  await tx
    .update(stockTransferVouchers)
    .set({ chargeLifecycle: state })
    .where(eq(stockTransferVouchers.id, transferId));
  await tx.insert(auditLog).values({
    companyId,
    userId,
    username: userId,
    action,
    tableName: "stock_transfer_charge_lifecycle",
    recordId: transferId,
    recordIdentifier: String(transferId),
    changes: { chargeLifecycle: { new: state } },
  });
}

export async function changeChargeInventoryValue(
  tx: DbTransaction,
  companyId: number,
  row: StockChargeSnapshot,
  delta: ReturnType<typeof toMoney>
) {
  if (delta.isZero()) return;
  const next = toMoney(row.value).plus(delta);
  if (next.lt(0) || !toMoney(row.quantity).gt(0))
    throw stockChargeConflict("The correction would leave invalid stock value.");
  await tx
    .update(inventory)
    .set({
      totalValue: next.toFixed(2),
      averageRate: next.div(row.quantity).toFixed(7),
      lastUpdated: sql`clock_timestamp()`,
    })
    .where(and(eq(inventory.id, row.rowId), eq(inventory.companyId, companyId)));
}
