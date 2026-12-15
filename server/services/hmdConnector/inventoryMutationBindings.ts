import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import type { PoolClient } from "pg";

import type { DbTransaction } from "../../db";
import { issueOutcome, receiptOutcome } from "../../inventoryHelperReceiptOutcome";
import { money, toDecimal } from "../../inventoryHelperCreateNegativeLayer";
import { writeAuditEvent } from "../audit/auditService";
import { inventoryMovementVoucherNumber } from "../accounting/perpetualInventory/inventoryMovementJournal";
import { classifyAccountType } from "../accounting/account/accountClassification";
import { createStockTransferTx } from "../inventory/createStockTransfer";
import { inventoryLedgerNetTx, lineValueMoved } from "../inventory/value-exact-reversal/valueExactReversal";
import { deleteStockTransferVoucher } from "../stock-transfer-deletion/stockTransferDeletion";
import { deleteStockAdjustmentVoucher } from "../stockAdjustmentDeletion";
import { createHmdContainerTrackingBindings } from "./containerTrackingBindings";
import {
  companies,
  glInventoryCutovers,
  inventory,
  ledgerAccounts,
  locations,
  stockAdjustmentItems,
  stockAdjustmentVouchers,
  stockItems,
  stockTransferItems,
  stockTransferVouchers,
  voucherEntries,
  vouchers,
} from "@shared/schema";
import { applyQuickAdjustmentCoreTx, planQuickAdjustmentCoreTx } from "../../routes/inventory/inventoryQuickAdjustCore";
import { voucherMutationBlockReason } from "../../lib/migratedVoucherGuard";

const SYSTEM_WRITE_ROLES = new Set(["Admin", "Developer"]);

type ConnectorActor = { employeeId: string };
type TransferRequest = {
  sourceLocationId: number;
  destinationLocationId: number;
  businessDate: string;
  items: Array<{ stockItemId: number; quantity: string }>;
  reason: string;
};
type TransferReverseRequest = { voucherId: number; businessDate: string; reason: string };
type StockAdjustRequest = {
  stockItemId: number;
  locationId: number;
  direction: "add" | "subtract";
  quantity: string;
  businessDate: string;
  reason: string;
};
type AdjustmentReverseRequest = { voucherId: number; businessDate: string; reason: string };
type BalanceEffect = {
  stockItemId: number;
  locationId: number;
  beforeQuantity: string;
  afterQuantity: string;
  beforeValue: string;
  afterValue: string;
};

function asTransaction(context: unknown): DbTransaction {
  if (!context || typeof (context as PoolClient).query !== "function") throw new Error("HMD transaction required");
  return drizzle(context as PoolClient) as unknown as DbTransaction;
}

function revision(value: unknown): string {
  return `hmd-${createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;
}

function balance(row: { quantity: string; averageRate: string; totalValue: string } | undefined) {
  return {
    quantity: toDecimal(row?.quantity ?? "0"),
    rate: toDecimal(row?.averageRate ?? "0"),
    value: money(toDecimal(row?.totalValue ?? "0")),
  };
}

function effectRow(
  stockItemId: number,
  locationId: number,
  before: ReturnType<typeof balance>,
  after: { newQty: Decimal; newValue: Decimal }
): BalanceEffect {
  return {
    stockItemId,
    locationId,
    beforeQuantity: before.quantity.toFixed(3),
    afterQuantity: after.newQty.toFixed(3),
    beforeValue: before.value.toFixed(2),
    afterValue: money(after.newValue).toFixed(2),
  };
}

async function authorizeMutation(context: unknown, actor: ConnectorActor, companyId: number): Promise<boolean> {
  if (!actor?.employeeId || !Number.isSafeInteger(companyId) || companyId <= 0) return false;
  const client = context as PoolClient;
  const result = await client.query<{ active: boolean; role: string; pos_view_only: boolean | null }>(
    `SELECT u.active,r.role,r.pos_view_only
       FROM users u JOIN user_company_roles r ON r.user_id=u.id AND r.company_id=$2
      WHERE u.id=$1 ORDER BY r.id LIMIT 1`,
    [actor.employeeId, companyId]
  );
  const row = result.rows[0];
  // Initial canonical mutation binding is deliberately narrower than browser
  // routes: only current system writers are eligible, never POS/read-only roles.
  return row?.active === true && row.pos_view_only !== true && SYSTEM_WRITE_ROLES.has(row.role);
}

async function planStockAdjustDetailed(context: unknown, companyId: number, request: StockAdjustRequest, lock = false) {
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

async function planStockAdjust(context: unknown, companyId: number, request: StockAdjustRequest) {
  const planned = await planStockAdjustDetailed(context, companyId, request);
  return planned.status === "ready" ? { status: planned.status, effect: planned.effect } : planned;
}

function isProductionAdjustment(adjustmentType: string, quantity: Decimal): boolean {
  const normalized = adjustmentType.trim().toLowerCase();
  return normalized === "production" || (normalized === "mixed" && quantity.isPositive());
}

async function planAdjustmentReverseDetailed(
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

async function planAdjustmentReverse(context: unknown, companyId: number, request: AdjustmentReverseRequest) {
  return planAdjustmentReverseDetailed(context, companyId, request);
}

async function planTransfer(context: unknown, companyId: number, request: TransferRequest, lock = false) {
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

async function planTransferReverse(context: unknown, companyId: number, request: TransferReverseRequest, lock = false) {
  if (request.businessDate !== new Date().toISOString().slice(0, 10)) {
    return { status: "blocked" as const, code: "invalid_period" as const };
  }
  const tx = asTransaction(context);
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
  let itemQuery = tx.select().from(stockTransferItems).where(eq(stockTransferItems.transferId, transfer.id));
  if (lock) itemQuery = itemQuery.for("update") as typeof itemQuery;
  const items = await itemQuery;
  if (!items.length) return { status: "blocked" as const, code: "invalid_state" as const };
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

function sameEffect(left: unknown, right: unknown): boolean {
  const stable = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(stable);
    if (value && typeof value === "object") {
      return Object.fromEntries(
        Object.entries(value as Record<string, unknown>)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([key, child]) => [key, stable(child)])
      );
    }
    return value;
  };
  return JSON.stringify(stable(left)) === JSON.stringify(stable(right));
}

/**
 * The first canonical HMD mutation binding. Business writes only call the ERP's
 * transaction-owned stock-transfer service; the adapter adds no SQL write path.
 */
export function createHmdInventoryMutationBindings(input: { erpCommit: string }) {
  if (!/^[a-f0-9]{40}$/.test(input.erpCommit)) throw new Error("Invalid HMD ERP revision");
  return [
    ...createHmdContainerTrackingBindings(input),
    Object.freeze({
      key: "stock_adjust",
      reviewId: `erp-stock-adjust-${input.erpCommit.slice(0, 12)}`,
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
          toDecimal(current.quantity).toFixed(3) !== locked.canonical.afterQuantity ||
          money(toDecimal(current.totalValue)).toFixed(2) !== locked.canonical.afterValue
        ) {
          throw new Error("HMD stock adjustment read-back mismatch");
        }
        const expectedJournals = locked.effect.journals;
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
            throw new Error(`HMD stock adjustment journal read-back mismatch: ${JSON.stringify({ actual, expected })}`);
          }
        }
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
    }),
    Object.freeze({
      key: "adjustment_reverse",
      reviewId: `erp-stock-adjustment-reverse-${input.erpCommit.slice(0, 12)}`,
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
        const [remainingAdjustment] = await tx
          .select({ id: stockAdjustmentVouchers.id })
          .from(stockAdjustmentVouchers)
          .where(eq(stockAdjustmentVouchers.voucherId, plan.request.voucherId))
          .limit(1);
        if (remainingAdjustment) throw new Error("HMD stock adjustment lifecycle was not retired");
        const expectedJournals = locked.effect.journals;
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
            throw new Error("HMD stock adjustment reversal journal read-back mismatch");
          }
        }
        return { receiptId: `stock-adjustment-reverse-${plan.request.voucherId}` };
      },
    }),
    Object.freeze({
      key: "stock_transfer",
      reviewId: `erp-stock-transfer-${input.erpCommit.slice(0, 12)}`,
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
    }),
    Object.freeze({
      key: "transfer_reverse",
      reviewId: `erp-stock-transfer-reverse-${input.erpCommit.slice(0, 12)}`,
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
    }),
  ];
}
