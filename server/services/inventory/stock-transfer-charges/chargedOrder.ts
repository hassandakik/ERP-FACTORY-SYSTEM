// The charged Stock Transfer Order a lifecycle step works on: locked, with its lines and bales checked.
import { and, eq, inArray, isNull } from "drizzle-orm";
import { isTransferBaleUnit } from "@shared/stockTransferBaleUnit";
import { stockItems, stockTransferItems, stockTransferVouchers, vouchers } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { HttpError } from "../../../lib/httpError";
import type { NormalizedStockTransferCharges, StockTransferChargeInput } from "../stockTransferChargePosting";
import { stockChargeConflict, type StockChargeLifecycleState } from "../stockTransferChargeLifecycleState";
import type { ExpectedOrder } from "./firstChargeEligibility";

export interface LifecycleInput {
  expectedOrder?: ExpectedOrder;
  clearDraftCharges?: true;
  keepDraft?: boolean;
  companyId: number;
  transferId: number;
  userId: string;
  date: string;
  action: "attach" | "save-draft" | "finalize" | "revise" | "reverse" | "make-optional" | "reopen" | "repost";
  expectedRevision: number;
  requestId: string;
  digest: string;
  charges?: StockTransferChargeInput[];
}

export async function lockOrder(tx: DbTransaction, input: LifecycleInput) {
  const [order] = await tx
    .select({ transfer: stockTransferVouchers, voucher: vouchers })
    .from(stockTransferVouchers)
    .innerJoin(vouchers, eq(vouchers.id, stockTransferVouchers.voucherId))
    .where(
      and(
        eq(stockTransferVouchers.id, input.transferId),
        eq(vouchers.companyId, input.companyId),
        isNull(vouchers.deletedAt)
      )
    )
    .for("update");
  if (!order) throw new HttpError(404, "Stock Transfer Order not found.");
  if (order.transfer.workflowOrigin !== "stock_transfer_order")
    throw stockChargeConflict("This is not a charged Stock Transfer Order.");
  return order;
}

export async function getOrderItems(tx: DbTransaction, transferId: number) {
  const rows = await tx
    .select()
    .from(stockTransferItems)
    .where(eq(stockTransferItems.transferId, transferId))
    .orderBy(stockTransferItems.sourceLocationId, stockTransferItems.stockItemId);
  if (!rows.length) throw stockChargeConflict("This order has no stock lines.");
  return rows.map((row) => {
    if (!row.sourceLocationId) throw stockChargeConflict("An original source location is missing.");
    return { ...row, sourceLocationId: row.sourceLocationId };
  });
}

export type LockedOrder = Awaited<ReturnType<typeof lockOrder>>;
export type ChargeTransition = {
  input: LifecycleInput;
  order: LockedOrder;
  previous: StockChargeLifecycleState;
  charges: NormalizedStockTransferCharges;
  revision: number;
  lastRequest: { id: string; digest: string };
};

export async function readCostedOrderItems(tx: DbTransaction, transferId: number) {
  return (await getOrderItems(tx, transferId)).map((row) => {
    if (row.valueMoved == null) throw stockChargeConflict("Exact source costs were not recorded.");
    return { ...row, valueMoved: row.valueMoved };
  });
}

export async function verifyOrderBales(
  tx: DbTransaction,
  input: LifecycleInput,
  rows: Awaited<ReturnType<typeof getOrderItems>>
) {
  const itemIds = [...new Set(rows.map((row) => row.stockItemId))];
  const eligibleItems = await tx
    .select({ uom: stockItems.uom })
    .from(stockItems)
    .where(
      and(eq(stockItems.companyId, input.companyId), inArray(stockItems.id, itemIds), isNull(stockItems.deletedAt))
    )
    .for("share");
  if (
    eligibleItems.length !== itemIds.length ||
    eligibleItems.some((item) => !item.uom || !isTransferBaleUnit(item.uom))
  ) {
    throw stockChargeConflict("Every order item must still be a bale item in the active company.");
  }
}
