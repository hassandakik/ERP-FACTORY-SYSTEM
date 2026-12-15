import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import { and, eq, inArray, isNull } from "drizzle-orm";

import { applyQuickAdjustmentCoreTx, planQuickAdjustmentCoreTx } from "../../routes/inventory/inventoryQuickAdjustCore";
import { classifyAccountType } from "../accounting/account/accountClassification";
import { inventoryMovementVoucherNumber } from "../accounting/perpetualInventory/inventoryMovementJournal";
import { inventoryLedgerNetTx, lineValueMoved } from "../inventory/value-exact-reversal/valueExactReversal";
import { money, toDecimal } from "../../inventoryHelperCreateNegativeLayer";
import { voucherMutationBlockReason } from "../../lib/migratedVoucherGuard";
import {
  companies,
  glInventoryCutovers,
  inventory,
  ledgerAccounts,
  stockAdjustmentItems,
  stockAdjustmentVouchers,
  voucherEntries,
  vouchers,
} from "@shared/schema";
import {
  asTransaction,
  balance,
  effectRow,
  revision,
  type AdjustmentReverseRequest,
  type BalanceEffect,
  type StockAdjustRequest,
} from "./inventoryMutationSupport";

export async function planStockAdjustDetailed(
  context: unknown,
  companyId: number,
  request: StockAdjustRequest,
  lock = false
) {
  const canonical = await planQuickAdjustmentCoreTx(
    asTransaction(context),
    {
      companyId,
      stockItemId: request.stockItemId,
      locationId: request.locationId,
      direction: request.direction,
      quantity: request.quantity,
      businessDate: request.businessDate,
    },
    { lock }
  );
  if (canonical.status === "blocked") return canonical;
  const sourceRevision = revision({ companyId, request, canonical });
  const operationId = `hmd-${createHash("sha256").update(sourceRevision).digest("hex").slice(0, 32)}`;
  const voucherKey = inventoryMovementVoucherNumber({ companyId, sourceType: "quick-adjust", sourceId: operationId });
  const journals = canonical.journal
    ? [
        {
          voucherKey,
          accountId: canonical.journal.inventoryAccountId,
          side: canonical.journal.inventorySide,
          amount: canonical.journal.amount,
        },
        {
          voucherKey,
          accountId: canonical.journal.adjustmentAccountId,
          side: canonical.journal.inventorySide === "debit" ? ("credit" as const) : ("debit" as const),
          amount: canonical.journal.amount,
        },
      ]
    : [];
  return {
    status: "ready" as const,
    operationId,
    canonical,
    effect: {
      companyId,
      revision: revision({ sourceRevision, operationId, journals, kind: "stock-adjust" }),
      sourceRevision,
      stock: [
        {
          stockItemId: request.stockItemId,
          locationId: request.locationId,
          beforeQuantity: canonical.beforeQuantity,
          afterQuantity: canonical.afterQuantity,
          beforeValue: canonical.beforeValue,
          afterValue: canonical.afterValue,
        },
      ],
      originalStock: [],
      journals,
      retirements: [],
      originalRetirements: [],
    },
  };
}

export async function planStockAdjust(context: unknown, companyId: number, request: StockAdjustRequest) {
  const planned = await planStockAdjustDetailed(context, companyId, request);
  return planned.status === "ready" ? { status: planned.status, effect: planned.effect } : planned;
}

function isProductionAdjustment(adjustmentType: string, quantity: Decimal): boolean {
  const normalized = adjustmentType.trim().toLowerCase();
  return normalized === "production" || (normalized === "mixed" && quantity.isPositive());
}

export async function planAdjustmentReverseDetailed(
  context: unknown,
  companyId: number,
  request: AdjustmentReverseRequest,
  lock = false
) {
  if (request.businessDate !== new Date().toISOString().slice(0, 10)) {
    return { status: "blocked" as const, code: "invalid_period" as const };
  }
  const tx = asTransaction(context);
  const [company] = await tx
    .select({ companyType: companies.companyType })
    .from(companies)
    .where(eq(companies.id, companyId))
    .limit(1);
  if (!company || company.companyType === "supplier_partner") {
    return { status: "blocked" as const, code: "unsupported_workflow" as const };
  }

  let voucherQuery = tx
    .select()
    .from(vouchers)
    .where(and(eq(vouchers.id, request.voucherId), eq(vouchers.companyId, companyId)))
    .limit(1);
  if (lock) voucherQuery = voucherQuery.for("update") as typeof voucherQuery;
  const [voucher] = await voucherQuery;
  if (
    !voucher ||
    voucher.deletedAt ||
    voucher.optional ||
    voucherMutationBlockReason(voucher) ||
    !["Production", "Consumption", "Mixed", "Stock Adjustment"].includes(voucher.voucherType)
  ) {
    return { status: "blocked" as const, code: "invalid_state" as const };
  }

  let adjustmentQuery = tx
    .select()
    .from(stockAdjustmentVouchers)
    .where(eq(stockAdjustmentVouchers.voucherId, request.voucherId))
    .limit(1);
  if (lock) adjustmentQuery = adjustmentQuery.for("update") as typeof adjustmentQuery;
  const [adjustment] = await adjustmentQuery;
  if (!adjustment) return { status: "blocked" as const, code: "invalid_state" as const };

  let itemQuery = tx.select().from(stockAdjustmentItems).where(eq(stockAdjustmentItems.adjustmentId, adjustment.id));
  if (lock) itemQuery = itemQuery.for("update") as typeof itemQuery;
  const items = (await itemQuery).sort((left, right) => left.stockItemId - right.stockItemId || left.id - right.id);
  if (!items.length || new Set(items.map((item) => item.stockItemId)).size !== items.length) {
    return { status: "blocked" as const, code: "invalid_state" as const };
  }

  let entryQuery = tx.select().from(voucherEntries).where(eq(voucherEntries.voucherId, request.voucherId));
  if (lock) entryQuery = entryQuery.for("share") as typeof entryQuery;
  const entries = await entryQuery;
  const stock: BalanceEffect[] = [];
  const originalStock: Array<{
    stockItemId: number;
    locationId: number;
    quantityDelta: string;
    valueDelta: string;
  }> = [];
  let subLedgerDelta = new Decimal(0);
  for (const item of items) {
    if (item.valueMoved === null) {
      return { status: "blocked" as const, code: "unverified_valuation" as const };
    }
    const signedQuantity = toDecimal(item.quantity);
    const quantity = signedQuantity.abs();
    const value = lineValueMoved({ valueMoved: item.valueMoved, total: item.totalAmount });
    if (!quantity.isPositive() || value.isNegative()) {
      return { status: "blocked" as const, code: "invalid_state" as const };
    }
    let balanceQuery = tx
      .select({ quantity: inventory.quantity, averageRate: inventory.averageRate, totalValue: inventory.totalValue })
      .from(inventory)
      .where(
        and(
          eq(inventory.companyId, companyId),
          eq(inventory.locationId, adjustment.locationId),
          eq(inventory.stockItemId, item.stockItemId)
        )
      )
      .limit(1);
    if (lock) balanceQuery = balanceQuery.for("update") as typeof balanceQuery;
    const [row] = await balanceQuery;
    const before = balance(row);
    const production = isProductionAdjustment(adjustment.adjustmentType, signedQuantity);
    if (production && (before.quantity.lessThan(quantity) || before.value.lessThan(value))) {
      return { status: "blocked" as const, code: "dependent_movements" as const };
    }
    const quantityDelta = production ? quantity.negated() : quantity;
    const valueDelta = production ? value.negated() : value;
    const after = { newQty: before.quantity.plus(quantityDelta), newValue: before.value.plus(valueDelta) };
    stock.push(effectRow(item.stockItemId, adjustment.locationId, before, after));
    originalStock.push({
      stockItemId: item.stockItemId,
      locationId: adjustment.locationId,
      quantityDelta: quantityDelta.negated().toFixed(3),
      valueDelta: valueDelta.negated().toFixed(2),
    });
    subLedgerDelta = subLedgerDelta.plus(valueDelta);
  }

  const ledgerBefore = await inventoryLedgerNetTx(tx, companyId, [request.voucherId]);
  const residual = subLedgerDelta.plus(ledgerBefore).toDecimalPlaces(2);
  const sourceRevision = revision({
    companyId,
    request,
    voucher,
    adjustment,
    items,
    entries,
    stock,
    originalStock,
    ledgerBefore: ledgerBefore.toFixed(2),
    residual: residual.toFixed(2),
  });
  const retiredRevision = revision({ voucherId: request.voucherId, sourceRevision });
  const journals: Array<{
    voucherKey: string;
    accountId: number;
    side: "debit" | "credit";
    amount: string;
  }> = [];
  if (!residual.isZero()) {
    let cutoverQuery = tx
      .select({ status: glInventoryCutovers.status, effectiveFrom: glInventoryCutovers.effectiveFrom })
      .from(glInventoryCutovers)
      .where(eq(glInventoryCutovers.companyId, companyId))
      .limit(1);
    if (lock) cutoverQuery = cutoverQuery.for("share") as typeof cutoverQuery;
    const [cutover] = await cutoverQuery;
    if (cutover?.status === "ACTIVE" && request.businessDate >= cutover.effectiveFrom) {
      let accountQuery = tx
        .select({
          id: ledgerAccounts.id,
          code: ledgerAccounts.code,
          accountType: ledgerAccounts.accountType,
          subType: ledgerAccounts.subType,
        })
        .from(ledgerAccounts)
        .where(
          and(
            eq(ledgerAccounts.companyId, companyId),
            inArray(ledgerAccounts.code, ["INVENTORY", "INVENTORY_ADJUSTMENT"]),
            isNull(ledgerAccounts.deletedAt)
          )
        );
      if (lock) accountQuery = accountQuery.for("share") as typeof accountQuery;
      const accounts = await accountQuery;
      const inventoryAccount = accounts.find((account) => account.code === "INVENTORY");
      const adjustmentAccount = accounts.find((account) => account.code === "INVENTORY_ADJUSTMENT");
      if (
        !inventoryAccount ||
        !adjustmentAccount ||
        classifyAccountType(inventoryAccount.accountType, inventoryAccount.subType) !== "asset"
      ) {
        return { status: "blocked" as const, code: "invalid_account" as const };
      }
      const voucherKey = inventoryMovementVoucherNumber({
        companyId,
        sourceType: "stock-adjustment-delete",
        sourceId: request.voucherId,
      });
      journals.push(
        {
          voucherKey,
          accountId: inventoryAccount.id,
          side: residual.isPositive() ? "debit" : "credit",
          amount: residual.abs().toFixed(2),
        },
        {
          voucherKey,
          accountId: adjustmentAccount.id,
          side: residual.isPositive() ? "credit" : "debit",
          amount: residual.abs().toFixed(2),
        }
      );
    }
  }

  stock.sort((left, right) => left.stockItemId - right.stockItemId || left.locationId - right.locationId);
  originalStock.sort((left, right) => left.stockItemId - right.stockItemId || left.locationId - right.locationId);
  return {
    status: "ready" as const,
    effect: {
      companyId,
      revision: revision({ sourceRevision, retiredRevision, journals, kind: "stock-adjustment-reverse" }),
      sourceRevision,
      stock,
      originalStock,
      journals,
      retirements: [{ voucherId: request.voucherId, revision: retiredRevision }],
      originalRetirements: [{ voucherId: request.voucherId, revision: retiredRevision }],
    },
  };
}

export async function planAdjustmentReverse(context: unknown, companyId: number, request: AdjustmentReverseRequest) {
  return planAdjustmentReverseDetailed(context, companyId, request);
}
