import { and, eq, sql } from "drizzle-orm";
import { retailStockMovements, retailVariantInventory } from "@shared/schema";
import { MoneyDecimal } from "../../lib/money";
import { db } from "../../db";
import { assertNoLiveSackStockTx } from "./shared/retailSackStockGuard";

export type RetailTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

function toNumber(value: string | number | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Creates (if needed) and row-locks the stock row for one variant at one location.
 * Every retail stock write goes through this so sales, returns, transfers,
 * receipts and adjustments serialize on the exact variant + location.
 */
export async function lockInventoryRowExact(
  tx: RetailTransaction,
  companyId: number,
  variantId: number,
  locationId: number
): Promise<{ quantity: string; averageCost: string; exactValue: string }> {
  await tx
    .insert(retailVariantInventory)
    .values({ companyId, variantId, locationId, quantity: "0", averageCost: "0" })
    .onConflictDoNothing({ target: [retailVariantInventory.variantId, retailVariantInventory.locationId] });

  await tx.execute(
    sql`select id from retail_variant_inventory where company_id = ${companyId} and variant_id = ${variantId} and location_id = ${locationId} for update`
  );

  const [inventory] = await tx
    .select({
      quantity: retailVariantInventory.quantity,
      averageCost: retailVariantInventory.averageCost,
      basis: retailVariantInventory.sackValueBasis,
    })
    .from(retailVariantInventory)
    .where(
      and(
        eq(retailVariantInventory.companyId, companyId),
        eq(retailVariantInventory.variantId, variantId),
        eq(retailVariantInventory.locationId, locationId)
      )
    )
    .limit(1);

  if (!inventory) throw new Error("Retail inventory row could not be created");
  return {
    quantity: inventory.quantity,
    averageCost: inventory.averageCost,
    exactValue: inventory.basis?.value ?? new MoneyDecimal(inventory.quantity).times(inventory.averageCost).toFixed(12),
  };
}

/** Legacy quantity readers retain their numeric interface. */
export async function lockInventoryRow(
  tx: RetailTransaction,
  companyId: number,
  variantId: number,
  locationId: number
) {
  const row = await lockInventoryRowExact(tx, companyId, variantId, locationId);
  return { quantity: toNumber(row.quantity), averageCost: toNumber(row.averageCost) };
}

export async function setSackInventoryQuantity(
  tx: RetailTransaction,
  { companyId, variantId, locationId }: { companyId: number; variantId: number; locationId: number },
  quantity: number | string,
  averageCost?: number | string,
  exactDelta?: string
): Promise<void> {
  let basis: { quantity: string; averageCost: string; value: string } | null = null;
  if (exactDelta !== undefined) {
    const previous = await lockInventoryRowExact(tx, companyId, variantId, locationId);
    let value = new MoneyDecimal(previous.exactValue).plus(exactDelta);
    const nextQuantity = new MoneyDecimal(quantity),
      cost = new MoneyDecimal(averageCost ?? previous.averageCost);
    // A historical projected row may contain less than half a cent of rounding dust.
    if (nextQuantity.isZero() || value.isNegative()) {
      if (value.abs().gte("0.005")) throw Error("Exact stock value disagrees with remaining quantity");
      value = new MoneyDecimal(0);
    }
    basis = { quantity: nextQuantity.toFixed(6), averageCost: cost.toFixed(6), value: value.toFixed(12) };
  }
  await tx
    .update(retailVariantInventory)
    .set({
      quantity: String(quantity),
      sackValueBasis: basis,
      ...(averageCost === undefined ? {} : { averageCost: String(averageCost) }),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(retailVariantInventory.companyId, companyId),
        eq(retailVariantInventory.variantId, variantId),
        eq(retailVariantInventory.locationId, locationId)
      )
    );
}

/** Legacy paths cannot silently alter a tracked batch's quantity or cost. */
export async function setInventoryQuantity(
  tx: RetailTransaction,
  companyId: number,
  variantId: number,
  locationId: number,
  quantity: number | string,
  averageCost?: number | string
): Promise<void> {
  await assertNoLiveSackStockTx(tx, companyId, variantId, locationId);
  await setSackInventoryQuantity(tx, { companyId, variantId, locationId }, quantity, averageCost);
}

/** Weighted average cost after receiving `quantity` units at `unitCost`. */
export function nextAverageCost(
  beforeQuantity: number,
  beforeAverage: number,
  quantity: number,
  unitCost: number
): number {
  const base = Math.max(0, beforeQuantity);
  if (base + quantity <= 0) return unitCost;
  if (base <= 0 || beforeAverage <= 0) return unitCost;
  return (base * beforeAverage + quantity * unitCost) / (base + quantity);
}

export async function addMovement(
  tx: RetailTransaction,
  input: {
    companyId: number;
    variantId: number;
    locationId: number;
    movementType: string;
    quantityDelta: number | string;
    before: number | string;
    after: number | string;
    eventKey: string;
    referenceType?: string;
    referenceId?: string | number;
    createdBy: string;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  await tx.insert(retailStockMovements).values({
    companyId: input.companyId,
    variantId: input.variantId,
    locationId: input.locationId,
    movementType: input.movementType,
    quantityDelta: String(input.quantityDelta),
    quantityBefore: String(input.before),
    quantityAfter: String(input.after),
    eventKey: input.eventKey,
    referenceType: input.referenceType ?? null,
    referenceId: input.referenceId == null ? null : String(input.referenceId),
    // UTC-naive, matching count timestamps and report date parameters in every DB timezone.
    createdAt: new Date(),
    createdBy: input.createdBy,
    metadata: input.metadata ?? {},
  });
}
