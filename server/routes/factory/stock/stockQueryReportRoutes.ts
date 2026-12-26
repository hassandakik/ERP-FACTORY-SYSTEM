/**
 * Read-only Factory Stock Query. The queries are in
 * server/services/factory/stockQueryReportQueries.ts:
 * quantities use the same available-bale exclusions as
 * authoritativeAvailableStock; sales use finalized scans and their persisted
 * price_used, not price-list estimates or invoice totals. No mutation or
 * accounting valuation is performed here.
 */
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import type { Express, Request, Response } from "express";
import { requireAuth } from "../../../auth";
import { resultRows } from "../../../lib/queryResult";
import { logger } from "../../../lib/logger";
import { sendHttpError } from "../../../lib/httpHandlers";
import { loadStockQueryReportResults } from "../../../services/factory/stockQueryReportQueries";

type Row = Record<string, unknown>;
const number = (value: unknown) => Number(value ?? 0);
const dateValid = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z"));
const optionalId = (value: unknown) => {
  if (value === undefined || value === "") return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : NaN;
};

export function registerFactoryStockQueryReportRoutes(app: Express) {
  app.get("/api/factory/stock-query-report", requireAuth, async (req: Request, res: Response) => {
    try {
      const resolveSessionFactoryCompanyId = () => resolveActiveCompanyId(req);
      const companyId = Number(resolveSessionFactoryCompanyId());
      const hasCompanySelected = () => !Number.isSafeInteger(companyId) || companyId <= 0;
      if (hasCompanySelected()) {
        return sendNoCompanySelected(res);
      }
      const resolveQuery = () => req.query.from ?? "";
      const from = String(resolveQuery());
      const to = String(req.query.to ?? "");
      const locationId = optionalId(req.query.locationId);
      const customerId = optionalId(req.query.customerId);
      const categoryId = optionalId(req.query.categoryId);
      const container = String(req.query.container ?? "")
        .trim()
        .slice(0, 100);
      if (invalidStockQueryFilters(from, to, locationId, customerId, categoryId)) {
        return res.status(400).json({ message: "Invalid Stock Query filters" });
      }
      const results = await loadStockQueryReportResults(companyId, {
        from,
        to,
        locationId,
        customerId,
        categoryId,
        container,
      });
      const products = resultRows<Row>(results.catalog).map((r) => ({
        id: number(r.id),
        name: String(r.name ?? ""),
        code: String(r.articleCode || r.code || ""),
        categoryId: r.categoryId == null ? null : number(r.categoryId),
        categoryName: String(r.categoryName ?? "Uncategorized"),
        bales: 0,
        kg: 0,
        soldBales: 0,
        soldKg: 0,
        salesValue: 0,
        locations: [] as { id: number | null; name: string; bales: number; kg: number }[],
      }));
      const byId = new Map(products.map((p) => [p.id, p]));
      for (const r of resultRows<Row>(results.inventory)) {
        const p = byId.get(number(r.productId));
        if (!p) continue;
        const bales = number(r.bales),
          kg = number(r.kg);
        p.bales += bales;
        p.kg += kg;
        const buildLocationsEntry = () => ({
          id: r.locationId == null ? null : number(r.locationId),
          name: String(r.locationName ?? "Unassigned"),
          bales,
          kg,
        });
        p.locations.push(buildLocationsEntry());
      }
      const sales = resultRows<Row>(results.sales).map((r) => {
        const qty = number(r.qty),
          total = number(r.total);
        const productId = number(r.productId);
        const product = byId.get(productId);
        if (product) {
          product.soldBales += qty;
          product.soldKg += number(r.kg);
          product.salesValue += total;
        }
        return {
          productId,
          orderId: number(r.orderId),
          invoiceNumber: String(r.invoiceNumber || `Order #${r.orderId}`),
          date: String(r.date ?? ""),
          containerNumber: r.containerNumber == null ? null : String(r.containerNumber),
          customerId: number(r.customerId),
          customerName: String(r.customerName ?? "Unknown customer"),
          qty,
          kg: number(r.kg),
          total,
          pricePerBale: qty ? total / qty : 0,
        };
      });
      const categories = [
        ...new Map(
          products.map((p) => [
            p.categoryId ?? 0,
            {
              id: p.categoryId ?? 0,
              name: p.categoryName,
            },
          ])
        ).values(),
      ].sort((a, b) => a.name.localeCompare(b.name));
      res.json({
        products,
        sales,
        categories,
        // Archived locations stay listed (old stock and sales name them); the filter hides them by default.
        locations: resultRows<Row>(results.locations).map((r) => ({
          id: number(r.id),
          name: String(r.name),
          active: r.active !== false,
        })),
        customers: resultRows<Row>(results.customers).map((r) => ({ id: number(r.id), name: String(r.name) })),
        containers: resultRows<Row>(results.containers).map((r) => String(r.name)),
      });
    } catch (error: unknown) {
      logger.error("Factory stock query report failed", { error });
      sendHttpError(res, error);
    }
  });
}

function invalidStockQueryFilters(
  from: string,
  to: string,
  locationId: number | null,
  customerId: number | null,
  categoryId: number | null
) {
  return (
    (from && !dateValid(from)) ||
    (to && !dateValid(to)) ||
    (from && to && from > to) ||
    [locationId, customerId, categoryId].some((id) => Number.isNaN(id))
  );
}
