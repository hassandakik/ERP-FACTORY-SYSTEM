// Extracted from ./handleGetFactoryV5StockAllocationStep1.ts
import { db, pool } from "../../../db";
import { customers } from "@shared/schema";
import { inArray, sql } from "drizzle-orm";
import { sqlArray } from "../../../lib/sqlArray";
import { resultRows } from "../../../lib/queryResult";
import { toMoney } from "../../../lib/money";
import type { handleGetFactoryV5StockAllocationStep1Part1 } from "./handleGetFactoryV5StockAllocationStep1Part1";
import type { handleGetFactoryV5StockAllocationStep1Part2 } from "./handleGetFactoryV5StockAllocationStep1Part2";

// 5c. Per-container expected quantities from customer_order_expected_lines.
//     Covers all active (non-cancelled) orders so the expandable detail always shows
//     the locked-in expected qty per container.
//     V5 guard: proformaIdUsed IS NOT NULL (all allOrderIds are already V5 orders)
type ExpectedLine = { orderId: number; articleCode: string; expectedQty: number };

export async function handleGetFactoryV5StockAllocationStep1Part4(
  {
    activeProformasRaw,
    companyId,
    inStockMap,
    inLoadingMap,
    ordersByProforma,
  }: Pick<
    Extract<Awaited<ReturnType<typeof handleGetFactoryV5StockAllocationStep1Part1>>, { done: false }>,
    "activeProformasRaw" | "companyId" | "inStockMap" | "inLoadingMap"
  > &
    Pick<Awaited<ReturnType<typeof handleGetFactoryV5StockAllocationStep1Part2>>, "ordersByProforma">,
  allOrderIds: number[],
  allLines: { id: number; proformaId: number; articleCode: string; productName: string; quantity: number }[]
) {
  let allExpectedLines: ExpectedLine[] = [];
  if (allOrderIds.length > 0) {
    const expRaw = await db.execute(
      sql`SELECT order_id AS "orderId", article_code AS "articleCode",
                     expected_qty AS "expectedQty"
              FROM customer_order_expected_lines
              WHERE order_id = ANY(${sqlArray(allOrderIds)})`
    );
    allExpectedLines = resultRows<ExpectedLine>(expRaw).map((r) => ({
      orderId: Number(r.orderId),
      articleCode: r.articleCode,
      expectedQty: Number(r.expectedQty),
    }));
  }

  // Key: `${orderId}__${articleCode}` → expectedQty for per-container expandable detail
  const perContainerExpectedMap = new Map<string, number>();
  allExpectedLines.forEach((el) => {
    perContainerExpectedMap.set(`${el.orderId}__${el.articleCode}`, el.expectedQty);
  });

  // 6. Customer names
  const customerIds = [
    ...new Set([
      ...activeProformasRaw.map((p) => p.customerId).filter((id): id is number => id != null),
      ...ordersByProforma.map((o) => o.customerId),
    ]),
  ];
  const customerMap = new Map<number, string>();
  if (customerIds.length > 0) {
    const rows = await db
      .select({ id: customers.id, legalName: customers.legalName })
      .from(customers)
      .where(inArray(customers.id, customerIds));
    rows.forEach((c) => customerMap.set(c.id, c.legalName));
  }

  // 7. ALL active factory_bale_products — so users can allocate to zero-stock items
  //    Using both code and article_code columns to build a full code→name map + weight map
  // pool.query (not db.execute) — Drizzle's db.execute crashes on multi-join raw SQL.
  const allProductsRaw = await pool.query(
    `SELECT fbp.code, COALESCE(fbp.article_code, fbp.code) AS "articleCode", fbp.name,
                fbp.weight_per_bale_kg AS "weightKg",
                COALESCE(fc.name, '') AS "categoryName"
         FROM factory_bale_products fbp
         LEFT JOIN factory_categories fc ON fc.id = fbp.category_id
         WHERE fbp.company_id = $1 AND fbp.active = true
         ORDER BY fbp.name`,
    [companyId]
  );
  const allProductsMap = new Map<string, string>();
  const weightMap = new Map<string, number>();
  const categoryMap = new Map<string, string>();
  resultRows<{
    articleCode: string | null;
    name: string | null;
    weightKg: string | null;
    categoryName: string | null;
  }>(allProductsRaw).forEach((r) => {
    if (r.name && r.articleCode) {
      // Use only the canonical articleCode (COALESCE(article_code, code)) as the map key.
      // Adding the raw `code` separately would create phantom zero-stock rows for products
      // where code != article_code (e.g. legacy codes vs HMD article codes).
      // Bales stored under the raw `code` still get names via step 9a bidirectional lookup.
      allProductsMap.set(r.articleCode, r.name);
    }
    const w = r.weightKg ? toMoney(r.weightKg).toNumber() : 0;
    if (w > 0 && r.articleCode) {
      weightMap.set(r.articleCode, w);
    }
    if (r.categoryName && r.articleCode) {
      categoryMap.set(r.articleCode, r.categoryName);
    }
  });

  // 8. Build allCodes union (stock bales + loading bales + proforma lines + all active products)
  const allCodes = new Set([
    ...inStockMap.keys(),
    ...inLoadingMap.keys(),
    ...allLines.map((l) => l.articleCode),
    ...allProductsMap.keys(),
  ]);

  // 9a. Bidirectional name lookup — same technique as V2 — for any code that appears in the data
  //     Matches factory_bale_products by BOTH code and article_code columns
  const productNamesMap: Record<string, string> = {};
  if (allCodes.size > 0) {
    const codeArrArr = Array.from(allCodes);
    const codeArr = sqlArray(codeArrArr);
    const prodRaw = await db.execute(
      sql`SELECT DISTINCT ON (matched_code) matched_code AS "articleCode", name FROM (
                SELECT name,
                  CASE WHEN code        = ANY(${codeArr}) THEN code
                       WHEN article_code = ANY(${codeArr}) THEN article_code
                  END AS matched_code
                FROM factory_bale_products
                WHERE company_id = ${companyId}
                  AND (code = ANY(${codeArr}) OR article_code = ANY(${codeArr}))
              ) sub
              WHERE matched_code IS NOT NULL
              ORDER BY matched_code`
    );
    resultRows<{ articleCode: string | null; name: string | null }>(prodRaw).forEach((r) => {
      if (r.name && r.articleCode) productNamesMap[r.articleCode] = r.name;
    });
  }

  // 9b. Fill remaining codes from proforma line names (last resort)
  allLines.forEach((l) => {
    if (!productNamesMap[l.articleCode]) productNamesMap[l.articleCode] = l.productName;
  });

  // 9c. Final fallback — look up product_name stored on factory_bales for any codes
  //     that are still unmapped after the products-table and proforma-line lookups.
  //     This catches bales whose article_code has no matching row in factory_bale_products
  //     (e.g. legacy codes, renamed products, or manually-entered codes).
  const unmappedCodes = Array.from(allCodes).filter((c) => !productNamesMap[c]);
  if (unmappedCodes.length > 0) {
    const unmappedArr = sqlArray(unmappedCodes);
    const baleNamesRaw = await db.execute(
      sql`SELECT DISTINCT ON (article_code) article_code AS "articleCode", product_name AS "productName"
              FROM factory_bales
              WHERE company_id = ${companyId}
                AND article_code = ANY(${unmappedArr})
                AND product_name IS NOT NULL
                AND product_name != ''
              ORDER BY article_code, created_at DESC`
    );
    resultRows<{ articleCode: string | null; productName: string | null }>(baleNamesRaw).forEach((r) => {
      if (r.articleCode && r.productName && !productNamesMap[r.articleCode]) {
        productNamesMap[r.articleCode] = r.productName;
      }
    });
  }
  return { allExpectedLines, perContainerExpectedMap, customerMap, weightMap, categoryMap, allCodes, productNamesMap };
}
