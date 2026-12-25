/** Complete, company-scoped Retail sale-history export. Never export a capped search result. */
import { contentDisposition } from "../../lib/contentDisposition";
import { requireRetailLocationScope } from "./retailLocationAccess";
import type { Express } from "express";
import type { z } from "zod";
import { and, eq, exists, gte, inArray, lte, or, type SQL } from "drizzle-orm";
import {
  retailSalesHistoryHeaderContract,
  type RetailSalesHistoryHeaders,
} from "@shared/retailSalesHistoryHeaderFilters";
import { historyHeaderPredicate, historyHeaderOrder, validHistoryTimeZone } from "./retailSalesHistoryHeaderQuery";
import {
  retailBrands,
  retailPosSaleItems,
  retailPosSales,
  retailProductVariants,
  retailProducts,
} from "@shared/schema";
import { requireAuth } from "../../auth";
import { db } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import { punctuationInsensitiveSearch } from "../../lib/searchNormalization";
import { toCsv } from "../../services/retail/retailVariantReports";
import { ensureCompanyLocation, requireRetailCompany } from "./retailPosContext";
import {
  normalizeRetailReceiptNumber,
  parseRetailSaleSearchDate,
  retailSaleFilterSchema,
} from "./retailSaleSearchParsing";
import { defined } from "@shared/defined";

const MAX_EXPORT_ROWS = 10_000;
const TOO_MANY_ROWS =
  "More than 10,000 sales match. Narrow the dates or filters before exporting; no partial file was created.";

const CSV_COLUMNS = [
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
];

type RetailSaleFilters = z.infer<typeof retailSaleFilterSchema>;
type ConditionsResult = { conditions: SQL[] } | { error: string };

/** EXISTS over the sale's items, for the barcode and free-text filters. */
function itemMatchCondition(companyId: number, filters: RetailSaleFilters): SQL | null {
  if (!filters.barcode && !filters.search) return null;
  const matchConditions = [
    eq(retailPosSaleItems.companyId, companyId),
    eq(retailPosSaleItems.saleId, retailPosSales.id),
  ];
  if (filters.barcode) matchConditions.push(eq(retailProductVariants.barcode, filters.barcode));
  const search = filters.search;
  if (search) {
    const columns = [
      retailProducts.name,
      retailProducts.code,
      retailProductVariants.sku,
      retailProductVariants.barcode,
      retailProductVariants.color,
      retailProductVariants.size,
      retailBrands.name,
    ];
    matchConditions.push(
      defined(or(...columns.map((column) => punctuationInsensitiveSearch(column, search))), "search filter")
    );
  }
  return exists(
    db
      .select({ saleId: retailPosSaleItems.saleId })
      .from(retailPosSaleItems)
      .innerJoin(retailProductVariants, eq(retailProductVariants.id, retailPosSaleItems.variantId))
      .innerJoin(retailProducts, eq(retailProducts.id, retailProductVariants.productId))
      .leftJoin(retailBrands, eq(retailBrands.id, retailProducts.brandId))
      .where(and(...matchConditions))
  );
}

/** The sale-date window, or null when either bound is invalid or they are reversed. */
function dateConditions(filters: RetailSaleFilters): SQL[] | null {
  const from = parseRetailSaleSearchDate(filters.dateFrom, false);
  const to = parseRetailSaleSearchDate(filters.dateTo, true);
  if ((filters.dateFrom && !from) || (filters.dateTo && !to) || (from && to && from > to)) return null;
  const conditions: SQL[] = [];
  if (from) conditions.push(gte(retailPosSales.createdAt, from));
  if (to) conditions.push(lte(retailPosSales.createdAt, to));
  return conditions;
}

/** The same company-scoped filters as the interactive search, without its hit caps. */
function exportConditions(companyId: number, filters: RetailSaleFilters): ConditionsResult {
  const dates = dateConditions(filters);
  if (!dates) return { error: "Invalid retail sale export date range" };
  const conditions = [eq(retailPosSales.companyId, companyId), lte(retailPosSales.createdAt, new Date()), ...dates];
  if (filters.customerId) conditions.push(eq(retailPosSales.customerId, filters.customerId));
  if (filters.locationId) conditions.push(eq(retailPosSales.locationId, filters.locationId));
  if (filters.receipt) {
    const id = normalizeRetailReceiptNumber(filters.receipt);
    if (!id) return { error: "Invalid receipt number" };
    conditions.push(eq(retailPosSales.id, id));
  }
  const itemMatch = itemMatchCondition(companyId, filters);
  if (itemMatch) conditions.push(itemMatch);
  return { conditions };
}

/** One bounded, consistently ordered query. Refuse a partial workbook at the existing export cap. */
async function loadExportRows(
  conditions: SQL[],
  headers: RetailSalesHistoryHeaders,
  timeZone: string
): Promise<Array<Record<string, unknown>> | null> {
  const rows = await db
    .select({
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
    .where(and(...conditions, historyHeaderPredicate(headers, timeZone)))
    .orderBy(...historyHeaderOrder(headers, timeZone))
    .limit(MAX_EXPORT_ROWS + 1);
  if (rows.length > MAX_EXPORT_ROWS) return null;
  return rows.map((sale) => ({
    receipt: sale.id,
    date: sale.createdAt.toISOString(),
    location: sale.locationId,
    customer: sale.customerName || "Walk-in",
    status: sale.status,
    listSubtotal: sale.listSubtotal,
    discount: sale.discountTotal,
    subtotal: sale.subtotal,
    tax: sale.taxAmount,
    total: sale.totalAmount,
  }));
}

export function registerRetailSalesHistoryExport(app: Express): void {
  app.get("/api/pos/retail/sales/export.csv", requireAuth, async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      const filters = retailSaleFilterSchema.parse(req.query);
      const scope = await requireRetailLocationScope(req, res, companyId, filters.locationId);
      if (!scope) return;
      if (filters.locationId) await ensureCompanyLocation(companyId, filters.locationId);
      const built = exportConditions(companyId, filters);
      if ("error" in built) return res.status(400).json({ message: built.error });
      if (scope.locations) built.conditions.push(inArray(retailPosSales.locationId, scope.locations));
      const headers = retailSalesHistoryHeaderContract.parse(req.query.headerFilters);
      if (!headers) return res.status(400).json({ message: "Invalid column filters" });
      const timeZone = validHistoryTimeZone(req.query.timeZone);
      if (!timeZone) return res.status(400).json({ message: "Invalid time zone" });
      const rows = await loadExportRows(built.conditions, headers, timeZone);
      if (!rows) return res.status(413).json({ message: TOO_MANY_ROWS });
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", contentDisposition("retail-sales-history.csv"));
      return res.send(toCsv(rows, CSV_COLUMNS));
    } catch (error) {
      return res.status(400).json({ message: getErrorMessage(error) });
    }
  });
}
