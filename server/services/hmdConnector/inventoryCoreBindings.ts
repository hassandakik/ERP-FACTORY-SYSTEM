import { and, eq, inArray } from "drizzle-orm";

import { applyQuickAdjustmentCoreTx } from "../../routes/inventory/inventoryQuickAdjustCore";
import { money, toDecimal } from "../../inventoryHelperCreateNegativeLayer";
import { writeAuditEvent } from "../audit/auditService";
import { createStockTransferTx } from "../inventory/createStockTransfer";
import { deleteStockTransferVoucher } from "../stock-transfer-deletion/stockTransferDeletion";
import { deleteStockAdjustmentVoucher } from "../stockAdjustmentDeletion";
import { inventory, stockAdjustmentVouchers, voucherEntries, vouchers } from "@shared/schema";
import {
  asTransaction,
  authorizeMutation,
  sameEffect,
  type AdjustmentReverseRequest,
  type BalanceEffect,
  type ConnectorActor,
  type StockAdjustRequest,
  type TransferRequest,
  type TransferReverseRequest,
} from "./inventoryMutationSupport";
import {
  planAdjustmentReverse,
  planAdjustmentReverseDetailed,
  planStockAdjust,
  planStockAdjustDetailed,
} from "./stockAdjustmentPlans";
import { planTransfer, planTransferReverse } from "./stockTransferPlans";

/**
 * Canonical HMD inventory mutation bindings. Business writes only call the ERP's
 * transaction-owned stock-transfer service; the adapter adds no SQL write path.
 */
export function createHmdInventoryCoreBindings(input: { erpCommit: string }) {
  if (!/^[a-f0-9]{40}$/.test(input.erpCommit)) throw new Error("Invalid HMD ERP revision");
  const review = input.erpCommit.slice(0, 12);
  return [
    stockAdjustBinding(review),
    adjustmentReverseBinding(review),
    stockTransferBinding(review),
    transferReverseBinding(review),
  ];
}

async function verifyAdjustmentJournals(
  tx: ReturnType<typeof asTransaction>,
  companyId: number,
  expectedJournals: readonly { voucherKey: string; accountId: number; side: string; amount: string }[],
  message: string
) {
  if (expectedJournals.length) {
    const actualJournals = await tx
      .select({
        voucherKey: vouchers.voucherNumber,
        accountId: voucherEntries.ledgerAccountId,
        debit: voucherEntries.debitAmount,
        credit: voucherEntries.creditAmount,
      })
      .from(voucherEntries)
      .innerJoin(vouchers, eq(vouchers.id, voucherEntries.voucherId))
      .where(and(eq(vouchers.companyId, companyId), eq(vouchers.voucherNumber, expectedJournals[0].voucherKey)));
    const actual = actualJournals
      .map((row) => ({
        voucherKey: row.voucherKey,
        accountId: Number(row.accountId),
        side: toDecimal(row.debit).greaterThan(0) ? "debit" : "credit",
        amount: money(toDecimal(row.debit).plus(toDecimal(row.credit))).toFixed(2),
      }))
      .sort((left, right) => left.accountId - right.accountId);
    const expected = [...expectedJournals].sort((left, right) => left.accountId - right.accountId);
    if (!sameEffect(actual, expected)) {
      throw new Error(message);
    }
  }
}

async function verifyReversedBalances(
  tx: ReturnType<typeof asTransaction>,
  companyId: number,
  expectedRows: readonly BalanceEffect[]
) {
  const current = new Map(
    (
      await tx
        .select({
          locationId: inventory.locationId,
          stockItemId: inventory.stockItemId,
          quantity: inventory.quantity,
          totalValue: inventory.totalValue,
        })
        .from(inventory)
        .where(
          and(
            eq(inventory.companyId, companyId),
            inArray(inventory.locationId, [...new Set(expectedRows.map((row) => row.locationId))]),
            inArray(inventory.stockItemId, [...new Set(expectedRows.map((row) => row.stockItemId))])
          )
        )
    ).map((row) => [`${row.stockItemId}:${row.locationId}`, row])
  );
  for (const expected of expectedRows) {
    const row = current.get(`${expected.stockItemId}:${expected.locationId}`);
    if (
      !row ||
      toDecimal(row.quantity).toFixed(3) !== expected.afterQuantity ||
      money(toDecimal(row.totalValue)).toFixed(2) !== expected.afterValue
    ) {
      throw new Error("HMD stock adjustment reversal read-back mismatch");
    }
  }
}

async function verifyTransferBalances(
  tx: ReturnType<typeof asTransaction>,
  companyId: number,
  plan: { request: TransferRequest; effect: unknown }
) {
  const current = new Map(
    (
      await tx
        .select({
          locationId: inventory.locationId,
          stockItemId: inventory.stockItemId,
          quantity: inventory.quantity,
          totalValue: inventory.totalValue,
        })
        .from(inventory)
        .where(
          and(
            eq(inventory.companyId, companyId),
            inArray(inventory.locationId, [plan.request.sourceLocationId, plan.request.destinationLocationId]),
            inArray(
              inventory.stockItemId,
              plan.request.items.map((item) => item.stockItemId)
            )
          )
        )
    ).map((row) => [`${row.stockItemId}:${row.locationId}`, row])
  );
  for (const expected of (plan.effect as { stock: BalanceEffect[] }).stock) {
    const row = current.get(`${expected.stockItemId}:${expected.locationId}`);
    if (
      !row ||
      toDecimal(row.quantity).toFixed(3) !== expected.afterQuantity ||
      money(toDecimal(row.totalValue)).toFixed(2) !== expected.afterValue
    ) {
      throw new Error("HMD stock transfer read-back mismatch");
    }
  }
}

async function verifyAdjustedBalance(
  tx: ReturnType<typeof asTransaction>,
  companyId: number,
  plan: { request: StockAdjustRequest },
  canonical: { afterQuantity: string; afterValue: string }
) {
  const [current] = await tx
    .select({ quantity: inventory.quantity, totalValue: inventory.totalValue })
    .from(inventory)
    .where(
      and(
        eq(inventory.companyId, companyId),
        eq(inventory.locationId, plan.request.locationId),
        eq(inventory.stockItemId, plan.request.stockItemId)
      )
    )
    .limit(1);
  if (
    !current ||
    toDecimal(current.quantity).toFixed(3) !== canonical.afterQuantity ||
    money(toDecimal(current.totalValue)).toFixed(2) !== canonical.afterValue
  ) {
    throw new Error("HMD stock adjustment read-back mismatch");
  }
}

function transferReverseBinding(review: string) {
  return Object.freeze({
    key: "transfer_reverse",
    reviewId: `erp-stock-transfer-reverse-${review}`,
    authorize: (context: unknown, actor: ConnectorActor, companyId: number) =>
      authorizeMutation(context, actor, companyId),
    plan: (context: unknown, _actor: ConnectorActor, companyId: number, request: TransferReverseRequest) =>
      planTransferReverse(context, companyId, request),
    async applyTx(
      context: unknown,
      actor: ConnectorActor,
      companyId: number,
      plan: { request: TransferReverseRequest; effect: unknown },
      idempotencyKey: string
    ) {
      if (!(await authorizeMutation(context, actor, companyId))) throw new Error("HMD access revoked");
      const locked = await planTransferReverse(context, companyId, plan.request, true);
      if (locked.status !== "ready" || !sameEffect(locked.effect, plan.effect))
        throw new Error("HMD approved plan changed");
      const tx = asTransaction(context);
      await deleteStockTransferVoucher({
        companyId,
        voucherId: plan.request.voucherId,
        existingTx: tx,
        audit: async (auditTx, deleted) => {
          await writeAuditEvent(
            {
              userId: actor.employeeId,
              username: "hmd-connector",
              companyId,
              action: "reverse",
              tableName: "stock_transfer_vouchers",
              recordId: deleted.voucher.id,
              recordIdentifier: idempotencyKey,
              reason: plan.request.reason,
              changes: { approvedEffect: { new: plan.effect } },
            },
            auditTx
          );
        },
      });
      const expectedRows = (plan.effect as { stock: BalanceEffect[] }).stock;
      const current = new Map(
        (
          await tx
            .select({
              locationId: inventory.locationId,
              stockItemId: inventory.stockItemId,
              quantity: inventory.quantity,
              totalValue: inventory.totalValue,
            })
            .from(inventory)
            .where(
              and(
                eq(inventory.companyId, companyId),
                inArray(inventory.locationId, [...new Set(expectedRows.map((row) => row.locationId))]),
                inArray(inventory.stockItemId, [...new Set(expectedRows.map((row) => row.stockItemId))])
              )
            )
        ).map((row) => [`${row.stockItemId}:${row.locationId}`, row])
      );
      for (const expected of expectedRows) {
        const row = current.get(`${expected.stockItemId}:${expected.locationId}`);
        if (
          !row ||
          toDecimal(row.quantity).toFixed(3) !== expected.afterQuantity ||
          money(toDecimal(row.totalValue)).toFixed(2) !== expected.afterValue
        ) {
          throw new Error("HMD stock transfer reversal read-back mismatch");
        }
      }
      return { receiptId: `stock-transfer-reverse-${plan.request.voucherId}` };
    },
  });
}

function stockTransferBinding(review: string) {
  return Object.freeze({
    key: "stock_transfer",
    reviewId: `erp-stock-transfer-${review}`,
    authorize: (context: unknown, actor: ConnectorActor, companyId: number) =>
      authorizeMutation(context, actor, companyId),
    plan: (context: unknown, _actor: ConnectorActor, companyId: number, request: TransferRequest) =>
      planTransfer(context, companyId, request),
    async applyTx(
      context: unknown,
      actor: ConnectorActor,
      companyId: number,
      plan: { request: TransferRequest; effect: unknown },
      idempotencyKey: string
    ) {
      if (!(await authorizeMutation(context, actor, companyId))) throw new Error("HMD access revoked");
      const locked = await planTransfer(context, companyId, plan.request, true);
      if (locked.status !== "ready" || !sameEffect(locked.effect, plan.effect))
        throw new Error("HMD approved plan changed");
      const tx = asTransaction(context);
      const created = await createStockTransferTx(tx, {
        companyId,
        requestId: idempotencyKey,
        items: plan.request.items.map((item) => ({ ...item, sourceLocationId: plan.request.sourceLocationId })),
        sourceLocationId: plan.request.sourceLocationId,
        destinationLocationId: plan.request.destinationLocationId,
        resolvedHeaderSourceId: plan.request.sourceLocationId,
        effectiveDate: plan.request.businessDate,
        notes: plan.request.reason,
        optional: false,
        allowNegativeInventory: false,
        actorUserId: actor.employeeId,
      });
      await verifyTransferBalances(tx, companyId, plan);
      if (!created.replayed) {
        await writeAuditEvent(
          {
            userId: actor.employeeId,
            username: "hmd-connector",
            companyId,
            action: "transfer",
            tableName: "stock_transfer_vouchers",
            recordId: created.transfer.id,
            recordIdentifier: idempotencyKey,
            reason: plan.request.reason,
            changes: { approvedEffect: { new: plan.effect } },
          },
          tx
        );
      }
      return { receiptId: `stock-transfer-${created.transfer.id}` };
    },
  });
}

function adjustmentReverseBinding(review: string) {
  return Object.freeze({
    key: "adjustment_reverse",
    reviewId: `erp-stock-adjustment-reverse-${review}`,
    authorize: (context: unknown, actor: ConnectorActor, companyId: number) =>
      authorizeMutation(context, actor, companyId),
    plan: (context: unknown, _actor: ConnectorActor, companyId: number, request: AdjustmentReverseRequest) =>
      planAdjustmentReverse(context, companyId, request),
    async applyTx(
      context: unknown,
      actor: ConnectorActor,
      companyId: number,
      plan: { request: AdjustmentReverseRequest; effect: unknown },
      idempotencyKey: string
    ) {
      if (!(await authorizeMutation(context, actor, companyId))) throw new Error("HMD access revoked");
      const locked = await planAdjustmentReverseDetailed(context, companyId, plan.request, true);
      if (locked.status !== "ready" || !sameEffect(locked.effect, plan.effect)) {
        throw new Error("HMD approved plan changed");
      }
      const tx = asTransaction(context);
      const deleted = await deleteStockAdjustmentVoucher(
        { companyId, voucherId: plan.request.voucherId },
        async (auditTx, result) => {
          if (result.replayed) return;
          await writeAuditEvent(
            {
              userId: actor.employeeId,
              username: "hmd-connector",
              companyId,
              action: "reverse",
              tableName: "hmd_stock_adjustment_reversal",
              recordId: plan.request.voucherId,
              recordIdentifier: idempotencyKey,
              reason: plan.request.reason,
              changes: { approvedEffect: { new: plan.effect } },
            },
            auditTx
          );
        },
        tx
      );
      if (deleted.replayed || !deleted.voucher.deletedAt) {
        throw new Error("HMD stock adjustment reversal did not retire its voucher");
      }
      const expectedRows = locked.effect.stock;
      await verifyReversedBalances(tx, companyId, expectedRows);
      const [remainingAdjustment] = await tx
        .select({ id: stockAdjustmentVouchers.id })
        .from(stockAdjustmentVouchers)
        .where(eq(stockAdjustmentVouchers.voucherId, plan.request.voucherId))
        .limit(1);
      if (remainingAdjustment) throw new Error("HMD stock adjustment lifecycle was not retired");
      const expectedJournals = locked.effect.journals;
      await verifyAdjustmentJournals(
        tx,
        companyId,
        expectedJournals,
        "HMD stock adjustment reversal journal read-back mismatch"
      );
      return { receiptId: `stock-adjustment-reverse-${plan.request.voucherId}` };
    },
  });
}

function stockAdjustBinding(review: string) {
  return Object.freeze({
    key: "stock_adjust",
    reviewId: `erp-stock-adjust-${review}`,
    authorize: (context: unknown, actor: ConnectorActor, companyId: number) =>
      authorizeMutation(context, actor, companyId),
    plan: (context: unknown, _actor: ConnectorActor, companyId: number, request: StockAdjustRequest) =>
      planStockAdjust(context, companyId, request),
    async applyTx(
      context: unknown,
      actor: ConnectorActor,
      companyId: number,
      plan: { request: StockAdjustRequest; effect: unknown },
      idempotencyKey: string
    ) {
      if (!(await authorizeMutation(context, actor, companyId))) throw new Error("HMD access revoked");
      const locked = await planStockAdjustDetailed(context, companyId, plan.request, true);
      if (locked.status !== "ready" || !sameEffect(locked.effect, plan.effect)) {
        throw new Error("HMD approved plan changed");
      }
      const tx = asTransaction(context);
      const applied = await applyQuickAdjustmentCoreTx(tx, {
        companyId,
        stockItem: locked.canonical.stockItem,
        location: locked.canonical.location,
        direction: plan.request.direction,
        quantity: plan.request.quantity,
        actor: { userId: actor.employeeId, username: "hmd-connector" },
        operationId: locked.operationId,
        occurredAt: `${plan.request.businessDate}T12:00:00.000Z`,
        allowNegative: false,
      });
      await verifyAdjustedBalance(tx, companyId, plan, locked.canonical);
      const expectedJournals = locked.effect.journals;
      await verifyAdjustmentJournals(
        tx,
        companyId,
        expectedJournals,
        "HMD stock adjustment journal read-back mismatch"
      );
      await writeAuditEvent(
        {
          userId: actor.employeeId,
          username: "hmd-connector",
          companyId,
          action: "adjust",
          tableName: "hmd_stock_adjustment",
          recordId: applied.movementId,
          recordIdentifier: idempotencyKey,
          reason: plan.request.reason,
          changes: { approvedEffect: { new: plan.effect } },
        },
        tx
      );
      return { receiptId: `stock-adjust-${applied.movementId}` };
    },
  });
}
