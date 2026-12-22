// Extracted from ./verification-summary.ts to keep that module under the source-size cap.
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../../lib/httpHandlers";
import { logger } from "../../../../lib/logger";
import { db } from "../../../../db";
import { requireAuth } from "../../../../auth";
import { sql } from "drizzle-orm";
import { resultRows } from "../../../../lib/queryResult";
import { type OrderComparisonRow, type RawProformaLineRow } from "./verification-summary-types";
import { loadOrderVerificationContext } from "./loadOrderVerificationContext";
import { buildOrderVerificationProformaPlan } from "./buildOrderVerificationProformaPlan";

export function registerOrderVerificationSummaryRoutes(app: Express) {
  app.get("/api/factory/customer-orders/:id/verification-summary", requireAuth, async (req: Request, res: Response) => {
    try {
      const orderVerificationContext = await loadOrderVerificationContext(req, res);
      if (orderVerificationContext.done) return orderVerificationContext.value;
      const { companyId, orderId, order, dataSource, effectiveBales, loadedByArticle } = orderVerificationContext;

      let proformaLines: RawProformaLineRow[] = [];
      const orderVerificationProformaPlan = await buildOrderVerificationProformaPlan(
        { order, companyId, orderId, loadedByArticle },
        proformaLines
      );
      const { proformaByArticle, allCodes } = orderVerificationProformaPlan;
      proformaLines = orderVerificationProformaPlan.proformaLines;

      // Fetch IN_STOCK bale counts per article code for the relevant codes,
      // filtered by the order's locationId so the number matches what the
      // Location Inventory page shows for that location.
      const stockQtyMap: Record<string, number> = {};
      const stockWeightMap: Record<string, number> = {};
      if (allCodes.length > 0) {
        const codesList = sql.join(
          allCodes.map((c: string) => sql`${c}`),
          sql`,`
        );
        const locationFilter = order.locationId ? sql`AND fb.erp_location_id = ${order.locationId}` : sql``;
        const inStockRaw = await db.execute(
          sql`SELECT fb.article_code AS "articleCode",
                     SUM(COALESCE(fb.quantity, 1))::int AS count,
                     SUM(fb.weight_kg::numeric) AS total_weight
              FROM factory_bales fb
              WHERE fb.company_id = ${companyId}
                AND fb.status = 'IN_STOCK'
                AND fb.deleted_at IS NULL
                AND fb.article_code IN (${codesList})
                ${locationFilter}
              GROUP BY fb.article_code`
        );
        const inStockRows = resultRows<{
          articleCode: string | null;
          count: number | null;
          total_weight: string | null;
        }>(inStockRaw);
        indexStockRows(inStockRows, stockQtyMap, stockWeightMap);

        // Subtract bales already scanned into any active LOADING order
        // (V5 bales stay IN_STOCK during loading, so we must deduct them manually)
        const loadingRaw = await db.execute(
          sql`SELECT fb.article_code AS "articleCode",
                     SUM(COALESCE(fb.quantity, 1))::int AS count,
                     SUM(fb.weight_kg::numeric) AS total_weight
              FROM factory_bales fb
              JOIN customer_order_bales cob ON cob.bale_id = fb.id
              JOIN customer_orders co ON co.id = cob.order_id
              WHERE fb.company_id = ${companyId}
                AND fb.status = 'IN_STOCK'
                AND fb.deleted_at IS NULL
                AND fb.article_code IN (${codesList})
                AND co.status = 'LOADING'
                ${locationFilter}
              GROUP BY fb.article_code`
        );
        const loadingRows = resultRows<{
          articleCode: string | null;
          count: number | null;
          total_weight: string | null;
        }>(loadingRaw);
        indexLoadingRows(loadingRows, stockQtyMap, stockWeightMap);
      }

      const allArticles = new Set([...Object.keys(loadedByArticle), ...Object.keys(proformaByArticle)]);
      const comparison: OrderComparisonRow[] = [];

      for (const code of allArticles) {
        const loaded = loadedByArticle[code] || null;
        const proforma = proformaByArticle[code] || null;
        const loadedQty = loaded?.qty || 0;
        const expectedQty = proforma?.expectedQty || 0;

        const loadingStatus = () => {
          if (!proforma && loadedQty > 0) {
            return "LOADED_NOT_IN_PROFORMA";
          }
          if (proforma && loadedQty === 0) {
            return "MISSING_FROM_LOADED";
          }
          if (expectedQty > 0 && loadedQty < expectedQty) {
            return "UNDER_LOADED";
          }
          if (expectedQty > 0 && loadedQty > expectedQty) {
            return "OVER_LOADED";
          }
          return "MATCH";
        };
        const status = loadingStatus();

        const compareArticle = () => {
          comparison.push({
            articleCode: code,
            productName: loaded?.productName || proforma?.productName || code,
            loadedQty,
            expectedQty,
            diff: loadedQty - expectedQty,
            totalWeight: loaded?.totalWeight || 0,
            totalPrice: loaded?.totalPrice || 0,
            pricePerBale: proforma?.pricePerBale || "0",
            inProforma: !!proforma,
            status,
            stockQty: stockQtyMap[code] ?? 0,
            stockTotalWeight: stockWeightMap[code] ?? 0,
          });
        };
        compareArticle();
      }

      const proformaLinesWithStock = Object.values(proformaByArticle).map((pl) => ({
        ...pl,
        stockQty: stockQtyMap[pl.articleCode] ?? 0,
      }));

      const loadedItemsWithStock = Object.values(loadedByArticle).map((li) => ({
        ...li,
        stockQty: stockQtyMap[li.articleCode] ?? 0,
      }));

      res.json({
        order,
        loadedItems: loadedItemsWithStock,
        proformaLines: proformaLinesWithStock,
        comparison,
        totalLoadedBales: effectiveBales.length,
        totalLoadedWeight: Object.values(loadedByArticle).reduce((s, g) => s + g.totalWeight, 0),
        dataSource,
      });
    } catch (error: unknown) {
      logger.error("Error fetching verification summary:", { error: error });
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}

function indexLoadingRows(
  loadingRows: { articleCode: string | null; count: number | null; total_weight: string | null }[],
  stockQtyMap: Record<string, number>,
  stockWeightMap: Record<string, number>
) {
  for (const r of loadingRows) {
    if (r.articleCode && stockQtyMap[r.articleCode] !== undefined) {
      stockQtyMap[r.articleCode] = Math.max(0, stockQtyMap[r.articleCode] - Number(r.count));
      stockWeightMap[r.articleCode] = Math.max(0, (stockWeightMap[r.articleCode] ?? 0) - Number(r.total_weight ?? 0));
    }
  }
}

function indexStockRows(
  inStockRows: { articleCode: string | null; count: number | null; total_weight: string | null }[],
  stockQtyMap: Record<string, number>,
  stockWeightMap: Record<string, number>
) {
  for (const r of inStockRows) {
    if (r.articleCode) {
      stockQtyMap[r.articleCode] = Number(r.count);
      stockWeightMap[r.articleCode] = Number(r.total_weight ?? 0);
    }
  }
}
