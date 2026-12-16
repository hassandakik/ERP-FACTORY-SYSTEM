// Extracted from ./registerRetailCustomerHistoryRoutes.ts
import { and, desc, eq, inArray } from "drizzle-orm";
import {
  retailBrands,
  retailPosReturnItems,
  retailPosReturns,
  retailPosSaleItems,
  retailProductVariants,
  retailProducts,
} from "@shared/schema";
import { db } from "../../db";
import { retailItemSearchCondition } from "./retailItemSearchCondition";

export async function loadCustomerReturns(saleIds: number[], companyId: number) {
  const returnRows = saleIds.length
    ? await db
        .select({
          id: retailPosReturns.id,
          saleId: retailPosReturns.saleId,
          refundAmount: retailPosReturns.refundAmount,
          refundTaxAmount: retailPosReturns.refundTaxAmount,
          notes: retailPosReturns.notes,
          createdAt: retailPosReturns.createdAt,
          itemId: retailPosReturnItems.id,
          variantId: retailPosReturnItems.variantId,
          quantity: retailPosReturnItems.quantity,
          grossUnitPrice: retailPosReturnItems.grossUnitPrice,
          productName: retailProducts.name,
          color: retailProductVariants.color,
          size: retailProductVariants.size,
        })
        .from(retailPosReturns)
        .leftJoin(retailPosReturnItems, eq(retailPosReturnItems.returnId, retailPosReturns.id))
        .leftJoin(retailProductVariants, eq(retailProductVariants.id, retailPosReturnItems.variantId))
        .leftJoin(retailProducts, eq(retailProducts.id, retailProductVariants.productId))
        .where(and(eq(retailPosReturns.companyId, companyId), inArray(retailPosReturns.saleId, saleIds)))
        .orderBy(desc(retailPosReturns.createdAt))
    : [];
  const returnsById = new Map<number, Record<string, unknown>>();
  for (const row of returnRows) {
    const entry = returnsById.get(row.id) ?? {
      id: row.id,
      saleId: row.saleId,
      refundAmount: Number(row.refundAmount ?? 0),
      refundTaxAmount: Number(row.refundTaxAmount ?? 0),
      notes: row.notes ?? null,
      createdAt: row.createdAt,
      items: [] as Array<Record<string, unknown>>,
    };
    if (row.itemId) {
      (entry.items as Array<Record<string, unknown>>).push({
        id: row.itemId,
        variantId: row.variantId,
        productName: row.productName,
        color: row.color,
        size: row.size,
        quantity: Number(row.quantity ?? 0),
        grossUnitPrice: Number(row.grossUnitPrice ?? 0),
      });
    }
    returnsById.set(row.id, entry);
  }
  return returnsById;
}

export async function searchSalesByItem(companyId: number, query: { barcode?: string; search?: string }) {
  const itemConditions = [eq(retailPosSaleItems.companyId, companyId)];
  if (query.barcode) itemConditions.push(eq(retailProductVariants.barcode, query.barcode));
  if (query.search) {
    itemConditions.push(retailItemSearchCondition(query.search));
  }
  const matchingSales = await db
    .selectDistinct({ saleId: retailPosSaleItems.saleId })
    .from(retailPosSaleItems)
    .innerJoin(retailProductVariants, eq(retailProductVariants.id, retailPosSaleItems.variantId))
    .innerJoin(retailProducts, eq(retailProducts.id, retailProductVariants.productId))
    .leftJoin(retailBrands, eq(retailBrands.id, retailProducts.brandId))
    .where(and(...itemConditions))
    .limit(500);
  const saleIds = matchingSales.map((row) => row.saleId);
  return saleIds;
}
