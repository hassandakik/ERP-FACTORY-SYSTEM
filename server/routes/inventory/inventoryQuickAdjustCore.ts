import { utcToday } from "../../lib/dateUtils";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { companies, glInventoryCutovers, inventory, ledgerAccounts, locations, stockItems } from "@shared/schema";

import type { DbTransaction } from "../../db";
import { adjustInventory } from "../../inventoryHelper";
import { inventoryQuantity } from "../../lib/inventoryMath";
import { createDatabaseStockMovementAdapter } from "../../services/inventory/databaseStockMovementAdapter";
import { postStockMovementTx } from "../../services/inventory/stockMovementIntegrityService";
import {
  inventoryMovementLine,
  postInventoryMovementJournalTx,
} from "../../services/accounting/perpetualInventory/inventoryMovementJournal";
import { writeAuditEvent } from "../../services/audit";
import { InventoryRouteError } from "./inventoryErrors";
import type { InventoryAuditActor } from "./inventoryRequestContext";
import { parseMoneyInput, toMoney } from "../../lib/money";
import { costMemory, issueOutcome, receiptOutcome } from "../../inventoryHelperReceiptOutcome";
import { money, toDecimal } from "../../inventoryHelperCreateNegativeLayer";
import { classifyAccountType } from "../../services/accounting/account/accountClassification";

const canonicalStockMovementAdapter = createDatabaseStockMovementAdapter();

export interface QuickAdjustmentCoreInput {
  companyId: number;
  stockItem: { id: number; code: string };
  location: { id: number; name: string };
  direction: "add" | "subtract";
  quantity: number | string;
  actor: InventoryAuditActor;
  /** Identifies the movement for idempotency; the LAN operation id when replayed. */
  operationId: string;
  /** ISO instant the movement happened (the LAN commit time when replayed). */
  occurredAt: string;
  /** Only an Admin/Developer approve-override decision may set this. */
  allowNegative: boolean;
}

export interface QuickAdjustmentCoreResult {
  previousQuantity: number;
  newQuantity: number;
  adjustedQuantity: number;
  normalizedQuantity: string;
  movementId: number;
}

export interface QuickAdjustmentPlanInput {
  companyId: number;
  stockItemId: number;
  locationId: number;
  direction: "add" | "subtract";
  quantity: number | string;
  businessDate: string;
}

export interface QuickAdjustmentPlanReady {
  status: "ready";
  stockItem: { id: number; code: string };
  location: { id: number; name: string };
  beforeQuantity: string;
  afterQuantity: string;
  beforeValue: string;
  afterValue: string;
  valueDelta: string;
  journal: null | {
    inventoryAccountId: number;
    adjustmentAccountId: number;
    amount: string;
    inventorySide: "debit" | "credit";
  };
}

export type QuickAdjustmentPlanResult =
  | QuickAdjustmentPlanReady
  | {
      status: "blocked";
      code:
        | "invalid_location"
        | "invalid_item"
        | "invalid_period"
        | "insufficient_stock"
        | "invalid_account"
        | "unsupported_workflow";
    };

/** Thrown when a subtraction would take this location's stock below zero. */
/** An internal invariant broke (a machine code, never shown to users verbatim). */
export class QuickAdjustmentInvariantError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "QuickAdjustmentInvariantError";
  }
}

export class QuickAdjustmentNegativeStockError extends InventoryRouteError {
  constructor(
    readonly requested: number,
    readonly available: number
  ) {
    super(400, `Cannot subtract ${requested} units. Only ${available} units available at this location.`);
  }
}

export function quickAdjustmentIdempotencyKey(companyId: number, operationId: string): string {
  return `inventory-quick-adjust:${companyId}:${operationId}`;
}

/**
 * Computes the exact quantity, value and perpetual-ledger effect that the
 * canonical quick-adjustment writer below will produce. The execution path
 * asks for locks, then compares this complete plan to the approved image.
 */
export async function planQuickAdjustmentCoreTx(
  tx: DbTransaction,
  input: QuickAdjustmentPlanInput,
  options: { lock?: boolean } = {}
): Promise<QuickAdjustmentPlanResult> {
  const quantity = toDecimal(input.quantity);
  const today = utcToday();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.businessDate) || input.businessDate !== today) {
    return { status: "blocked", code: "invalid_period" };
  }
  if (!quantity.isFinite() || !quantity.isPositive()) return { status: "blocked", code: "invalid_item" };

  if (options.lock) {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${`hmd-quick-adjust:${input.companyId}:${input.locationId}:${input.stockItemId}`}, 0))`
    );
  }

  const targets = await adjustmentTargets(tx, input);
  if (targets.status === "blocked") return targets;
  const { location, stockItem } = targets;

  const balances = await adjustmentBalances(tx, input, options, quantity);
  if (balances.status === "blocked") return balances;
  const { beforeQuantity, beforeValue, outcome, afterValue, valueDelta } = balances;
  let journal: QuickAdjustmentPlanReady["journal"] = null;

  if (!valueDelta.isZero()) {
    const result = await adjustmentJournal(tx, input, options, valueDelta);
    if (result.status === "blocked") return result;
    journal = result.journal;
  }

  return {
    status: "ready",
    stockItem,
    location,
    beforeQuantity: beforeQuantity.toFixed(3),
    afterQuantity: outcome.newQty.toFixed(3),
    beforeValue: beforeValue.toFixed(2),
    afterValue: afterValue.toFixed(2),
    valueDelta: valueDelta.toFixed(2),
    journal,
  };
}

/**
 * The single implementation of a quick adjustment: inventory balance, the
 * canonical stock movement, the perpetual-inventory journal and the audit,
 * all on the caller's transaction. Used by the live route and by the Phase 9
 * cloud replay of a factory LAN movement, so both produce identical effects.
 */
export async function applyQuickAdjustmentCoreTx(
  tx: DbTransaction,
  input: QuickAdjustmentCoreInput
): Promise<QuickAdjustmentCoreResult> {
  const { companyId, stockItem, location } = input;
  const { normalizedQuantity, adjustedQuantity, preAdjustmentRate } = await validateAdjustmentQuantity(tx, input);
  const adjustment = await adjustInventory(tx, location.id, stockItem.id, adjustedQuantity, companyId);
  const movementUnitCost =
    input.direction === "subtract" && Number.isFinite(preAdjustmentRate)
      ? Math.max(preAdjustmentRate, 0)
      : adjustment.averageRate;
  const movement = await postStockMovementTx(
    tx,
    {
      companyId,
      stockItemId: stockItem.id,
      kind: "adjustment",
      quantity: inventoryQuantity(normalizedQuantity),
      unitCost: String(movementUnitCost),
      fromLocationId: input.direction === "subtract" ? location.id : undefined,
      toLocationId: input.direction === "add" ? location.id : undefined,
      occurredAt: input.occurredAt,
      source: {
        sourceType: "inventory_quick_adjustment",
        sourceId: input.operationId,
        idempotencyKey: quickAdjustmentIdempotencyKey(companyId, input.operationId),
      },
      allowNegativeStock: true,
    },
    canonicalStockMovementAdapter
  );
  // Wave 11: under perpetual inventory the ledger moves with the sub-ledger
  // (Dr/Cr Inventory against INVENTORY_ADJUSTMENT), in this transaction.
  const journal = await postInventoryMovementJournalTx(tx, {
    companyId,
    sourceType: "quick-adjust",
    sourceId: input.operationId,
    date: input.occurredAt.slice(0, 10),
    reference: `${stockItem.code} @ ${location.name}`,
    lines: [inventoryMovementLine(adjustment, { stockItemId: stockItem.id, locationId: location.id })],
    offsetAccountCode: "INVENTORY_ADJUSTMENT",
    narration: "Inventory quick adjustment",
    actor: input.actor,
    locationId: location.id,
  });
  // The audit is written with the movement: both commit or neither does.
  await auditAdjustment(tx, input, adjustment, adjustedQuantity, journal);
  const movementId = movement.movements[0]?.id;
  if (!Number.isSafeInteger(movementId) || movementId < 1) {
    throw new QuickAdjustmentInvariantError("QUICK_ADJUST_MOVEMENT_NOT_RECORDED");
  }
  return {
    previousQuantity: adjustment.previousQuantity,
    newQuantity: adjustment.newQuantity,
    adjustedQuantity,
    normalizedQuantity: inventoryQuantity(normalizedQuantity),
    movementId,
  };
}

async function validateAdjustmentQuantity(tx: DbTransaction, input: QuickAdjustmentCoreInput) {
  const { stockItem, location } = input;
  const [existingInventory] = await tx
    .select()
    .from(inventory)
    .where(and(eq(inventory.stockItemId, stockItem.id), eq(inventory.locationId, location.id)))
    .limit(1);

  const normalizedQuantity = parseMoneyInput(inventoryQuantity(input.quantity))?.toNumber() ?? NaN;
  if (!Number.isFinite(normalizedQuantity) || normalizedQuantity <= 0) {
    throw new InventoryRouteError(400, "Quantity must be at least 0.001 units.");
  }

  const currentQuantity = existingInventory ? toMoney(existingInventory.quantity).toNumber() : 0;
  const adjustedQuantity = input.direction === "add" ? normalizedQuantity : -normalizedQuantity;
  const newQuantity = currentQuantity + adjustedQuantity;
  if (newQuantity < 0 && !input.allowNegative) {
    throw new QuickAdjustmentNegativeStockError(normalizedQuantity, currentQuantity);
  }

  const preAdjustmentRate = existingInventory ? toMoney(existingInventory.averageRate).toNumber() : 0;
  return { normalizedQuantity, adjustedQuantity, preAdjustmentRate };
}

async function auditAdjustment(
  tx: DbTransaction,
  input: QuickAdjustmentCoreInput,
  adjustment: Awaited<ReturnType<typeof adjustInventory>>,
  adjustedQuantity: number,
  journal: Awaited<ReturnType<typeof postInventoryMovementJournalTx>>
) {
  const { stockItem, location, companyId } = input;
  await writeAuditEvent(
    {
      ...input.actor,
      companyId,
      action: "update",
      tableName: "inventory",
      recordId: stockItem.id,
      recordIdentifier: `${stockItem.code} @ ${location.name}`,
      changes: {
        item: { old: stockItem.code, new: stockItem.code },
        location: { new: location.name },
        adjustmentType: { new: input.direction === "add" ? "Add Stock" : "Subtract Stock" },
        quantity: { old: String(adjustment.previousQuantity), new: String(adjustment.newQuantity) },
        adjustment: { new: `${input.direction === "add" ? "+" : "-"}${Math.abs(adjustedQuantity)}` },
        valueDelta: { new: adjustment.valueDelta },
        ...(journal ? { journal: { new: journal.voucherNumber } } : {}),
      },
    },
    tx
  );
}

async function adjustmentTargets(tx: DbTransaction, input: QuickAdjustmentPlanInput) {
  const [company] = await tx
    .select({ companyType: companies.companyType })
    .from(companies)
    .where(eq(companies.id, input.companyId))
    .limit(1);
  if (!company || company.companyType === "supplier_partner") {
    return { status: "blocked", code: "unsupported_workflow" } as const;
  }

  const [location] = await tx
    .select({ id: locations.id, name: locations.name })
    .from(locations)
    .where(and(eq(locations.id, input.locationId), eq(locations.companyId, input.companyId)))
    .limit(1);
  if (!location) return { status: "blocked", code: "invalid_location" } as const;

  const [stockItem] = await tx
    .select({ id: stockItems.id, code: stockItems.code })
    .from(stockItems)
    .where(
      and(eq(stockItems.id, input.stockItemId), eq(stockItems.companyId, input.companyId), isNull(stockItems.deletedAt))
    )
    .limit(1);
  if (!stockItem) return { status: "blocked", code: "invalid_item" } as const;
  return { status: "ready", location, stockItem } as const;
}

async function adjustmentJournal(
  tx: DbTransaction,
  input: QuickAdjustmentPlanInput,
  options: { lock?: boolean },
  valueDelta: ReturnType<typeof toDecimal>
) {
  let cutoverQuery = tx
    .select({ status: glInventoryCutovers.status, effectiveFrom: glInventoryCutovers.effectiveFrom })
    .from(glInventoryCutovers)
    .where(eq(glInventoryCutovers.companyId, input.companyId))
    .limit(1);
  if (options.lock) cutoverQuery = cutoverQuery.for("share") as typeof cutoverQuery;
  const [cutover] = await cutoverQuery;
  if (!cutover || cutover.status !== "ACTIVE" || input.businessDate < cutover.effectiveFrom) {
    return { status: "blocked", code: "unsupported_workflow" } as const;
  }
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
        eq(ledgerAccounts.companyId, input.companyId),
        inArray(ledgerAccounts.code, ["INVENTORY", "INVENTORY_ADJUSTMENT"]),
        isNull(ledgerAccounts.deletedAt)
      )
    );
  if (options.lock) accountQuery = accountQuery.for("share") as typeof accountQuery;
  const accounts = await accountQuery;
  const inventoryAccount = accounts.find((account) => account.code === "INVENTORY");
  const adjustmentAccount = accounts.find((account) => account.code === "INVENTORY_ADJUSTMENT");
  if (
    !inventoryAccount ||
    !adjustmentAccount ||
    classifyAccountType(inventoryAccount.accountType, inventoryAccount.subType) !== "asset"
  ) {
    return { status: "blocked", code: "invalid_account" } as const;
  }
  const journal: QuickAdjustmentPlanReady["journal"] = {
    inventoryAccountId: inventoryAccount.id,
    adjustmentAccountId: adjustmentAccount.id,
    amount: valueDelta.abs().toFixed(2),
    inventorySide: valueDelta.isPositive() ? "debit" : "credit",
  };
  return { status: "ready", journal } as const;
}

async function adjustmentBalances(
  tx: DbTransaction,
  input: QuickAdjustmentPlanInput,
  options: { lock?: boolean },
  quantity: ReturnType<typeof toDecimal>
) {
  let balanceQuery = tx
    .select({ quantity: inventory.quantity, averageRate: inventory.averageRate, totalValue: inventory.totalValue })
    .from(inventory)
    .where(
      and(
        eq(inventory.companyId, input.companyId),
        eq(inventory.locationId, input.locationId),
        eq(inventory.stockItemId, input.stockItemId)
      )
    )
    .limit(1);
  if (options.lock) balanceQuery = balanceQuery.for("update") as typeof balanceQuery;
  const [row] = await balanceQuery;
  const beforeQuantity = toDecimal(row?.quantity ?? "0");
  const beforeValue = money(toDecimal(row?.totalValue ?? "0"));
  const beforeRate = toDecimal(row?.averageRate ?? "0");
  if (input.direction === "subtract" && beforeQuantity.lessThan(quantity)) {
    return { status: "blocked", code: "insufficient_stock" } as const;
  }

  const outcome =
    input.direction === "add"
      ? receiptOutcome(
          beforeQuantity,
          beforeValue,
          beforeRate,
          quantity,
          money(quantity.times(costMemory(beforeQuantity, beforeValue, beforeRate)))
        )
      : issueOutcome(beforeQuantity, beforeValue, beforeRate, quantity);
  const afterValue = money(outcome.newValue);
  const valueDelta = afterValue.minus(beforeValue).toDecimalPlaces(2);
  return { status: "ready", beforeQuantity, beforeValue, outcome, afterValue, valueDelta } as const;
}
