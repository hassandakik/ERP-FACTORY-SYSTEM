/** What a charge change works on: the locked order, its stock lines, and the checks on both. */
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { auditLog, stockItems, stockTransferItems, stockTransferVouchers, vouchers } from "@shared/schema";
import { isTransferBaleUnit } from "@shared/stockTransferBaleUnit";
import type { DbTransaction } from "../../../db";
import { HttpError } from "../../../lib/httpError";
import type { NormalizedStockTransferCharges, StockTransferChargeInput } from "../stockTransferChargePosting";
import { stockChargeConflict, type StockChargeLifecycleState } from "../stockTransferChargeLifecycleState";
import type { ExpectedOrder } from "./firstChargeEligibility";

export interface LifecycleInput {
  sourceApproval?: { source: number; destination: number; lines: string };
  dateChange?: { from: string; to: string };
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

/** The caller holds both rows and restores the final lifecycle in the same transaction. */
export async function updateOptionalDate(tx: DbTransaction, { input, order, previous }: ChargeTransition) {
  const edit = input.dateChange;
  if (!edit) return;
  const { transfer, voucher } = order;
  if (edit.from !== voucher.voucherDate || voucher.voucherType !== "Stock Transfer")
    throw stockChargeConflict("Refresh the order before changing its date.");
  if (input.action !== "make-optional") {
    if (!voucher.optional || transfer.inventoryApplied !== false || transfer.chargeVoucherId != null)
      throw stockChargeConflict("Only Optional orders can change date.");
    // As in finalization, the database protects draft headers against independent edits.
    if (input.action !== "attach") {
      await tx
        .update(stockTransferVouchers)
        .set({ chargeLifecycle: { ...previous, status: "finalizing" } })
        .where(eq(stockTransferVouchers.id, transfer.id));
    }
  }
  for (const date of [edit.from, edit.to]) {
    await tx.execute(sql`SELECT public.erp_assert_accounting_date_open(${input.companyId}, ${date}::date)`);
  }
  await tx.update(vouchers).set({ voucherDate: edit.to }).where(eq(vouchers.id, voucher.id));
  await tx.insert(auditLog).values({
    companyId: input.companyId,
    userId: input.userId,
    username: input.userId,
    action: "update",
    tableName: "vouchers",
    recordId: voucher.id,
    recordIdentifier: voucher.voucherNumber,
    changes: { voucherDate: { old: edit.from, new: edit.to } },
  });
  voucher.voucherDate = edit.to;
}

export function validateDateAction(input: LifecycleInput) {
  if (input.dateChange && !["attach", "save-draft", "finalize", "make-optional"].includes(input.action))
    throw stockChargeConflict("Only Optional orders can change date.");
}
