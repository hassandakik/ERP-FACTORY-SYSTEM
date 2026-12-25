// Extracted from ./retailSaleService.ts to keep that module under the source-size cap.
import { and, asc, eq, inArray } from "drizzle-orm";
import {
  retailBrands,
  retailPosSaleItems,
  retailPosSales,
  retailStockMovements,
  retailProducts,
  retailProductVariants,
} from "@shared/schema";
import {
  type RetailLineDiscountInputType,
  type RetailOrderDiscountInput,
  roundRetailMoney,
} from "../retail-pricing/retailPricing";
import type { RetailPromotionRow } from "../retail-promotions/retailPromotions";
import type { RetailSellingSettings } from "../retailSettings";
import { groupBy } from "../../../lib/groupBy";
import { db } from "../../../db";
import type { RetailPaymentInput } from "../retail-financial/retailFinancialService";
import { loadRetailSalePayments, type RetailSalePayment } from "../retailFinancialQueries";
import { savedSackSaleAllocationSchema } from "../retail-sack-custody/retailSackPosEvidence";

export function toNumber(value: string | number | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];
}

export function resolveRetailItemImages(variantImageUrls: unknown, productImageUrls: unknown): string[] {
  const variantImages = stringArray(variantImageUrls);
  return variantImages.length ? variantImages : stringArray(productImageUrls);
}

async function saleItems(companyId: number, saleIds: number[]) {
  return db
    .select({
      saleId: retailPosSaleItems.saleId,
      id: retailPosSaleItems.id,
      variantId: retailPosSaleItems.variantId,
      quantity: retailPosSaleItems.quantity,
      returnedQuantity: retailPosSaleItems.returnedQuantity,
      originalUnitPrice: retailPosSaleItems.originalUnitPrice,
      unitPrice: retailPosSaleItems.unitPrice,
      grossUnitPrice: retailPosSaleItems.grossUnitPrice,
      lineDiscountAmount: retailPosSaleItems.lineDiscountAmount,
      lineDiscountType: retailPosSaleItems.lineDiscountType,
      lineDiscountValue: retailPosSaleItems.lineDiscountValue,
      discountReason: retailPosSaleItems.discountReason,
      priceOverride: retailPosSaleItems.priceOverride,
      promotionId: retailPosSaleItems.promotionId,
      taxAmount: retailPosSaleItems.taxAmount,
      lineTotal: retailPosSaleItems.lineTotal,
      approvedByUserId: retailPosSaleItems.approvedByUserId,
      name: retailProducts.name,
      code: retailProducts.code,
      color: retailProductVariants.color,
      size: retailProductVariants.size,
      barcode: retailProductVariants.barcode,
      sku: retailProductVariants.sku,
      variantImageUrls: retailProductVariants.imageUrls,
      productImageUrls: retailProducts.imageUrls,
      brand: retailBrands.name,
    })
    .from(retailPosSaleItems)
    .innerJoin(retailProductVariants, eq(retailProductVariants.id, retailPosSaleItems.variantId))
    .innerJoin(retailProducts, eq(retailProducts.id, retailProductVariants.productId))
    .leftJoin(retailBrands, eq(retailBrands.id, retailProducts.brandId))
    .where(and(inArray(retailPosSaleItems.saleId, saleIds), eq(retailPosSaleItems.companyId, companyId)))
    .orderBy(asc(retailPosSaleItems.id));
}

async function saleStockMovements(companyId: number, saleIds: number[]) {
  return db
    .select({ saleId: retailStockMovements.referenceId, metadata: retailStockMovements.metadata })
    .from(retailStockMovements)
    .where(
      and(
        eq(retailStockMovements.companyId, companyId),
        eq(retailStockMovements.referenceType, "retail_pos_sale"),
        inArray(retailStockMovements.referenceId, saleIds.map(String)),
        eq(retailStockMovements.movementType, "sale")
      )
    );
}

type SaleItemRow = Awaited<ReturnType<typeof saleItems>>[number];
type SaleMovementRow = Awaited<ReturnType<typeof saleStockMovements>>[number];

function saleOrigins(items: { id: number }[], movements: Pick<SaleMovementRow, "metadata">[]) {
  // Cashiers may see source identities, never purchase values or COGS.
  const origins = new Map<
    number,
    { sacks: Array<{ sackId: number; sackReference: string; quantity: number }>; legacyQuantity: number }
  >();
  for (const move of movements) {
    if (move.metadata.sackAllocation === undefined) continue;
    const parsed = savedSackSaleAllocationSchema.parse(move.metadata.sackAllocation);
    const byId = new Map<number, { sackId: number; sackReference: string; quantity: number }>();
    for (const range of parsed.ranges) {
      const prev = byId.get(range.sackId);
      byId.set(range.sackId, {
        sackId: range.sackId,
        sackReference: range.sackReference,
        quantity: (prev?.quantity ?? 0) + range.quantity,
      });
    }
    const itemId = Number(move.metadata.saleItemId);
    if (!items.some((item) => item.id === itemId) || origins.has(itemId)) throw Error("Invalid sale source identity");
    origins.set(itemId, { sacks: [...byId.values()], legacyQuantity: parsed.legacyQuantity });
  }
  return origins;
}

/** Sale with its exact-variant lines (color, size, barcode, photo) as shown on receipts and history. */
export async function loadSaleResponse(companyId: number, saleId: number) {
  const [sale] = await loadSaleResponses(companyId, [saleId]);
  return sale ?? null;
}

/** loadSaleResponse for a list of sales in four queries whatever its length: ids of no sale of the company are left out. */
export async function loadSaleResponses(companyId: number, saleIds: number[]) {
  if (saleIds.length === 0) return [];
  const sales = await db
    .select()
    .from(retailPosSales)
    .where(and(inArray(retailPosSales.id, saleIds), eq(retailPosSales.companyId, companyId)));
  if (sales.length === 0) return [];
  // One after another: a caller inside a pinned transaction has a single connection.
  const items = groupBy(await saleItems(companyId, saleIds), (item) => item.saleId);
  const movements = groupBy(await saleStockMovements(companyId, saleIds), (move) => Number(move.saleId));
  const payments = await loadRetailSalePayments(companyId, saleIds);
  const saleById = new Map(sales.map((sale) => [sale.id, sale]));
  return saleIds.flatMap((saleId) => {
    const sale = saleById.get(saleId);
    if (!sale) return [];
    return [saleResponse(sale, items.get(saleId) ?? [], movements.get(saleId) ?? [], payments.get(saleId) ?? [])];
  });
}

function saleResponse(
  sale: typeof retailPosSales.$inferSelect,
  items: SaleItemRow[],
  movements: SaleMovementRow[],
  payments: RetailSalePayment[]
) {
  const origins = saleOrigins(items, movements);
  return {
    ...sale,
    payments,
    customerId: sale.customerId ?? null,
    customerName: sale.customerName ?? "Walk-in",
    listSubtotal: toNumber(sale.listSubtotal),
    discountTotal: toNumber(sale.discountTotal),
    subtotal: toNumber(sale.subtotal),
    orderDiscountType: sale.orderDiscountType ?? "none",
    orderDiscountValue: toNumber(sale.orderDiscountValue),
    orderDiscountAmount: toNumber(sale.orderDiscountAmount),
    orderDiscountReason: sale.orderDiscountReason ?? null,
    taxEnabled: Boolean(sale.taxEnabled),
    taxLabel: sale.taxLabel ?? "Tax",
    taxRate: toNumber(sale.taxRate),
    taxInclusive: Boolean(sale.taxInclusive),
    taxAmount: toNumber(sale.taxAmount),
    totalAmount: toNumber(sale.totalAmount),
    approvedByUserId: sale.approvedByUserId ?? null,
    approvedByName: sale.approvedByName ?? null,
    items: items.map((item) => {
      const { saleId: _saleId, variantImageUrls, productImageUrls, ...rest } = item;
      return {
        ...rest,
        ...(origins.has(item.id) ? { sackOrigin: origins.get(item.id) } : {}),
        imageUrls: resolveRetailItemImages(variantImageUrls, productImageUrls),
        quantity: toNumber(item.quantity),
        returnedQuantity: toNumber(item.returnedQuantity),
        originalUnitPrice: toNumber(item.originalUnitPrice) || toNumber(item.unitPrice),
        unitPrice: toNumber(item.unitPrice),
        grossUnitPrice: toNumber(item.grossUnitPrice) || toNumber(item.unitPrice),
        lineDiscountAmount: toNumber(item.lineDiscountAmount),
        lineDiscountValue: toNumber(item.lineDiscountValue),
        taxAmount: toNumber(item.taxAmount),
        lineTotal: toNumber(item.lineTotal) || roundRetailMoney(toNumber(item.unitPrice) * toNumber(item.quantity)),
        brand: item.brand ?? "Other / No Brand",
      };
    }),
  };
}

/** Loads an active, company-owned variant or throws; used before every stock write. */
export async function ensureRetailVariant(executor: Pick<typeof db, "select">, companyId: number, variantId: number) {
  const [variant] = await executor
    .select({
      id: retailProductVariants.id,
      productId: retailProductVariants.productId,
      color: retailProductVariants.color,
      size: retailProductVariants.size,
      barcode: retailProductVariants.barcode,
      sku: retailProductVariants.sku,
      sellingPrice: retailProductVariants.sellingPrice,
      cost: retailProductVariants.cost,
      active: retailProductVariants.active,
      productName: retailProducts.name,
      productCode: retailProducts.code,
    })
    .from(retailProductVariants)
    .innerJoin(retailProducts, eq(retailProducts.id, retailProductVariants.productId))
    .where(
      and(
        eq(retailProductVariants.id, variantId),
        eq(retailProductVariants.companyId, companyId),
        eq(retailProducts.companyId, companyId),
        eq(retailProductVariants.active, true),
        eq(retailProducts.active, true)
      )
    )
    .limit(1);
  if (!variant) throw new Error("Retail variant not found or inactive");
  return variant;
}

export interface RetailSaleLineRequest {
  variantId: number;
  quantity: number;
  priceOverride?: number | null;
  discountType?: RetailLineDiscountInputType | null;
  discountValue?: number | null;
  discountReason?: string | null;
}

export interface RetailSaleApprovalSnapshot {
  approvalId: number | null;
  approvedByUserId: string | null;
  approvedByName: string | null;
}

export interface RetailSaleInput {
  companyId: number;
  locationId: number;
  idempotencyKey: string;
  notes?: string | null;
  items: RetailSaleLineRequest[];
  userId: string;
  username?: string | null;
  canSellNegativeStock: boolean;
  shiftId?: number | null;
  payments?: RetailPaymentInput[];
  customer?: { id: number | null; name: string } | null;
  orderDiscount?: RetailOrderDiscountInput | null;
  /** Company selling settings snapshot (tax + policy). Defaults to Wave 1 behaviour. */
  settings?: RetailSellingSettings | null;
  /** Active promotions for the company; the best match per line is applied automatically. */
  promotions?: RetailPromotionRow[] | null;
  approval?: RetailSaleApprovalSnapshot | null;
}

export interface RetailSaleVariantRow {
  id: number;
  productId: number;
  brandId: number | null;
  color: string;
  size: string;
  sellingPrice: string | number;
  cost: string | number;
  productName: string;
}

export interface RetailSalePricingInput {
  companyId: number;
  items: RetailSaleLineRequest[];
  orderDiscount?: RetailOrderDiscountInput | null;
  settings?: RetailSellingSettings | null;
  promotions?: RetailPromotionRow[] | null;
}
