// Extracted from ./retailSaleService.ts to keep that module under the source-size cap.
import { and, eq, inArray, sql } from "drizzle-orm";
import {
  retailDiscountApprovals,
  retailPosSaleItems,
  retailPosSales,
  retailProducts,
  retailProductVariants,
} from "@shared/schema";
import { priceRetailCart, type RetailPricedCart } from "../retail-pricing/retailPricing";
import { RetailApprovalReuseError } from "../retailDiscountApproval";
import { bestPromotionForLine } from "../retail-promotions/retailPromotions";
import { DEFAULT_RETAIL_SELLING_SETTINGS } from "../retailSettings";
import {
  addMovement,
  lockInventoryRowExact,
  type RetailTransaction,
  setInventoryQuantity,
  setSackInventoryQuantity,
} from "../retailStockLedger";
import { lockSackPosCompanyTx, prepareSackPosSaleTx, persistSackPosRangesTx } from "../retailSackPosStockTx";
import { nextRetailSaleQuantity } from "../retailStockMath";
import { db } from "../../../db";
import { lineAmount, MoneyDecimal } from "../../../lib/money";
import { settleRetailSaleTx } from "../retail-financial/retailFinancialService";
import {
  toNumber,
  type RetailSaleInput,
  type RetailSalePricingInput,
  type RetailSaleVariantRow,
} from "./retailSaleServiceLoadSaleResponse";

/**
 * Loads the requested variants from the database and prices the cart exactly the way
 * checkout will. Routes use it to evaluate the approval policy before writing anything;
 * `createRetailSaleInTx` re-runs it inside the transaction so the snapshot is authoritative.
 */
export async function prepareRetailSalePricing(
  executor: Pick<typeof db, "select">,
  input: RetailSalePricingInput
): Promise<{ priced: RetailPricedCart; variantsById: Map<number, RetailSaleVariantRow> }> {
  const settings = input.settings ?? DEFAULT_RETAIL_SELLING_SETTINGS;
  const promotions = input.promotions ?? [];
  const variantRows = await executor
    .select({
      id: retailProductVariants.id,
      productId: retailProductVariants.productId,
      brandId: retailProducts.brandId,
      color: retailProductVariants.color,
      size: retailProductVariants.size,
      sellingPrice: retailProductVariants.sellingPrice,
      cost: retailProductVariants.cost,
      productName: retailProducts.name,
    })
    .from(retailProductVariants)
    .innerJoin(retailProducts, eq(retailProducts.id, retailProductVariants.productId))
    .where(
      and(
        eq(retailProductVariants.companyId, input.companyId),
        eq(retailProducts.companyId, input.companyId),
        eq(retailProductVariants.active, true),
        eq(retailProducts.active, true),
        inArray(
          retailProductVariants.id,
          input.items.map((item) => item.variantId)
        )
      )
    );
  const variantsById = new Map(variantRows.map((row) => [row.id, row]));
  const now = new Date();
  const priced = priceRetailCart(
    input.items.map((item) => {
      const variant = variantsById.get(item.variantId);
      if (!variant) throw new Error("Retail variant not found or inactive");
      const listUnitPrice = toNumber(variant.sellingPrice);
      const hasOverride = item.priceOverride !== null && item.priceOverride !== undefined;
      const promotion =
        !hasOverride && promotions.length
          ? bestPromotionForLine(
              promotions,
              { variantId: variant.id, productId: variant.productId, brandId: variant.brandId ?? null },
              listUnitPrice,
              now
            )
          : null;
      return {
        variantId: item.variantId,
        quantity: item.quantity,
        listUnitPrice,
        priceOverride: hasOverride ? Number(item.priceOverride) : null,
        discountType: item.discountType ?? ("none" as const),
        discountValue: item.discountValue ?? 0,
        discountReason: item.discountReason ?? null,
        promotion,
      };
    }),
    input.orderDiscount ?? { type: "none", value: 0 },
    {
      enabled: settings.taxEnabled,
      rate: settings.taxRate,
      inclusive: settings.taxInclusive,
      label: settings.taxLabel,
    }
  );
  return { priced, variantsById };
}

async function startRetailSaleTx(tx: RetailTransaction, input: RetailSaleInput) {
  const { companyId } = input;
  await lockSackPosCompanyTx(tx, companyId);
  const [createdSale] = await tx
    .insert(retailPosSales)
    .values({
      companyId,
      locationId: input.locationId,
      idempotencyKey: input.idempotencyKey,
      createdAt: new Date(),
      totalAmount: "0",
      createdBy: input.userId,
      notes: input.notes ?? null,
      shiftId: input.shiftId ?? null,
      customerId: input.customer?.id ?? null,
      customerName: input.customer?.name?.trim() ? input.customer.name.trim().slice(0, 191) : "Walk-in",
    })
    .onConflictDoNothing({ target: [retailPosSales.companyId, retailPosSales.idempotencyKey] })
    .returning({ id: retailPosSales.id });

  if (!createdSale) {
    const [existing] = await tx
      .select({ id: retailPosSales.id, locationId: retailPosSales.locationId })
      .from(retailPosSales)
      .where(and(eq(retailPosSales.companyId, companyId), eq(retailPosSales.idempotencyKey, input.idempotencyKey)))
      .limit(1);
    if (!existing) throw new Error("Sale retry could not be resolved");
    if (existing.locationId !== input.locationId) throw new Error("Sale retry must use the original sale location");
    return { saleId: existing.id, replayed: true };
  }
  return { saleId: createdSale.id, replayed: false };
}

async function lockSaleVariantsTx(tx: RetailTransaction, input: RetailSaleInput) {
  const { companyId } = input;
  // Serialize sale eligibility with supplier-credit deletion, including when negative stock is enabled.
  await tx
    .select({ id: retailProductVariants.id })
    .from(retailProductVariants)
    .where(
      and(
        eq(retailProductVariants.companyId, companyId),
        inArray(
          retailProductVariants.id,
          input.items.map((item) => item.variantId)
        )
      )
    )
    .orderBy(retailProductVariants.id)
    .for("update");
}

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

async function postSaleLineTx(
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

async function savePricedSaleTx(
  tx: RetailTransaction,
  input: RetailSaleInput,
  saleId: number,
  priced: RetailPricedCart
) {
  const settings = input.settings ?? DEFAULT_RETAIL_SELLING_SETTINGS;
  const { companyId, approval } = input;

  await tx
    .update(retailPosSales)
    .set({
      listSubtotal: String(priced.listSubtotal),
      discountTotal: String(priced.discountTotal),
      subtotal: String(priced.subtotal),
      orderDiscountType: input.orderDiscount?.type ?? "none",
      orderDiscountValue: String(input.orderDiscount?.value ?? 0),
      orderDiscountAmount: String(priced.orderDiscountAmount),
      orderDiscountReason: input.orderDiscount?.reason?.trim() ? input.orderDiscount.reason.trim() : null,
      taxEnabled: settings.taxEnabled,
      taxLabel: settings.taxLabel,
      taxRate: String(settings.taxRate),
      taxInclusive: settings.taxInclusive,
      taxAmount: String(priced.taxAmount),
      totalAmount: String(priced.totalAmount),
      approvalId: approval?.approvalId ?? null,
      approvedByUserId: approval?.approvedByUserId ?? null,
      approvedByName: approval?.approvedByName ?? null,
      updatedAt: new Date(),
    })
    .where(eq(retailPosSales.id, saleId));

  // Consume the manager approval inside the same transaction: a consumed approval can
  // never be replayed for a different sale, while retrying the same sale is allowed.
  if (approval?.approvalId) {
    const consumed = await tx
      .update(retailDiscountApprovals)
      .set({ consumedSaleId: saleId, consumedAt: new Date() })
      .where(
        and(
          eq(retailDiscountApprovals.id, approval.approvalId),
          eq(retailDiscountApprovals.companyId, companyId),
          sql`(${retailDiscountApprovals.consumedSaleId} IS NULL OR ${retailDiscountApprovals.consumedSaleId} = ${saleId})`
        )
      )
      .returning({ id: retailDiscountApprovals.id });
    if (!consumed.length) throw new RetailApprovalReuseError();
  }
}

/**
 * Records a retail sale and deducts the exact variant at the exact location.
 *
 * Prices are re-derived from the variant rows loaded inside this transaction (list
 * price, promotion, discounts, order discount, tax) and snapshotted per line, so the
 * receipt/return/report history can never disagree with what was charged. Idempotent
 * on (company, idempotencyKey): a replay returns the original sale without deducting twice.
 */
export async function createRetailSaleInTx(
  tx: RetailTransaction,
  input: RetailSaleInput,
  beforeStock?: (saleId: number, priced: RetailPricedCart) => Promise<void>
): Promise<{ saleId: number; replayed: boolean }> {
  const { companyId } = input;
  const created = await startRetailSaleTx(tx, input);
  if (created.replayed) return created;
  const settings = input.settings ?? DEFAULT_RETAIL_SELLING_SETTINGS;
  // Exact money (wave 17 C): the cost is a Decimal sum, never a float sum; the
  // priced cart is integer cents (retailPricing.ts).
  let totalCost = new MoneyDecimal(0);
  await lockSaleVariantsTx(tx, input);
  const { priced, variantsById } = await prepareRetailSalePricing(tx, {
    companyId,
    items: input.items,
    orderDiscount: input.orderDiscount,
    settings,
    promotions: input.promotions,
  });

  if (beforeStock) await beforeStock(created.saleId, priced);
  for (const line of priced.lines) {
    const variant = variantsById.get(line.variantId);
    if (!variant) throw new Error("Retail variant not found or inactive");
    totalCost = totalCost.plus(await postSaleLineTx(tx, input, created.saleId, line, variant));
  }
  await savePricedSaleTx(tx, input, created.saleId, priced);
  await settleRetailSaleTx(tx, {
    companyId,
    locationId: input.locationId,
    saleId: created.saleId,
    saleIdempotencyKey: input.idempotencyKey,
    totalAmount: priced.totalAmount,
    taxAmount: priced.taxAmount,
    totalCost,
    userId: input.userId,
    username: input.username ?? null,
    shiftId: input.shiftId ?? null,
    payments: input.payments,
    customerId: input.customer?.id ?? null,
  });
  return { saleId: created.saleId, replayed: false };
}
