// Extracted from ./loadV5StockAllocation.ts
import type { Request, Response } from "express";
import { db, pool } from "../../../db";
import { customerProformas } from "@shared/schema";
import { and, eq, gte, lte, sql } from "drizzle-orm";
import { resultRows } from "../../../lib/queryResult";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";

export async function loadV5StockAvailability(req: Request, res: Response) {
  const companyId = resolveActiveCompanyId(req);
  if (!companyId)
    return {
      done: true as const,
      value: { done: true as const, value: sendNoCompanySelected(res) },
    };

  const {
    productFilter,
    customerFilter,
    proformaFilter,
    containerFilter,
    statusFilter,
    fromDate,
    toDate,
    hideZero,
    search,
    page: pageQ,
    limit: limitQ,
  } = req.query;

  // 0. Build set of excluded article codes — products whose category OR name is Wiper/Garbage/Rag
  // pool.query (not db.execute) — Drizzle's db.execute crashes on multi-join raw SQL.
  const excludedCodesRaw = await pool.query(
    `SELECT COALESCE(fbp.article_code, fbp.code) AS "articleCode"
         FROM factory_bale_products fbp
         LEFT JOIN factory_categories fc ON fc.id = fbp.category_id
         WHERE fbp.company_id = $1
           AND (
             LOWER(fc.name) LIKE '%wiper%'
             OR LOWER(fc.name) LIKE '%garbage%'
             OR LOWER(fc.name) LIKE '%rag%'
             OR LOWER(fbp.name) LIKE '%wiper%'
             OR LOWER(fbp.name) LIKE '%garbage%'
           )`,
    [companyId]
  );
  const excludedCodes = new Set<string>(
    resultRows<{ articleCode: string | null }>(excludedCodesRaw)
      .map((r) => r.articleCode)
      .filter((c): c is string => Boolean(c))
  );

  // 1. stockAvailable — IN_STOCK bales
  const inStockRaw = await db.execute(
    sql`SELECT article_code AS "articleCode", COUNT(*)::int AS count
            FROM factory_bales
            WHERE company_id = ${companyId} AND status = 'IN_STOCK'
            GROUP BY article_code`
  );
  const inStockMap = new Map<string, number>(
    resultRows<{ articleCode: string; count: number }>(inStockRaw).map((r) => [r.articleCode, Number(r.count)])
  );

  // 2. totalLoaded — bales physically scanned into LOADING orders ONLY.
  // Phase B change: Restricted to status='LOADING' so that PENDING_VERIFICATION/VERIFIED/FINALIZED
  // orders do not double-count bales that are already SOLD (post Phase C).
  // V5 guard: proformaIdUsed IS NOT NULL — only count V5 container orders.
  const inLoadingRaw = await db.execute(
    sql`SELECT fb.article_code AS "articleCode", COUNT(*)::int AS count
            FROM customer_order_bales cob
            JOIN factory_bales fb   ON fb.id  = cob.bale_id
            JOIN customer_orders co ON co.id  = cob.order_id
            WHERE co.company_id = ${companyId}
              AND co.deleted_at IS NULL
              AND co.status = 'LOADING'
              AND co.proforma_id_used IS NOT NULL
            GROUP BY fb.article_code`
  );
  const inLoadingMap = new Map<string, number>(
    resultRows<{ articleCode: string; count: number }>(inLoadingRaw).map((r) => [r.articleCode, Number(r.count)])
  );

  // 3. Active proformas + lines (with optional date range filter on createdAt)
  const proformaConditions = [eq(customerProformas.companyId, companyId), eq(customerProformas.isActive, true)];

  if (fromDate) {
    const from = new Date(String(fromDate));
    if (!isNaN(from.getTime())) {
      proformaConditions.push(gte(customerProformas.createdAt, from));
    }
  }
  if (toDate) {
    const to = new Date(String(toDate));
    if (!isNaN(to.getTime())) {
      to.setHours(23, 59, 59, 999);
      proformaConditions.push(lte(customerProformas.createdAt, to));
    }
  }

  const activeProformasRaw = await db
    .select({
      id: customerProformas.id,
      customerId: customerProformas.customerId,
      name: customerProformas.name,
      isActive: customerProformas.isActive,
      createdAt: customerProformas.createdAt,
    })
    .from(customerProformas)
    .where(and(...proformaConditions));

  const proformaIds = activeProformasRaw.map((p) => p.id);
  return {
    done: false as const,
    companyId,
    productFilter,
    customerFilter,
    proformaFilter,
    containerFilter,
    statusFilter,
    hideZero,
    search,
    pageQ,
    limitQ,
    excludedCodes,
    inStockMap,
    inLoadingMap,
    activeProformasRaw,
    proformaIds,
  };
}
