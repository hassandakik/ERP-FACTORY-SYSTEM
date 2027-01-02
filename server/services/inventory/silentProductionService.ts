/**
 * Silent production / consumption (Settings > Data Tools, developer only): adjust a
 * location's stock without a daybook voucher, while still writing the canonical stock
 * movement and, under perpetual inventory, the inventory adjustment journal.
 *
 * Moved out of server/routes/import/silent-production.ts (audit item 4.2); the route
 * now parses the request, authorizes it (role and body-id ownership) and maps errors.
 */
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { inventory } from "@shared/schema";
import { db } from "../../db";
import { adjustInventory } from "../../inventoryHelper";
import { inventoryQuantity, toInventoryDecimal } from "../../lib/inventoryMath";
import { parseMoneyInput } from "../../lib/money";
import {
  inventoryMovementLine,
  postInventoryMovementJournalTx,
  type InventoryMovementLine,
} from "../accounting/perpetualInventory/inventoryMovementJournal";
import { companyDayOf } from "../accounting/companyBusinessDate";
import { createDatabaseStockMovementAdapter } from "./databaseStockMovementAdapter";
import { postStockMovementTx } from "./stockMovementIntegrityService";

const canonicalStockMovementAdapter = createDatabaseStockMovementAdapter();

export type SilentProductionType = "Production" | "Consumption";

/** One requested line, as received; invalid or non-positive lines are skipped. */
export interface SilentProductionLine {
  stockItemId?: number | string | null;
  quantity?: number | string | null;
  rate?: number | string | null;
}

export interface SilentProductionInput {
  companyId: number;
  locationId: number;
  type: SilentProductionType;
  items: SilentProductionLine[];
  actor: { userId: string; username: string } | null;
}

export interface SilentProductionResult {
  applied: number;
}

/**
 * Apply the lines in one transaction. The caller has already checked that the location
 * and every stock item belong to `companyId`.
 */
export async function applySilentProduction(input: SilentProductionInput): Promise<SilentProductionResult> {
  const { companyId, locationId, type, items, actor } = input;

  const operationId = randomUUID();
  const occurredAt = new Date().toISOString();
  let applied = 0;

  await db.transaction(async (tx) => {
    const movementLines: InventoryMovementLine[] = [];
    for (let index = 0; index < items.length; index++) {
      const item = items[index];
      const parsedQty = parseMoneyInput(item.quantity);
      const normalizedQty = parsedQty ? Number(inventoryQuantity(parsedQty.abs())) : 0;
      const parsedRate = parseMoneyInput(item.rate || "0");
      const resolveRate = () => (parsedRate && parsedRate.gte(0) ? parsedRate.toNumber() : 0);
      const rate = resolveRate();
      if (normalizedQty <= 0 || !item.stockItemId) continue;
      const stockItemId = parseInt(String(item.stockItemId));
      if (!Number.isInteger(stockItemId) || stockItemId <= 0) continue;
      let movementUnitCost = rate;
      if (type === "Consumption") {
        const [existingInventory] = await tx
          .select({ averageRate: inventory.averageRate })
          .from(inventory)
          .where(and(eq(inventory.stockItemId, stockItemId), eq(inventory.locationId, locationId)))
          .limit(1);
        movementUnitCost = Math.max(toInventoryDecimal(existingInventory?.averageRate).toNumber(), 0);
      }
      const delta = type === "Production" ? normalizedQty : -normalizedQty;
      const resolveProductionRate = () => (type === "Production" ? rate : undefined);
      const adjustment = await adjustInventory(tx, locationId, stockItemId, delta, companyId, resolveProductionRate());
      movementLines.push(inventoryMovementLine(adjustment, { stockItemId, locationId }));
      const buildPostStockMovementTxInput = (): Parameters<typeof postStockMovementTx>[1] => ({
        companyId,
        stockItemId,
        kind: "adjustment",
        quantity: inventoryQuantity(normalizedQty),
        unitCost: String(movementUnitCost),
        fromLocationId: type === "Consumption" ? locationId : undefined,
        toLocationId: type === "Production" ? locationId : undefined,
        occurredAt,
        source: {
          sourceType: type === "Production" ? "silent_production" : "silent_consumption",
          sourceId: operationId,
          idempotencyKey: `silent-production:${companyId}:${operationId}:${index}:${stockItemId}`,
        },
        allowNegativeStock: true,
      });
      await postStockMovementTx(tx, buildPostStockMovementTxInput(), canonicalStockMovementAdapter);
      applied++;
    }
    // Wave 11: under perpetual inventory the ledger moves with the sub-ledger.
    const businessDate = await companyDayOf(companyId, occurredAt, tx);
    const buildPostInventoryMovementJournalTxInput = (): Parameters<typeof postInventoryMovementJournalTx>[1] => ({
      companyId,
      sourceType: type === "Production" ? "silent-production" : "silent-consumption",
      sourceId: operationId,
      date: businessDate,
      reference: `${type} ${operationId.slice(0, 8)}`,
      lines: movementLines,
      offsetAccountCode: "INVENTORY_ADJUSTMENT",
      narration: type === "Production" ? "Silent production" : "Silent consumption",
      actor,
      locationId,
    });
    await postInventoryMovementJournalTx(tx, buildPostInventoryMovementJournalTxInput());
  });
  return { applied };
}
