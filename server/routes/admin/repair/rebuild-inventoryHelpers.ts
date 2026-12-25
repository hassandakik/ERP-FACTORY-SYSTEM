// Extracted from ./rebuild-inventory.ts
import Decimal from "decimal.js";
import {
  addInventoryValues,
  inventoryMoney,
  inventoryQuantity,
  subtractInventoryValues,
  toInventoryDecimal,
} from "../../../lib/inventoryMath";
import { db } from "../../../db";
import { z } from "zod";
import { emptyQuery, type RequestSchemas } from "../../../lib/validateRequest";
import { inventory, stockItems, stockTransferVouchers, vouchers, locations } from "@shared/schema";
import { eq, and, inArray, isNull } from "drizzle-orm";

export const rebuildInventoryInput = {
  query: emptyQuery,
  // client/src/pages/inventory-repair/InventoryRepair.tsx sends { dryRun: boolean }; absent means a dry run. The other
  // fields are read by the requireValidatedUnsafeInput / requirePrivilegedOperation layer in adminRoutes.ts.
  body: z.strictObject({
    dryRun: z.boolean().optional(),
    reason: z.string().optional(),
    confirmationToken: z.string().optional(),
    idempotencyKey: z.string().optional(),
    sourceId: z.string().optional(),
  }),
} satisfies RequestSchemas;

export type ExpectedInventory = Map<string, { quantity: Decimal; totalValue: Decimal }>;

export type InventoryDiscrepancy = {
  locationId: number;
  stockItemId: number;
  currentQty: Decimal;
  expectedQty: Decimal;
  difference: Decimal;
  currentValue: Decimal;
  expectedValue: Decimal;
};

/** Finds (and, unless a dry run, fixes) transfer vouchers whose inventoryApplied flag disagrees with optional. */
export async function fixStaleTransferFlags(companyId: number, dryRun: boolean) {
  const staleOptionalTrue = await db
    .select({ stId: stockTransferVouchers.id, voucherId: stockTransferVouchers.voucherId })
    .from(stockTransferVouchers)
    .innerJoin(vouchers, eq(vouchers.id, stockTransferVouchers.voucherId))
    .where(
      and(
        eq(vouchers.companyId, companyId),
        eq(vouchers.optional, true),
        eq(stockTransferVouchers.inventoryApplied, true),
        isNull(vouchers.deletedAt)
      )
    );

  const staleNonOptionalFalse = await db
    .select({ stId: stockTransferVouchers.id, voucherId: stockTransferVouchers.voucherId })
    .from(stockTransferVouchers)
    .innerJoin(vouchers, eq(vouchers.id, stockTransferVouchers.voucherId))
    .where(
      and(
        eq(vouchers.companyId, companyId),
        eq(vouchers.optional, false),
        eq(stockTransferVouchers.inventoryApplied, false),
        isNull(vouchers.deletedAt)
      )
    );

  const staleFlagsTotalCount = staleOptionalTrue.length + staleNonOptionalFalse.length;

  if (!dryRun) {
    if (staleOptionalTrue.length > 0) {
      await db
        .update(stockTransferVouchers)
        .set({ inventoryApplied: false })
        .where(
          inArray(
            stockTransferVouchers.id,
            staleOptionalTrue.map((f) => f.stId)
          )
        );
    }
    if (staleNonOptionalFalse.length > 0) {
      await db
        .update(stockTransferVouchers)
        .set({ inventoryApplied: true })
        .where(
          inArray(
            stockTransferVouchers.id,
            staleNonOptionalFalse.map((f) => f.stId)
          )
        );
    }
  }

  return { staleOptionalTrue, staleNonOptionalFalse, staleFlagsTotalCount };
}

/** The expected-inventory accumulator the voucher replay adds into. */
export type AddToExpected = (locationId: number, stockItemId: number, qty: Decimal.Value, value: Decimal.Value) => void;

export function createExpectedInventory() {
  const expectedInv: ExpectedInventory = new Map<string, { quantity: Decimal; totalValue: Decimal }>();

  const addToExpected: AddToExpected = (locationId, stockItemId, qty, value) => {
    const key = `${locationId}-${stockItemId}`;
    const existing = expectedInv.get(key) || {
      quantity: toInventoryDecimal(0),
      totalValue: toInventoryDecimal(0),
    };
    expectedInv.set(key, {
      quantity: addInventoryValues(existing.quantity, qty),
      totalValue: addInventoryValues(existing.totalValue, value),
    });
  };

  return { expectedInv, addToExpected };
}

/** Compares the company's current inventory rows with the replayed expectation. */
export async function findInventoryDiscrepancies(companyId: number, expectedInv: ExpectedInventory) {
  const currentInventory = await db.select().from(inventory).where(eq(inventory.companyId, companyId));
  const currentMap = new Map<string, { id: number; quantity: Decimal; totalValue: Decimal }>();
  for (const inv of currentInventory) {
    currentMap.set(`${inv.locationId}-${inv.stockItemId}`, {
      id: inv.id,
      quantity: toInventoryDecimal(inv.quantity),
      totalValue: toInventoryDecimal(inv.totalValue),
    });
  }

  const allKeys = new Set([...expectedInv.keys(), ...currentMap.keys()]);
  const discrepancies: Array<InventoryDiscrepancy> = [];

  for (const key of allKeys) {
    const [locStr, itemStr] = key.split("-");
    const locationId = parseInt(locStr);
    const stockItemId = parseInt(itemStr);
    const expected = expectedInv.get(key) || {
      quantity: toInventoryDecimal(0),
      totalValue: toInventoryDecimal(0),
    };
    const current = currentMap.get(key) || {
      id: 0,
      quantity: toInventoryDecimal(0),
      totalValue: toInventoryDecimal(0),
    };

    const qtyDiff = subtractInventoryValues(expected.quantity, current.quantity).abs();
    const valDiff = subtractInventoryValues(expected.totalValue, current.totalValue).abs();
    if (qtyDiff.greaterThan("0.001") || valDiff.greaterThan("0.01")) {
      discrepancies.push({
        locationId,
        stockItemId,
        currentQty: current.quantity,
        expectedQty: toInventoryDecimal(inventoryQuantity(expected.quantity)),
        difference: toInventoryDecimal(inventoryQuantity(subtractInventoryValues(expected.quantity, current.quantity))),
        currentValue: current.totalValue,
        expectedValue: toInventoryDecimal(inventoryMoney(expected.totalValue)),
      });
    }
  }

  return { currentInventory, currentMap, discrepancies };
}

/** Adds location and stock-item names to each discrepancy for the response. */
export async function enrichInventoryDiscrepancies(companyId: number, discrepancies: InventoryDiscrepancy[]) {
  const companyLocations = await db
    .select({ id: locations.id, name: locations.name })
    .from(locations)
    .where(eq(locations.companyId, companyId));
  const companyStockItems = await db
    .select({ id: stockItems.id, name: stockItems.name, code: stockItems.code })
    .from(stockItems)
    .where(eq(stockItems.companyId, companyId));
  const locationMap = new Map(companyLocations.map((l) => [l.id, l.name]));
  const stockItemMap = new Map(companyStockItems.map((s) => [s.id, { name: s.name, code: s.code }]));

  const enrichedDiscrepancies = discrepancies.map((d) => ({
    locationId: d.locationId,
    stockItemId: d.stockItemId,
    currentQty: d.currentQty.toNumber(),
    expectedQty: d.expectedQty.toNumber(),
    difference: d.difference.toNumber(),
    currentValue: d.currentValue.toNumber(),
    expectedValue: d.expectedValue.toNumber(),
    locationName: locationMap.get(d.locationId) || `Location #${d.locationId}`,
    stockItemName: stockItemMap.get(d.stockItemId)?.name || `Item #${d.stockItemId}`,
    stockItemCode: stockItemMap.get(d.stockItemId)?.code || "",
  }));
  return enrichedDiscrepancies;
}
