/**
 * The read queries behind GET /api/factory/stock-query-report. Quantities use
 * the same available-bale exclusions as authoritativeAvailableStock; sales use
 * finalized scans and their persisted price_used. Nothing here writes.
 */
import { sql, type SQL } from "drizzle-orm";
import { db } from "../../db";

export interface StockQueryReportFilters {
  from: string;
  to: string;
  locationId: number | null;
  customerId: number | null;
  categoryId: number | null;
  container: string;
}

/** Optional AND clauses for each filter; an empty fragment when the filter is not set. */
function filterClauses(f: StockQueryReportFilters) {
  const when = (on: unknown, clause: SQL) => (on ? clause : sql``);
  return {
    stockLocation: when(f.locationId != null, sql`AND fb.erp_location_id = ${f.locationId}`),
    saleLocation: when(f.locationId != null, sql`AND cob.location_id = ${f.locationId}`),
    saleCustomer: when(f.customerId != null, sql`AND co.customer_id = ${f.customerId}`),
    saleFrom: when(f.from, sql`AND co.order_date >= ${f.from}::date`),
    saleTo: when(f.to, sql`AND co.order_date <= ${f.to}::date`),
    saleContainer: when(f.container, sql`AND co.container_number = ${f.container}`),
    productCategory: when(f.categoryId != null, sql`AND p.category_id = ${f.categoryId}`),
  };
}

type Clauses = ReturnType<typeof filterClauses>;

function catalogQuery(companyId: number, c: Clauses) {
  return db.execute(sql`
    SELECT p.id, p.name, p.code, p.article_code AS "articleCode",
           p.category_id AS "categoryId", COALESCE(c.name, 'Uncategorized') AS "categoryName"
    FROM factory_bale_products p
    LEFT JOIN factory_categories c ON c.id = p.category_id AND c.company_id = p.company_id
    WHERE p.company_id = ${companyId} AND p.deleted_at IS NULL ${c.productCategory}
    ORDER BY p.name, p.id
  `);
}

// The stock query intentionally never dates current stock backwards.
// Reserved/verified/loaded bales do not count as physically available.
function inventoryQuery(companyId: number, c: Clauses) {
  return db.execute(sql`
    SELECT fb.product_id AS "productId", fb.erp_location_id AS "locationId",
           COALESCE(l.name, 'Unassigned') AS "locationName",
           COUNT(*)::int AS "bales", COALESCE(SUM(fb.weight_kg::numeric), 0) AS "kg"
    FROM factory_bales fb
    LEFT JOIN locations l ON l.id = fb.erp_location_id AND l.company_id = fb.company_id
    WHERE fb.company_id = ${companyId} AND fb.status = 'IN_STOCK'
      AND fb.deleted_at IS NULL ${c.stockLocation}
      AND NOT EXISTS (
        SELECT 1 FROM customer_order_bales cob
        JOIN customer_orders co ON co.id = cob.order_id
        WHERE cob.bale_id = fb.id AND co.company_id = ${companyId}
          AND co.deleted_at IS NULL
          AND co.status IN ('LOADING','PENDING_VERIFICATION','VERIFIED','FINALIZED','DISPATCHED','SOLD')
      )
    GROUP BY fb.product_id, fb.erp_location_id, l.name
  `);
}

function salesQuery(companyId: number, c: Clauses) {
  return db.execute(sql`
    SELECT p.id AS "productId", co.id AS "orderId",
           co.invoice_number AS "invoiceNumber", co.order_date::text AS "date",
           co.container_number AS "containerNumber", co.customer_id AS "customerId",
           COALESCE(c.legal_name, 'Unknown customer') AS "customerName",
           COUNT(*)::int AS "qty", COALESCE(SUM(cob.weight::numeric), 0) AS "kg",
           COALESCE(SUM(cob.price_used::numeric), 0) AS "total"
    FROM customer_order_bales cob
    JOIN customer_orders co ON co.id = cob.order_id
    LEFT JOIN factory_bales fb
      ON fb.id = cob.bale_id AND fb.company_id = co.company_id
    JOIN factory_bale_products p
      ON p.company_id = co.company_id AND p.deleted_at IS NULL
         AND (p.id = fb.product_id OR
              (fb.product_id IS NULL AND p.article_code = cob.article_code))
         ${c.productCategory}
    LEFT JOIN customers c ON c.id = co.customer_id AND c.company_id = co.company_id
    WHERE co.company_id = ${companyId} AND co.status = 'FINALIZED'
      AND co.deleted_at IS NULL ${c.saleLocation} ${c.saleCustomer}
      ${c.saleFrom} ${c.saleTo} ${c.saleContainer}
    GROUP BY p.id, co.id, co.invoice_number, co.order_date,
             co.container_number, co.customer_id, c.legal_name
    ORDER BY co.order_date DESC, co.id DESC, p.id
  `);
}

/** Filter choices. Locations carry `active` so the page can hide archived ones by default. */
function optionQueries(companyId: number) {
  return [
    db.execute(sql`SELECT id, name, active FROM locations WHERE company_id = ${companyId} ORDER BY name`),
    db.execute(sql`SELECT id, legal_name AS name FROM customers WHERE company_id = ${companyId} ORDER BY legal_name`),
    db.execute(sql`
      SELECT DISTINCT container_number AS name FROM customer_orders
      WHERE company_id = ${companyId} AND deleted_at IS NULL AND status = 'FINALIZED'
        AND NULLIF(BTRIM(container_number), '') IS NOT NULL
      ORDER BY name
    `),
  ] as const;
}

/** Runs every report query at once and returns their results by name. */
export async function loadStockQueryReportResults(companyId: number, filters: StockQueryReportFilters) {
  const clauses = filterClauses(filters);
  const [catalog, inventory, sales, locations, customers, containers] = await Promise.all([
    catalogQuery(companyId, clauses),
    inventoryQuery(companyId, clauses),
    salesQuery(companyId, clauses),
    ...optionQueries(companyId),
  ]);
  return { catalog, inventory, sales, locations, customers, containers };
}
