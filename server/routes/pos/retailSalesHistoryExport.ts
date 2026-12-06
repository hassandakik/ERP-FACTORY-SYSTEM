/** Complete, company-scoped Retail sale-history export. Never export a capped search result. */
import { requireRetailLocationScope } from "./retailLocationAccess";
import type { Express } from "express";
import type { z } from "zod";
import { and, desc, eq, exists, gte, inArray, lt, lte, or, type SQL } from "drizzle-orm";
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

const PAGE_SIZE = 250;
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
    matchConditions.push(or(...columns.map((column) => punctuationInsensitiveSearch(column, search)))!);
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

function loadSalesPage(conditions: SQL[], beforeId: number | null) {
  const pageConditions: SQL[] = beforeId === null ? conditions : [...conditions, lt(retailPosSales.id, beforeId)];
  return db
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
    .where(and(...pageConditions))
    .orderBy(desc(retailPosSales.id))
    .limit(PAGE_SIZE);
}

/** Every matching sale, newest first, in keyset pages; null when more than MAX_EXPORT_ROWS match. */
async function loadExportRows(conditions: SQL[]): Promise<Array<Record<string, unknown>> | null> {
  const rows: Array<Record<string, unknown>> = [];
  let beforeId: number | null = null;
  for (;;) {
    const batch = await loadSalesPage(conditions, beforeId);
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
    if (rows.length > MAX_EXPORT_ROWS) return null;
    if (batch.length < PAGE_SIZE) return rows;
    beforeId = batch[batch.length - 1].id;
  }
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
      const rows = await loadExportRows(built.conditions);
      if (!rows) return res.status(413).json({ message: TOO_MANY_ROWS });
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", 'attachment; filename="retail-sales-history.csv"');
      return res.send(toCsv(rows, CSV_COLUMNS));
    } catch (error) {
      return res.status(400).json({ message: getErrorMessage(error) });
    }
  });
}
