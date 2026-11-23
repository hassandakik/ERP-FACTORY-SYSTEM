/** Complete, company-scoped Retail sale-history export. Never export a capped search result. */
import type { Express } from "express";
import { and, desc, eq, exists, gte, lt, lte, or } from "drizzle-orm";
import { z } from "zod";
import {
  retailBrands, retailPosSaleItems, retailPosSales, retailProductVariants, retailProducts,
} from "@shared/schema";
import { requireAuth } from "../../auth";
import { db } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import { punctuationInsensitiveSearch } from "../../lib/searchNormalization";
import { toCsv } from "../../services/retail/retailVariantReports";
import { ensureCompanyLocation, requireRetailCompany } from "./retailPosContext";

const filterSchema = z.object({
  receipt: z.string().trim().max(40).optional(),
  customerId: z.coerce.number().int().positive().optional(),
  barcode: z.string().trim().max(191).optional(),
  search: z.string().trim().max(191).optional(),
  dateFrom: z.string().trim().max(40).optional(),
  dateTo: z.string().trim().max(40).optional(),
  locationId: z.coerce.number().int().positive().optional(),
});

const PAGE_SIZE = 250;
const MAX_EXPORT_ROWS = 10_000;

function dateFilter(value: string | undefined, endOfDay: boolean): Date | null {
  if (!value) return null;
  const date = new Date(value.length <= 10 ? value + (endOfDay ? "T23:59:59.999Z" : "T00:00:00.000Z") : value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function receiptId(value: string): number | null {
  const digits = value.trim().replace(/^#/, "").replace(/^r-?/i, "");
  if (!/^\d+$/.test(digits)) return null;
  const n = Number(digits);
  return Number.isSafeInteger(n) && n > 0 && n <= 2147483647 ? n : null;
}

export function registerRetailSalesHistoryExport(app: Express): void {
  app.get("/api/pos/retail/sales/export.csv", requireAuth, async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      const filters = filterSchema.parse(req.query);
      if (filters.locationId) await ensureCompanyLocation(companyId, filters.locationId);

      const from = dateFilter(filters.dateFrom, false);
      const to = dateFilter(filters.dateTo, true);
      if (filters.dateFrom && !from || filters.dateTo && !to || from && to && from > to) {
        return res.status(400).json({ message: "Invalid retail sale export date range" });
      }
      const conditions = [eq(retailPosSales.companyId, companyId), lte(retailPosSales.createdAt, new Date())];
      if (filters.customerId) conditions.push(eq(retailPosSales.customerId, filters.customerId));
      if (filters.locationId) conditions.push(eq(retailPosSales.locationId, filters.locationId));
      if (from) conditions.push(gte(retailPosSales.createdAt, from));
      if (to) conditions.push(lte(retailPosSales.createdAt, to));
      if (filters.receipt) {
        const id = receiptId(filters.receipt);
        if (!id) return res.status(400).json({ message: "Invalid receipt number" });
        conditions.push(eq(retailPosSales.id, id));
      }
      if (filters.barcode || filters.search) {
        const matchConditions = [
          eq(retailPosSaleItems.companyId, companyId),
          eq(retailPosSaleItems.saleId, retailPosSales.id),
        ];
        if (filters.barcode) matchConditions.push(eq(retailProductVariants.barcode, filters.barcode));
        if (filters.search) {
          matchConditions.push(or(
            punctuationInsensitiveSearch(retailProducts.name, filters.search),
            punctuationInsensitiveSearch(retailProducts.code, filters.search),
            punctuationInsensitiveSearch(retailProductVariants.sku, filters.search),
            punctuationInsensitiveSearch(retailProductVariants.barcode, filters.search),
            punctuationInsensitiveSearch(retailProductVariants.color, filters.search),
            punctuationInsensitiveSearch(retailProductVariants.size, filters.search),
            punctuationInsensitiveSearch(retailBrands.name, filters.search),
          )!);
        }
        conditions.push(exists(
          db.select({ saleId: retailPosSaleItems.saleId })
            .from(retailPosSaleItems)
            .innerJoin(retailProductVariants, eq(retailProductVariants.id, retailPosSaleItems.variantId))
            .innerJoin(retailProducts, eq(retailProducts.id, retailProductVariants.productId))
            .leftJoin(retailBrands, eq(retailBrands.id, retailProducts.brandId))
            .where(and(...matchConditions))
        ));
      }

      const rows: Array<Record<string, unknown>> = [];
      let beforeId: number | null = null;
      for (;;) {
        const pageConditions = beforeId === null ? conditions : [...conditions, lt(retailPosSales.id, beforeId)];
        const batch = await db.select({
          id: retailPosSales.id,
          createdAt: retailPosSales.createdAt,
          locationId: retailPosSales.locationId,
          customerName: retailPosSales.customerName,
          status: retailPosSales.status,
          listSubtotal: retailPosSales.listSubtotal,
          discountTotal: retailPosSales.discountTotal,
          subtotal: retailPosSales.subtotal,
          taxAmount: retailPosSales.taxAmount,
          totalAmount: retailPosSales.totalAmount,
        })
          .from(retailPosSales)
          .where(and(...pageConditions))
          .orderBy(desc(retailPosSales.id))
          .limit(PAGE_SIZE);
        for (const sale of batch) {
          rows.push({
            receipt: sale.id,
            date: sale.createdAt.toISOString(),
            location: sale.locationId,
            customer: sale.customerName,
            status: sale.status,
            listSubtotal: sale.listSubtotal,
            discount: sale.discountTotal,
            subtotal: sale.subtotal,
            tax: sale.taxAmount,
            total: sale.totalAmount,
          });
        }
        if (rows.length > MAX_EXPORT_ROWS) {
          return res.status(413).json({
            message: "More than 10,000 sales match. Narrow the dates or filters before exporting; no partial file was created.",
          });
        }
        if (batch.length < PAGE_SIZE) break;
        beforeId = batch[batch.length - 1].id;
      }

      const csv = toCsv(rows, [
        { key: "receipt", label: "Receipt #" },
        { key: "date", label: "Date (UTC)" },
        { key: "location", label: "Location ID" },
        { key: "customer", label: "Customer" },
        { key: "status", label: "Status" },
        { key: "listSubtotal", label: "List subtotal" },
        { key: "discount", label: "Discount" },
        { key: "subtotal", label: "Subtotal" },
        { key: "tax", label: "Tax" },
        { key: "total", label: "Total paid" },
      ]);
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", 'attachment; filename="retail-sales-history.csv"');
      return res.send(csv);
    } catch (error) {
      return res.status(400).json({ message: getErrorMessage(error) });
    }
  });
}
