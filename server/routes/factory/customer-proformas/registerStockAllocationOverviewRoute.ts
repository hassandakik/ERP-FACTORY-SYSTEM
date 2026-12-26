// Extracted from ./stock-allocation.ts
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { sqlArray } from "../../../lib/sqlArray";
import { resultRows } from "../../../lib/queryResult";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { customerProformas, customerProformaLines, customers, proformaStockReservations } from "@shared/schema";
import { eq, sql, inArray } from "drizzle-orm";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

type ProformaLineRow = {
  id: number;
  proformaId: number;
  articleCode: string;
  productName: string;
  quantity: number;
  pricePerBale: string;
};

export function registerStockAllocationOverviewRoute(app: Express) {
  // GET /api/factory/stock-allocation — returns all article codes with IN_STOCK bale counts,
  // all proformas with their lines, existing reservations, and LOADING/PENDING_VERIFICATION/VERIFIED order quantities
  app.get("/api/factory/stock-allocation", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);

      // 1. All proformas for this company
      const allProformas = await db
        .select({
          id: customerProformas.id,
          companyId: customerProformas.companyId,
          customerId: customerProformas.customerId,
          name: customerProformas.name,
          isActive: customerProformas.isActive,
          createdAt: customerProformas.createdAt,
        })
        .from(customerProformas)
        .where(eq(customerProformas.companyId, companyId))
        .orderBy(customerProformas.createdAt);

      const proformaIds = allProformas.map((p) => p.id);
      let allLines: ProformaLineRow[] = [];
      if (proformaIds.length > 0) {
        allLines = await db
          .select({
            id: customerProformaLines.id,
            proformaId: customerProformaLines.proformaId,
            articleCode: customerProformaLines.articleCode,
            productName: customerProformaLines.productName,
            quantity: customerProformaLines.quantity,
            pricePerBale: customerProformaLines.pricePerBale,
          })
          .from(customerProformaLines)
          .where(inArray(customerProformaLines.proformaId, proformaIds));
      }

      // 2. IN_STOCK bale counts grouped by articleCode
      const inStockCountsRaw = await db.execute(
        sql`SELECT article_code as "articleCode", COUNT(*)::int as count FROM factory_bales WHERE company_id = ${companyId} AND status = 'IN_STOCK' GROUP BY article_code`
      );
      const inStockCounts = resultRows<{ articleCode: string; count: number }>(inStockCountsRaw).map((r) => ({
        articleCode: r.articleCode,
        count: Number(r.count),
      }));

      // 3. Existing reservations for this company
      const reservations = await db
        .select({
          id: proformaStockReservations.id,
          companyId: proformaStockReservations.companyId,
          proformaId: proformaStockReservations.proformaId,
          articleCode: proformaStockReservations.articleCode,
        })
        .from(proformaStockReservations)
        .where(eq(proformaStockReservations.companyId, companyId));

      // 4. Active orders (LOADING, PENDING_VERIFICATION, VERIFIED)
      const activeOrdersRaw = await db.execute(
        sql`SELECT id, proforma_id_used as "proformaIdUsed", status FROM customer_orders WHERE company_id = ${companyId} AND status IN ('LOADING','PENDING_VERIFICATION','VERIFIED')`
      );
      const activeOrders = resultRows<{ id: number; proformaIdUsed: number | null; status: string }>(
        activeOrdersRaw
      ).map((o) => ({
        id: o.id,
        proformaIdUsed: o.proformaIdUsed,
        status: o.status,
      }));

      // For active orders, get bale article code counts from customer_order_bales
      let activeOrderBales: { orderId: number; articleCode: string; count: number }[] = [];
      if (activeOrders.length > 0) {
        const orderIds = activeOrders.map((o) => o.id);
        const activeOrderBalesRaw = await db.execute(
          sql`SELECT order_id as "orderId", article_code as "articleCode", COUNT(*)::int as count FROM customer_order_bales WHERE order_id = ANY(${sqlArray(orderIds)}) GROUP BY order_id, article_code`
        );
        activeOrderBales = resultRows<{ orderId: number; articleCode: string; count: number }>(activeOrderBalesRaw).map(
          (b) => ({
            orderId: b.orderId,
            articleCode: b.articleCode,
            count: Number(b.count),
          })
        );
      }

      // 5. Customers lookup — use legalName (the customers table has no "name" column)
      const allCustomerIds = [...new Set(allProformas.map((p) => p.customerId))].filter(
        (id): id is number => id != null && !isNaN(Number(id))
      );
      let customerRows: { id: number; legalName: string }[] = [];
      if (allCustomerIds.length > 0) {
        customerRows = await db
          .select({ id: customers.id, legalName: customers.legalName })
          .from(customers)
          .where(inArray(customers.id, allCustomerIds));
      }
      const customerMap = new Map(customerRows.map((c) => [c.id, c.legalName]));

      // 6. Product names for all in-stock article codes (fills in names for codes not in any proforma)
      const allArticleCodes = [
        ...new Set([...inStockCounts.map((s) => s.articleCode), ...allLines.map((l) => l.articleCode)]),
      ];
      const productNamesMap: Record<string, string> = {};
      if (allArticleCodes.length > 0) {
        const prodRaw = await db.execute(
          sql`SELECT DISTINCT ON (article_code) article_code as "articleCode", name
              FROM factory_bale_products
              WHERE company_id = ${companyId}
                AND article_code = ANY(${sqlArray(allArticleCodes)})
              ORDER BY article_code`
        );
        resultRows<{ articleCode: string | null; name: string | null }>(prodRaw).forEach((r) => {
          if (r.name && r.articleCode) productNamesMap[r.articleCode] = r.name;
        });
      }

      res.json({
        proformas: allProformas.map((p) => ({
          id: p.id,
          companyId: p.companyId,
          customerId: p.customerId,
          name: p.name,
          isActive: p.isActive,
          createdAt: p.createdAt,
          customerName: customerMap.get(p.customerId) || `Customer #${p.customerId}`,
          lines: allLines.filter((l) => l.proformaId === p.id),
        })),
        inStockCounts,
        productNames: productNamesMap,
        reservations,
        activeOrders: activeOrders.map((o) => ({
          id: o.id,
          proformaIdUsed: o.proformaIdUsed,
          status: o.status,
          balesByArticle: activeOrderBales
            .filter((b) => b.orderId === o.id)
            .map((b) => ({ articleCode: b.articleCode, count: b.count })),
        })),
      });
    } catch (error: unknown) {
      logger.error("Error fetching stock allocation:", { error: error });
      sendHttpError(res, error);
    }
  });
}
