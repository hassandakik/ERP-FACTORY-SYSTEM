// Extracted from ./registerOrderVerificationSummaryRoutes.ts
import type { Request, Response } from "express";
import { parseId } from "../../../../lib/parseId";
import { logger } from "../../../../lib/logger";
import { db } from "../../../../db";
import { sql } from "drizzle-orm";
import { resultRows } from "../../../../lib/queryResult";
import { plusMoney } from "../../../../lib/money";
import { splitEvenly, type RawOrderLineRow, type RawOrderRow } from "./verification-summary-types";
import { sendNoCompanySelected } from "../../../../lib/noCompanySelected";
import { resolveActiveCompanyId } from "../../../helpers/resolveActiveCompanyId";

export async function loadOrderVerificationContext(req: Request, res: Response) {
  const companyId = resolveActiveCompanyId(req);
  if (!companyId) return { done: true as const, value: sendNoCompanySelected(res) };

  const orderId = parseId(req.params.id);

  if (orderId === null) return { done: true as const, value: res.status(400).json({ message: "Invalid id" }) };

  // ── Use SELECT * for ALL queries in this route so that schema drift between
  // the Drizzle model and the live production table never causes a parse-time
  // "column does not exist" crash.  JS-side defaults are applied after each query.
  // (Drizzle's db.select() generates an explicit column list; if ANY column in
  //  shared/schema.ts hasn't been added to production yet the whole query fails
  //  before returning a single row — even COALESCE doesn't help because PostgreSQL
  //  rejects the SQL at parse time, not execution time.)

  const rawOrderResult = await db.execute(
    sql`SELECT * FROM customer_orders WHERE id = ${orderId} AND company_id = ${companyId} LIMIT 1`
  );
  const rawOrderRows = resultRows<RawOrderRow>(rawOrderResult);
  if (!rawOrderRows.length) return { done: true as const, value: res.status(404).json({ message: "Order not found" }) };
  const orderRow = rawOrderRows[0];
  // Normalise the raw row into a typed object with JS-side defaults.
  const order = verificationOrder(orderRow);

  const rawBalesResult = await db.execute(sql`SELECT * FROM customer_order_bales WHERE order_id = ${orderId}`);
  const rawBaleRows = resultRows(rawBalesResult);
  const orderBales = rawBaleRows.map((r) => ({
    id: r.id,
    order_id: r.order_id,
    bale_id: r.bale_id,
    weight: String(r.weight ?? "0"),
    article_code: String(r.article_code ?? ""),
    bale_name: String(r.bale_name ?? ""),
    price_used: String(r.price_used ?? "0"),
    bale_reference: String(r.bale_reference ?? ""),
  }));

  logger.debug("Factory order verification summary loaded", {
    module: "factory-orders",
    action: "verify-summary",
    orderId,
    companyId,
    status: order.status,
    proformaIdUsed: order.proformaIdUsed,
    orderBaleCount: orderBales.length,
    totalQtyBales: order.totalQtyBales,
  });

  // ── Fallback: when customer_order_bales is empty but the order has a recorded
  // total (total_qty_bales > 0), reconstruct loadedByArticle from customer_order_lines.
  // customer_order_lines is rebuilt by recalculateOrderTotals every time a bale is
  // scanned, so it is the most reliable per-article aggregate when individual bale
  // rows are unavailable (e.g. after a partial bale-row migration or cleanup).
  let dataSource: "bale_rows" | "order_lines" = "bale_rows";
  const syntheticBalesFromLines: typeof orderBales = [];
  const matchesOrderBalesTotalQty = () => orderBales.length === 0 && order.totalQtyBales > 0;
  if (matchesOrderBalesTotalQty()) {
    const rawLinesResult = await db.execute(sql`SELECT * FROM customer_order_lines WHERE order_id = ${orderId}`);
    const linesRows = resultRows<RawOrderLineRow>(rawLinesResult);
    const hasLines = linesRows.some((r) => (r.qty ?? 0) > 0);

    if (hasLines) {
      dataSource = "order_lines";
      logger.warn("Factory order verification used order-line fallback", {
        module: "factory-orders",
        action: "verify-summary-fallback",
        orderId,
        companyId,
        orderLineCount: linesRows.length,
        totalQtyBales: order.totalQtyBales,
      });
      // Synthesise bale-like records from lines so the rest of the pipeline works unchanged
      for (const bale of expandOrderLines(linesRows, orderId)) syntheticBalesFromLines.push(bale);
    }
  }

  const effectiveBales = dataSource === "order_lines" ? syntheticBalesFromLines : orderBales;

  // Build preliminary article code set from loaded bales.
  const loadedByArticle: Record<
    string,
    {
      articleCode: string;
      productName: string;
      qty: number;
      totalWeight: number;
      totalPrice: number;
      pricingMode: string;
      pricePerKg: number;
    }
  > = {};
  for (const b of effectiveBales) {
    const articleCode = b.article_code;
    const baleName = b.bale_name;
    const priceUsed = b.price_used;
    const weight = b.weight;
    const code = articleCode || "UNKNOWN";
    if (!loadedByArticle[code]) {
      const resolveArticleCodeCodeProduct = () => ({
        articleCode: code,
        productName: baleName || code,
        qty: 0,
        totalWeight: 0,
        totalPrice: 0,
        pricingMode: "per_bale",
        pricePerKg: 0,
      });
      loadedByArticle[code] = resolveArticleCodeCodeProduct();
    }
    loadedByArticle[code].qty += 1;
    loadedByArticle[code].totalWeight = plusMoney(loadedByArticle[code].totalWeight, weight);
    loadedByArticle[code].totalPrice = plusMoney(loadedByArticle[code].totalPrice, priceUsed);
  }
  return { done: false as const, companyId, orderId, order, dataSource, effectiveBales, loadedByArticle };
}

function verificationOrder(orderRow: RawOrderRow) {
  return {
    id: orderRow.id,
    companyId: orderRow.company_id,
    customerId: orderRow.customer_id,
    invoiceNumber: orderRow.invoice_number ?? null,
    orderDate: orderRow.order_date,
    proformaIdUsed: orderRow.proforma_id_used ?? null,
    ...orderTotals(orderRow),
    ...shippingAndVerification(orderRow),
    deletedAt: orderRow.deleted_at ?? null,
    createdAt: orderRow.created_at,
    updatedAt: orderRow.updated_at ?? orderRow.created_at,
  };
}
function orderTotals(orderRow: RawOrderRow) {
  return {
    status: orderRow.status ?? "DRAFT",
    subtotalBales: orderRow.subtotal_bales ?? "0",
    freightAmount: orderRow.freight_amount ?? "0",
    otherChargesTotal: orderRow.other_charges_total ?? "0",
    grandTotal: orderRow.grand_total ?? "0",
    totalQtyBales: orderRow.total_qty_bales ?? 0,
  };
}
function shippingAndVerification(orderRow: RawOrderRow) {
  return {
    containerNumber: orderRow.container_number ?? null,
    shippingCompany: orderRow.shipping_company ?? null,
    containerNotes: orderRow.container_notes ?? null,
    destination: orderRow.destination ?? null,
    verifiedByUserId: orderRow.verified_by_user_id ?? null,
    verifiedAt: orderRow.verified_at ?? null,
    loadingStartedAt: orderRow.loading_started_at ?? null,
    loadingFinalizedAt: orderRow.loading_finalized_at ?? null,
    locationId: orderRow.location_id ?? null,
  };
}
function expandOrderLines(linesRows: RawOrderLineRow[], orderId: number) {
  const syntheticBalesFromLines = [];
  for (const row of linesRows) {
    const qty = Number(row.qty ?? 0);
    if (qty <= 0) continue;
    const articleCode = orderArticleCode(row);
    // Equal shares whose sum is the line total exactly: the last bale takes the remainder.
    const weightShares = splitEvenly(row.total_weight ?? row.totalWeight, qty);
    const priceShares = splitEvenly(row.total_price ?? row.totalPrice, qty);
    for (let i = 0; i < qty; i++) {
      syntheticBalesFromLines.push({
        id: 0,
        order_id: orderId,
        bale_id: 0,
        weight: weightShares[i],
        article_code: articleCode,
        bale_name: String(row.bale_name ?? row.baleName ?? articleCode),
        price_used: priceShares[i],
        bale_reference: "",
      });
    }
  }

  return syntheticBalesFromLines;
}
function orderArticleCode(row: RawOrderLineRow) {
  return String(row.article_code ?? row.articleCode ?? "UNKNOWN");
}
