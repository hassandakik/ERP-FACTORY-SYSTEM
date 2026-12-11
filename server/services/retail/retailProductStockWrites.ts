import { writeOrdinarySackStockTx } from "./ordinarySackStockTx";
import { lockSackPosCompanyTx } from "./retailSackPosStockTx";
import { and, eq, sql } from "drizzle-orm";
import { retailVariantInventory, type RetailProductWrite } from "@shared/schema";
import { retailStockMovements } from "@shared/schema/retailPos";
import { db } from "../../db";
import { toMoney } from "../../lib/money";
import { trackRetailStockValueTx } from "./retailInventoryJournal";
import { correctRetailSupplierPurchaseCostTx } from "./retail-supplier-purchase-cost-correction/retailSupplierPurchaseCostCorrection";
import { assertNoLiveSackStockTx } from "./shared/retailSackStockGuard";

type RetailTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

const asNumber = (value: unknown) => Number(value ?? 0);

export class RetailStockConflictError extends Error {
  readonly status = 409;
}

type ProductStockWrite = {
  companyId: number;
  variantId: number;
  cost: number;
  previousCost?: number;
  mayEditPurchase?: boolean;
  username?: string | null;
  stocks: RetailProductWrite["variants"][number]["stocks"];
  createdBy: string;
  referenceType: "retail_product_create" | "retail_product_edit";
  referenceId: string;
  eventPrefix: string;
};

async function lockProductStocks(tx: RetailTransaction, input: ProductStockWrite) {
  await lockSackPosCompanyTx(tx, input.companyId);
  // Lock the variant's stock rows so a concurrent POS sale cannot interleave
  // between reading the current quantity and writing the edited one.
  await tx.execute(
    sql`select id from retail_variant_inventory where company_id = ${input.companyId} and variant_id = ${input.variantId} order by location_id for update`
  );
  const existingRows = await tx
    .select({
      locationId: retailVariantInventory.locationId,
      quantity: retailVariantInventory.quantity,
      averageCost: retailVariantInventory.averageCost,
    })
    .from(retailVariantInventory)
    .where(
      and(eq(retailVariantInventory.companyId, input.companyId), eq(retailVariantInventory.variantId, input.variantId))
    );
  const existing = new Map(existingRows.map((row) => [row.locationId, asNumber(row.quantity)]));
  const averageCosts = new Map(existingRows.map((row) => [row.locationId, asNumber(row.averageCost)]));
  const existingCosts = new Map(existingRows.map((row) => [row.locationId, row.averageCost]));
  const desired = new Map(input.stocks.map((stock) => [stock.locationId, Number(stock.quantity)]));
  return { existing, averageCosts, existingCosts, desired };
}

type StockRows = Awaited<ReturnType<typeof lockProductStocks>>;
type StockValue = Awaited<ReturnType<typeof trackRetailStockValueTx>>;
function validateQuantities(input: ProductStockWrite, existing: StockRows["existing"]) {
  for (const stock of input.stocks) {
    if (stock.expectedQuantity === undefined) continue;
    const current = existing.get(stock.locationId) ?? 0;
    if (Math.abs(current - Number(stock.expectedQuantity)) > 0.000001) {
      throw new RetailStockConflictError(
        `Stock changed while you were editing (location ${stock.locationId}: now ${current}, expected ${stock.expectedQuantity}). Reload the product and try again.`
      );
    }
  }
}

async function writeLocationStock(
  tx: RetailTransaction,
  input: ProductStockWrite,
  locationId: number,
  rows: StockRows,
  posting: { stockValue: StockValue; costChanged: boolean; correctedPurchase: boolean }
) {
  const { existing, desired, averageCosts, existingCosts } = rows;
  const { stockValue, costChanged, correctedPurchase } = posting;
  const before = existing.get(locationId) ?? 0;
  const after = desired.get(locationId) ?? 0;
  // Metadata/selling-price edits must not reset weighted average inventory cost.
  let averageCost =
    correctedPurchase || costChanged || !averageCosts.has(locationId) ? input.cost : averageCosts.get(locationId)!;

  // An unchanged metadata/price edit must not rewrite exact inventory decimals.
  if (!correctedPurchase && !costChanged && existing.has(locationId) && before === after) return;
  const tracked = await writeOrdinarySackStockTx(tx, {
    companyId: input.companyId,
    variantId: input.variantId,
    locationId,
    actor: { userId: input.createdBy, username: input.username },
    tracker: stockValue,
    eventKey: input.eventPrefix + ":" + input.variantId + ":" + locationId,
    kind: "adjust",
    target: after,
    gainCost: String(input.cost),
  });
  if (tracked) averageCost = Number(tracked.average);
  else
    await tx
      .insert(retailVariantInventory)
      .values({
        companyId: input.companyId,
        variantId: input.variantId,
        locationId,
        quantity: String(after),
        averageCost: String(averageCost),
      })
      .onConflictDoUpdate({
        target: [retailVariantInventory.variantId, retailVariantInventory.locationId],
        set: { quantity: String(after), averageCost: String(averageCost), updatedAt: new Date() },
      });

  const delta = after - before;
  const costBefore = toMoney(existingCosts.get(locationId) ?? "0").toFixed(6);
  const costAfter = toMoney(averageCost).toFixed(6);
  // Supplier-cost corrections already update their source purchase voucher.
  // Other product edits need a cost snapshot even when quantity is unchanged.
  if (correctedPurchase || (toMoney(delta).toDecimalPlaces(6).isZero() && costBefore === costAfter)) return;

  await tx.insert(retailStockMovements).values({
    companyId: input.companyId,
    variantId: input.variantId,
    locationId,
    movementType: "adjustment",
    quantityDelta: String(delta),
    quantityBefore: String(before),
    quantityAfter: String(after),
    eventKey: `${input.eventPrefix}:${input.variantId}:${locationId}`.slice(0, 255),
    referenceType: input.referenceType,
    referenceId: input.referenceId,
    createdBy: input.createdBy,
    createdAt: new Date(),
    metadata: {
      ...(tracked ? { sackStock: tracked.allocation } : {}),
      source: input.referenceType,
      averageCostBefore: costBefore,
      averageCostAfter: costAfter,
    },
  });
}

export async function writeVariantInventoryWithMovement(tx: RetailTransaction, input: ProductStockWrite) {
  const rows = await lockProductStocks(tx, input);
  const { existing, desired } = rows;
  validateQuantities(input, existing);
  const locationIds = [...new Set([...existing.keys(), ...desired.keys()])].sort((a, b) => a - b);
  const costChanged = input.previousCost !== undefined && input.previousCost !== input.cost;
  const quantitiesUnchanged = locationIds.every(
    (locationId) => (existing.get(locationId) ?? 0) === (desired.get(locationId) ?? 0)
  );
  if (costChanged) await assertNoLiveSackStockTx(tx, input.companyId, input.variantId);
  const correctedPurchase =
    input.referenceType === "retail_product_edit" && input.previousCost !== undefined
      ? await correctRetailSupplierPurchaseCostTx(tx, {
          companyId: input.companyId,
          productId: Number(input.referenceId),
          variantId: input.variantId,
          newUnitCost: input.cost,
          costChanged,
          quantitiesUnchanged,
          mayEditPurchase: input.mayEditPurchase === true,
          actor: { userId: input.createdBy, username: input.username },
        })
      : false;
  // Wave 17 (D): the value set here (quantity and cost) is journalled against
  // RETAIL-INVENTORY-ADJUSTMENT once the Retail inventory opening is applied.
  const stockValue = await trackRetailStockValueTx(
    tx,
    input.companyId,
    locationIds.map((locationId) => ({ variantId: input.variantId, locationId }))
  );

  for (const locationId of locationIds)
    await writeLocationStock(tx, input, locationId, rows, { stockValue, costChanged, correctedPurchase });
  if (correctedPurchase) return;
  await stockValue.post({
    kind: "product",
    sourceId: `${input.eventPrefix}:${input.variantId}`,
    description: `Retail product stock · product ${input.referenceId} · variant ${input.variantId}`,
    actor: { userId: input.createdBy },
  });
}
