import { utcToday } from "../../lib/dateUtils";
import { and, eq, inArray, isNull } from "drizzle-orm";

import { issueOutcome, receiptOutcome } from "../../inventoryHelperReceiptOutcome";
import { money, toDecimal } from "../../inventoryHelperCreateNegativeLayer";
import { lineValueMoved } from "../inventory/value-exact-reversal/valueExactReversal";
import { inventory, locations, stockItems, stockTransferItems, stockTransferVouchers, vouchers } from "@shared/schema";
import {
  asTransaction,
  balance,
  effectRow,
  revision,
  type BalanceEffect,
  type TransferRequest,
  type TransferReverseRequest,
} from "./inventoryMutationSupport";

export async function planTransfer(context: unknown, companyId: number, request: TransferRequest, lock = false) {
  const tx = asTransaction(context);
  const locationRows = await tx
    .select({ id: locations.id })
    .from(locations)
    .where(
      and(
        eq(locations.companyId, companyId),
        inArray(locations.id, [request.sourceLocationId, request.destinationLocationId])
      )
    );
  if (locationRows.length !== 2) return { status: "blocked" as const, code: "invalid_location" as const };
  const itemIds = request.items.map((item) => item.stockItemId);
  const itemRows = await tx
    .select({ id: stockItems.id })
    .from(stockItems)
    .where(and(eq(stockItems.companyId, companyId), inArray(stockItems.id, itemIds), isNull(stockItems.deletedAt)));
  if (itemRows.length !== itemIds.length) return { status: "blocked" as const, code: "invalid_item" as const };

  const effects: BalanceEffect[] = [];
  for (const item of [...request.items].sort((a, b) => a.stockItemId - b.stockItemId)) {
    let sourceQuery = tx
      .select({ quantity: inventory.quantity, averageRate: inventory.averageRate, totalValue: inventory.totalValue })
      .from(inventory)
      .where(and(eq(inventory.locationId, request.sourceLocationId), eq(inventory.stockItemId, item.stockItemId)));
    let destinationQuery = tx
      .select({ quantity: inventory.quantity, averageRate: inventory.averageRate, totalValue: inventory.totalValue })
      .from(inventory)
      .where(and(eq(inventory.locationId, request.destinationLocationId), eq(inventory.stockItemId, item.stockItemId)));
    if (lock) {
      sourceQuery = sourceQuery.for("update") as typeof sourceQuery;
      destinationQuery = destinationQuery.for("update") as typeof destinationQuery;
    }
    const [sourceRow] = await sourceQuery;
    const [destinationRow] = await destinationQuery;
    const source = balance(sourceRow);
    const destination = balance(destinationRow);
    const quantity = toDecimal(item.quantity);
    if (!quantity.isPositive() || source.quantity.lessThan(quantity)) {
      return { status: "blocked" as const, code: "insufficient_stock" as const };
    }
    const sourceAfter = issueOutcome(source.quantity, source.value, source.rate, quantity);
    const relieved = source.value.minus(money(sourceAfter.newValue));
    const destinationAfter = receiptOutcome(
      destination.quantity,
      destination.value,
      destination.rate,
      quantity,
      relieved
    );
    effects.push(effectRow(item.stockItemId, request.sourceLocationId, source, sourceAfter));
    effects.push(effectRow(item.stockItemId, request.destinationLocationId, destination, destinationAfter));
  }
  effects.sort((a, b) => a.stockItemId - b.stockItemId || a.locationId - b.locationId);
  const sourceRevision = revision({ companyId, request, effects });
  return {
    status: "ready" as const,
    effect: {
      companyId,
      revision: revision({ sourceRevision, kind: "stock-transfer" }),
      sourceRevision,
      stock: effects,
      originalStock: [],
      journals: [],
      retirements: [],
      originalRetirements: [],
    },
  };
}

export async function planTransferReverse(
  context: unknown,
  companyId: number,
  request: TransferReverseRequest,
  lock = false
) {
  if (request.businessDate !== utcToday()) {
    return { status: "blocked" as const, code: "invalid_period" as const };
  }
  const tx = asTransaction(context);
  const header = await appliedTransfer(tx, companyId, request, lock);
  if (header.status === "blocked") return header;
  const { transfer } = header;
  const items = await transferItems(tx, transfer, lock);
  if (!items.length) return { status: "blocked" as const, code: "invalid_state" as const };
  const impact = await transferImpact(tx, transfer, items, lock);
  if (impact.status === "blocked") return impact;
  const { effects, originalStock } = impact;
  effects.sort((a, b) => a.stockItemId - b.stockItemId || a.locationId - b.locationId);
  originalStock.sort((a, b) => a.stockItemId - b.stockItemId || a.locationId - b.locationId);
  const sourceRevision = revision({ companyId, request, transferId: transfer.id, effects, originalStock });
  const retiredRevision = revision({ voucherId: request.voucherId, transferId: transfer.id, sourceRevision });
  return {
    status: "ready" as const,
    effect: {
      companyId,
      revision: revision({ sourceRevision, kind: "stock-transfer-reverse" }),
      sourceRevision,
      stock: effects,
      originalStock,
      journals: [],
      retirements: [{ voucherId: request.voucherId, revision: retiredRevision }],
      originalRetirements: [{ voucherId: request.voucherId, revision: retiredRevision }],
    },
  };
}

async function appliedTransfer(
  tx: ReturnType<typeof asTransaction>,
  companyId: number,
  request: TransferReverseRequest,
  lock: boolean
) {
  let voucherQuery = tx
    .select()
    .from(vouchers)
    .where(and(eq(vouchers.id, request.voucherId), eq(vouchers.companyId, companyId)));
  if (lock) voucherQuery = voucherQuery.for("update") as typeof voucherQuery;
  const [voucher] = await voucherQuery;
  if (!voucher || voucher.deletedAt || voucher.optional || voucher.voucherType !== "Stock Transfer") {
    return { status: "blocked" as const, code: "invalid_state" as const };
  }
  let transferQuery = tx
    .select()
    .from(stockTransferVouchers)
    .where(eq(stockTransferVouchers.voucherId, request.voucherId));
  if (lock) transferQuery = transferQuery.for("update") as typeof transferQuery;
  const [transfer] = await transferQuery;
  if (!transfer?.inventoryApplied || !transfer.destinationLocationId) {
    return { status: "blocked" as const, code: "invalid_state" as const };
  }
  return { status: "ready" as const, transfer };
}

async function transferItems(
  tx: ReturnType<typeof asTransaction>,
  transfer: typeof stockTransferVouchers.$inferSelect,
  lock: boolean
) {
  let itemQuery = tx.select().from(stockTransferItems).where(eq(stockTransferItems.transferId, transfer.id));
  if (lock) itemQuery = itemQuery.for("update") as typeof itemQuery;
  const items = await itemQuery;
  return items;
}

async function transferImpact(
  tx: ReturnType<typeof asTransaction>,
  transfer: typeof stockTransferVouchers.$inferSelect,
  items: Awaited<ReturnType<typeof transferItems>>,
  lock: boolean
) {
  const effects: BalanceEffect[] = [];
  const originalStock: Array<{ stockItemId: number; locationId: number; quantityDelta: string; valueDelta: string }> =
    [];
  for (const item of items.sort(
    (a, b) => Number(a.sourceLocationId) - Number(b.sourceLocationId) || a.stockItemId - b.stockItemId
  )) {
    const sourceLocationId = Number(item.sourceLocationId ?? transfer.sourceLocationId);
    if (!Number.isSafeInteger(sourceLocationId) || sourceLocationId <= 0) {
      return { status: "blocked" as const, code: "invalid_state" as const };
    }
    const quantity = toDecimal(item.quantity).abs();
    const value = lineValueMoved({ valueMoved: item.valueMoved, total: item.totalAmount ?? "0" });
    let sourceQuery = tx
      .select({ quantity: inventory.quantity, averageRate: inventory.averageRate, totalValue: inventory.totalValue })
      .from(inventory)
      .where(and(eq(inventory.locationId, sourceLocationId), eq(inventory.stockItemId, item.stockItemId)));
    let destinationQuery = tx
      .select({ quantity: inventory.quantity, averageRate: inventory.averageRate, totalValue: inventory.totalValue })
      .from(inventory)
      .where(
        and(eq(inventory.locationId, transfer.destinationLocationId), eq(inventory.stockItemId, item.stockItemId))
      );
    if (lock) {
      sourceQuery = sourceQuery.for("update") as typeof sourceQuery;
      destinationQuery = destinationQuery.for("update") as typeof destinationQuery;
    }
    const [sourceRow] = await sourceQuery;
    const [destinationRow] = await destinationQuery;
    const source = balance(sourceRow);
    const destination = balance(destinationRow);
    // Conservative first slice: exact reversal must keep both rows nonnegative
    // and cannot consume value/quantity introduced after the approved transfer.
    if (destination.quantity.lessThan(quantity) || destination.value.lessThan(value)) {
      return { status: "blocked" as const, code: "dependent_movements" as const };
    }
    const sourceAfter = { newQty: source.quantity.plus(quantity), newValue: source.value.plus(value) };
    const destinationAfter = { newQty: destination.quantity.minus(quantity), newValue: destination.value.minus(value) };
    effects.push(effectRow(item.stockItemId, sourceLocationId, source, sourceAfter));
    effects.push(effectRow(item.stockItemId, transfer.destinationLocationId, destination, destinationAfter));
    originalStock.push(
      {
        stockItemId: item.stockItemId,
        locationId: sourceLocationId,
        quantityDelta: quantity.negated().toFixed(3),
        valueDelta: value.negated().toFixed(2),
      },
      {
        stockItemId: item.stockItemId,
        locationId: transfer.destinationLocationId,
        quantityDelta: quantity.toFixed(3),
        valueDelta: value.toFixed(2),
      }
    );
  }
  return { status: "ready" as const, effects, originalStock };
}
