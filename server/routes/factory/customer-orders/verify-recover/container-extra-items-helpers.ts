// Extracted from ./container-extra-items.ts
import { sql } from "drizzle-orm";
import { db } from "../../../../db";
import { resultRows } from "../../../../lib/queryResult";
import { HttpError } from "../../../../lib/httpHandlers";
import { recalculateOrderTotalsForScannedArticle } from "../bale-scanning/incrementalTotals";
import { defined } from "@shared/defined";

type OrderRow = { customer_id: number; proforma_id_used: number | null; status: string; destination: string | null };

type ProductRow = { article_code: string; name: string | null; selling_price: string | null };

export type PriceRow = { article_code: string; price_per_bale: string };

export type ExtraLineRow = {
  articleCode: string;
  productName: string;
  expectedQty: number;
  pricePerBale: string;
};

export async function findOrder(
  executor: Pick<typeof db, "execute">,
  companyId: number,
  orderId: number,
  lock: boolean
): Promise<OrderRow> {
  const rows = resultRows<OrderRow>(
    await executor.execute(
      lock
        ? sql`SELECT customer_id, proforma_id_used, status, destination FROM customer_orders
            WHERE company_id = ${companyId} AND id = ${orderId} AND deleted_at IS NULL FOR UPDATE`
        : sql`SELECT customer_id, proforma_id_used, status, destination FROM customer_orders
            WHERE company_id = ${companyId} AND id = ${orderId} AND deleted_at IS NULL`
    )
  );
  if (!rows[0]) throw new HttpError(404, "Container loading not found");
  return rows[0];
}

export type ExtraInput = { articleCode: string; quantity: number; pricePerBale?: number | string | null };

/**
 * Bulk and manual updates use the same atomic pricing precedence.
 * Explicit manual price (including zero) > customer agreed > catalog selling > 0 pending.
 * All writes are only to this order, never to the source proforma or agreed price list.
 */
export async function saveExtraItems(companyId: number, orderId: number, items: ExtraInput[]) {
  return db.transaction(async (tx) => {
    const order = await findOrder(tx, companyId, orderId, true);
    if (!order.proforma_id_used) throw new HttpError(409, "This loading has no linked proforma");
    if (!["DRAFT", "LOADING", "PENDING_VERIFICATION", "VERIFIED"].includes(order.status))
      throw new HttpError(409, "Container items cannot be changed after finalization");

    const codes = sql.join(
      items.map((item) => sql`${item.articleCode}`),
      sql`, `
    );
    const products = resultRows<ProductRow>(
      await tx.execute(sql`
      SELECT article_code, name, selling_price::text AS selling_price
      FROM factory_bale_products
      WHERE company_id = ${companyId} AND deleted_at IS NULL
        AND UPPER(TRIM(article_code)) IN (${codes})
    `)
    );
    const productMap = new Map(products.map((p) => [p.article_code.trim().toUpperCase(), p]));
    for (const item of items)
      if (!productMap.has(item.articleCode))
        throw new HttpError(404, `Article ${item.articleCode} not found in this company's product catalog`);
    const prices = resultRows<PriceRow>(
      await tx.execute(sql`
      SELECT DISTINCT ON (UPPER(TRIM(article_code)))
        article_code, price_per_bale::text AS price_per_bale
      FROM customer_destination_price_lists
      WHERE company_id = ${companyId} AND customer_id = ${order.customer_id}
        AND destination = UPPER(TRIM(COALESCE(${order.destination}, '')))
        AND UPPER(TRIM(article_code)) IN (${codes})
      ORDER BY UPPER(TRIM(article_code)), updated_at DESC
    `)
    );
    const agreedMap = new Map(prices.map((p) => [p.article_code.trim().toUpperCase(), Number(p.price_per_bale)]));
    const normalized = items.map((item) => {
      const product = defined(productMap.get(item.articleCode), "catalog product");
      const agreed = agreedMap.get(item.articleCode);
      const selling = Number(product.selling_price);
      const price =
        item.pricePerBale !== undefined && item.pricePerBale !== null
          ? Number(item.pricePerBale)
          : agreed !== undefined && Number.isFinite(agreed) && agreed > 0
            ? agreed
            : Number.isFinite(selling) && selling > 0
              ? selling
              : 0;
      const buildCodeNormalizedCode = () => ({
        code: product.article_code.trim(),
        normalizedCode: item.articleCode,
        name: product.name?.trim() || product.article_code.trim(),
        quantity: item.quantity,
        price: price.toFixed(4),
        source:
          item.pricePerBale !== undefined && item.pricePerBale !== null
            ? "manual"
            : agreed !== undefined && agreed > 0
              ? "agreed"
              : selling > 0
                ? "selling"
                : "pending",
      });
      return buildCodeNormalizedCode();
    });
    const lineValues = sql.join(
      normalized.map(
        (item) => sql`(${companyId}, ${orderId}, ${item.code}, ${item.name}, ${item.quantity}, ${item.price}::numeric)`
      ),
      sql`, `
    );
    const saved = resultRows<ExtraLineRow>(
      await tx.execute(sql`
      INSERT INTO customer_order_extra_expected_lines
        (company_id, order_id, article_code, product_name, expected_qty, price_per_bale)
      VALUES ${lineValues}
      ON CONFLICT (company_id, order_id, article_code)
      DO UPDATE SET product_name = EXCLUDED.product_name,
        expected_qty = EXCLUDED.expected_qty, price_per_bale = EXCLUDED.price_per_bale,
        updated_at = now()
      RETURNING article_code AS "articleCode", product_name AS "productName",
        expected_qty AS "expectedQty", price_per_bale::text AS "pricePerBale"
    `)
    );

    const priceValues = sql.join(
      normalized.map((item) => sql`(${item.normalizedCode}, ${item.price}::numeric)`),
      sql`, `
    );
    const repriced = resultRows<{ article_code: string }>(
      await tx.execute(sql`
      UPDATE customer_order_bales b SET price_used = p.price
      FROM (VALUES ${priceValues}) AS p(article_code, price)
      WHERE b.order_id = ${orderId} AND UPPER(TRIM(b.article_code)) = p.article_code
        AND b.price_used IS DISTINCT FROM p.price
      RETURNING b.article_code
    `)
    );
    for (const code of new Set(repriced.map((row) => row.article_code)))
      await recalculateOrderTotalsForScannedArticle(tx, orderId, code);

    return { items: saved, unpricedCount: normalized.filter((item) => item.source === "pending").length };
  });
}
