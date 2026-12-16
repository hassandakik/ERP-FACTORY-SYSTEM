// Extracted from ./createRetailSaleInTx.ts
import { retailPosSaleItems } from "@shared/schema";
import { type RetailPricedCart } from "../retail-pricing/retailPricing";
import {
  addMovement,
  lockInventoryRowExact,
  type RetailTransaction,
  setInventoryQuantity,
  setSackInventoryQuantity,
} from "../retailStockLedger";
import { prepareSackPosSaleTx, persistSackPosRangesTx } from "../retailSackPosStockTx";
import { nextRetailSaleQuantity } from "../retailStockMath";
import { lineAmount } from "../../../lib/money";
import { toNumber, type RetailSaleInput, type RetailSaleVariantRow } from "./retailSaleServiceLoadSaleResponse";

async function updateSaleLineStockTx(
  tx: RetailTransaction,
  input: RetailSaleInput,
  line: RetailPricedCart["lines"][number],
  variant: RetailSaleVariantRow
) {
  const { companyId } = input;
  const exactStock = await lockInventoryRowExact(tx, companyId, line.variantId, input.locationId);
  const stock = { quantity: toNumber(exactStock.quantity), averageCost: toNumber(exactStock.averageCost) };
  const sackSale = await prepareSackPosSaleTx(
    tx,
    { companyId, variantId: line.variantId, locationId: input.locationId },
    exactStock,
    line.quantity
  );
  let after: number | string;
  if (sackSale) after = sackSale.plan.quantity;
  else
    try {
      after = nextRetailSaleQuantity(stock.quantity, line.quantity, input.canSellNegativeStock);
    } catch {
      throw new Error(
        `Insufficient stock for ${variant.productName} / ${variant.color} / ${variant.size}. Available: ${stock.quantity}`
      );
    }
  if (sackSale)
    await setSackInventoryQuantity(
      tx,
      { companyId, variantId: line.variantId, locationId: input.locationId },
      after,
      sackSale.plan.averageCost,
      "-" + sackSale.plan.exactCost
    );
  else await setInventoryQuantity(tx, companyId, line.variantId, input.locationId, after);
  return { exactStock, stock, sackSale, after };
}

export async function postSaleLineTx(
  tx: RetailTransaction,
  input: RetailSaleInput,
  saleId: number,
  line: RetailPricedCart["lines"][number],
  variant: RetailSaleVariantRow
) {
  const { companyId, approval } = input;
  const { exactStock, stock, sackSale, after } = await updateSaleLineStockTx(tx, input, line, variant);
  const [saleItem] = await tx
    .insert(retailPosSaleItems)
    .values({
      companyId,
      saleId: saleId,
      variantId: line.variantId,
      quantity: String(line.quantity),
      returnedQuantity: "0",
      originalUnitPrice: String(line.originalUnitPrice),
      unitPrice: String(line.unitPrice),
      grossUnitPrice: String(line.grossUnitPrice),
      lineDiscountAmount: String(line.lineDiscountAmount),
      lineDiscountType: line.lineDiscountType,
      lineDiscountValue: String(line.lineDiscountValue),
      discountReason: line.discountReason,
      priceOverride: line.priceOverride,
      promotionId: line.promotionId,
      taxAmount: String(line.taxAmount),
      lineTotal: String(line.lineTotal),
      approvedByUserId: approval?.approvedByUserId ?? null,
      // Snapshot cost at sale time so profit reports use the cost of the exact unit sold.
      unitCost: sackSale?.plan.unitCost ?? String(stock.averageCost > 0 ? stock.averageCost : toNumber(variant.cost)),
    })
    .returning({ id: retailPosSaleItems.id });
  if (!saleItem) throw Error("Sale item was not created");
  if (sackSale)
    await persistSackPosRangesTx(tx, companyId, sackSale.sources, sackSale.plan.ranges, {
      saleItemId: saleItem.id,
      disposition: "sale",
    });
  await addMovement(tx, {
    companyId,
    variantId: line.variantId,
    locationId: input.locationId,
    movementType: "sale",
    quantityDelta: -line.quantity,
    before: sackSale ? exactStock.quantity : stock.quantity,
    after,
    eventKey: `sale:${saleId}:${saleItem.id}`,
    referenceType: "retail_pos_sale",
    referenceId: saleId,
    createdBy: input.userId,
    metadata: { saleItemId: saleItem.id, ...(sackSale ? { sackAllocation: sackSale.allocation } : {}) },
  });
  return sackSale
    ? sackSale.allocation.bookedCost
    : lineAmount(line.quantity, stock.averageCost > 0 ? stock.averageCost : variant.cost);
}
