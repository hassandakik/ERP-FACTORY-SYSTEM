// Extracted from ./loading-status.ts
import type { Request, Response } from "express";
import { parseId } from "../../../../lib/parseId";
import { db } from "../../../../db";
import {
  factoryBaleProducts,
  factoryBales,
  customerProformaLines,
  customerOrders,
  customerOrderBales,
  customers,
} from "@shared/schema";
import { eq, and, inArray } from "drizzle-orm";
import { sendNoCompanySelected } from "../../../../lib/noCompanySelected";
import { resolveActiveCompanyId } from "../../../helpers/resolveActiveCompanyId";

export async function loadOrderLoadingStatus(req: Request, res: Response) {
  const companyId = resolveActiveCompanyId(req);
  if (!companyId) return { done: true as const, value: sendNoCompanySelected(res) };

  const orderId = parseId(req.params.id);

  if (orderId === null) return { done: true as const, value: res.status(400).json({ message: "Invalid id" }) };
  const [order] = await db
    .select({
      id: customerOrders.id,
      invoiceNumber: customerOrders.invoiceNumber,
      orderDate: customerOrders.orderDate,
      proformaIdUsed: customerOrders.proformaIdUsed,
      containerNumber: customerOrders.containerNumber,
      destination: customerOrders.destination,
      totalQtyBales: customerOrders.totalQtyBales,
      customerName: customers.legalName,
    })
    .from(customerOrders)
    .leftJoin(customers, eq(customerOrders.customerId, customers.id))
    .where(and(eq(customerOrders.id, orderId), eq(customerOrders.companyId, companyId)));

  if (!order) return { done: true as const, value: res.status(404).json({ message: "Order not found" }) };

  // Fetch proforma lines (requested quantities per article)
  const proformaMap = new Map<string, { qty: number; productName: string }>();
  if (order.proformaIdUsed) {
    const proformaLines = await db
      .select()
      .from(customerProformaLines)
      .where(eq(customerProformaLines.proformaId, order.proformaIdUsed));
    for (const pl of proformaLines) {
      proformaMap.set(pl.articleCode, { qty: pl.quantity, productName: pl.productName });
    }
  }

  // Fetch all bales linked to this order, joining to factoryBales + factoryBaleProducts
  // to get the canonical articleCode (in case the denormalised field on orderBales is null)
  const baleLinks = await loadOrderBales().where(eq(customerOrderBales.orderId, orderId));

  // Resolve canonical article code: productArticleCode > baleArticleCode > orderBaleArticleCode
  // Use canonical product name from factoryBaleProducts when available
  const indexLoadedBales = () => {
    const loadedMap = new Map<string, { count: number; name: string }>();
    for (const link of baleLinks) {
      const code = link.productArticleCode || link.baleArticleCode || link.orderBaleArticleCode || "";
      if (!code) continue; // skip completely unidentified bales
      const name = link.productName || link.baleProductName || link.baleName || code;
      const entry = loadedMap.get(code) || { count: 0, name };
      entry.count += 1;
      loadedMap.set(code, entry);
    }
    return loadedMap;
  };
  const loadedMap = indexLoadedBales();
  // Build canonical product name map (already resolved above via join, but also from proforma)
  const allCodes = [...new Set([...proformaMap.keys(), ...loadedMap.keys()])];
  const productNameMap = new Map<string, string>();
  // Seed from the join results
  const updateProductNameMap = () => {
    for (const link of baleLinks) {
      const code = link.productArticleCode || link.baleArticleCode || link.orderBaleArticleCode || "";
      if (code && link.productName) productNameMap.set(code, link.productName);
    }
  };
  updateProductNameMap();
  // Fill any remaining from DB (e.g. proforma codes that have no loaded bales)
  const missingCodes = allCodes.filter((c) => !productNameMap.has(c));
  if (missingCodes.length > 0) {
    const prods = await db
      .select({ articleCode: factoryBaleProducts.articleCode, name: factoryBaleProducts.name })
      .from(factoryBaleProducts)
      .where(and(eq(factoryBaleProducts.companyId, companyId), inArray(factoryBaleProducts.articleCode, missingCodes)));
    for (const p of prods) {
      if (p.articleCode) productNameMap.set(p.articleCode, p.name);
    }
  }
  return { done: false as const, orderId, order, proformaMap, baleLinks, loadedMap, productNameMap };
}

function loadOrderBales() {
  return db
    .select({
      id: customerOrderBales.id,
      baleId: customerOrderBales.baleId,
      orderBaleArticleCode: customerOrderBales.articleCode,
      baleName: customerOrderBales.baleName,
      baleArticleCode: factoryBales.articleCode,
      baleProductId: factoryBales.productId,
      baleProductName: factoryBales.productName,
      baleReferenceNumber: factoryBales.referenceNumber,
      baleCode: factoryBales.baleCode,
      productArticleCode: factoryBaleProducts.articleCode,
      productName: factoryBaleProducts.name,
    })
    .from(customerOrderBales)
    .leftJoin(factoryBales, eq(customerOrderBales.baleId, factoryBales.id))
    .leftJoin(factoryBaleProducts, eq(factoryBales.productId, factoryBaleProducts.id));
}
