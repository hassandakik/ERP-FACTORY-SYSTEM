import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Express, Request, Response } from "express";
import { and, eq } from "drizzle-orm";
import { companies, locations } from "@shared/schema";
import { requireAuth, requireNonPOS } from "../auth";
import { db } from "../db";
import { requireRetailLocationScope } from "./pos/retailLocationAccess";
import { getErrorMessage } from "../lib/httpHandlers";
import { getRetailDashboard, runRetailAudit } from "../services/retail/retail/retailReporting";
import {
  getRetailStockReport,
  getRetailStockReportFacet,
  getRetailVariantSalesReport,
  getRetailVariantSalesReportFacet,
  toCsv,
  type RetailVariantReportFilters,
} from "../services/retail/retailVariantReports";
import { retailSalesReportContract, retailStockReportContract } from "@shared/retailVariantReportHeaders";
import { parseFacetRequest } from "../lib/columnHeaderSql";
import type { ColumnHeaderFilters } from "@shared/columnHeaderFilters";
import { validHistoryTimeZone } from "./pos/retailSalesHistoryHeaderQuery";

type VariantContract<Field extends string> = {
  parse: (value: unknown) => ColumnHeaderFilters<Field> | null;
  isField: (value: unknown) => value is Field;
};

/**
 * Header rules, facet request and browser time zone of a variant report call.
 * CSV keeps exporting the unruled report, as it did before header rules existed.
 */
function variantHeaderRequest<Field extends string>(req: Request, contract: VariantContract<Field>) {
  const query = req.query as Record<string, unknown>;
  const headers = contract.parse(query.headerFilters);
  const facet = parseFacetRequest(query, contract.isField);
  const timeZone = validHistoryTimeZone(query.timeZone);
  if (!headers || facet === "invalid" || !timeZone) return null;
  if (query.format === "csv") return { timeZone };
  return { headers, facet: facet ?? undefined, timeZone };
}

const STOCK_REPORT_COLUMNS = [
  { key: "brand", label: "Brand" },
  { key: "style", label: "Style" },
  { key: "category", label: "Category" },
  { key: "color", label: "Color" },
  { key: "size", label: "Size" },
  { key: "barcode", label: "Barcode" },
  { key: "sku", label: "SKU" },
  { key: "quantity", label: "Quantity" },
  { key: "locations", label: "Locations" },
  { key: "lowStockThreshold", label: "Low stock at" },
  { key: "cost", label: "Cost" },
  { key: "sellingPrice", label: "Selling price" },
  { key: "stockValue", label: "Stock value" },
  { key: "lastSaleAt", label: "Last sale" },
];

const SALES_REPORT_COLUMNS = [
  { key: "brand", label: "Brand" },
  { key: "style", label: "Style" },
  { key: "color", label: "Color" },
  { key: "size", label: "Size" },
  { key: "barcode", label: "Barcode" },
  { key: "sku", label: "SKU" },
  { key: "soldQuantity", label: "Sold" },
  { key: "returnedQuantity", label: "Returned" },
  { key: "netQuantity", label: "Net quantity" },
  { key: "netRevenue", label: "Net revenue" },
  { key: "netCost", label: "Cost of goods" },
  { key: "profit", label: "Profit" },
];

function variantReportFilters(req: Request, companyId: number): RetailVariantReportFilters {
  const status = String(req.query.status ?? "all");
  const now = new Date();
  return {
    companyId,
    brandId: parseOptionalPositiveInteger(req.query.brandId),
    search: typeof req.query.search === "string" ? req.query.search.slice(0, 200) : undefined,
    color: typeof req.query.color === "string" && req.query.color ? req.query.color : undefined,
    size: typeof req.query.size === "string" && req.query.size ? req.query.size : undefined,
    locationId: parseOptionalPositiveInteger(req.query.locationId),
    status: (["all", "in", "low", "out", "slow"] as const).includes(status as "all")
      ? (status as RetailVariantReportFilters["status"])
      : "all",
    slowMovingDays: parseOptionalPositiveInteger(req.query.slowMovingDays),
    from: parseDate(req.query.from, new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)),
    to: parseDate(req.query.to, now),
  };
}

function sendCsv(res: Response, name: string, csv: string) {
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${name}-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send(csv);
}

function parseDate(value: unknown, fallback: Date): Date {
  if (typeof value !== "string" || !value.trim()) return fallback;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

function parseOptionalPositiveInteger(value: unknown): number | undefined {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}

async function requireRetailCompany(req: Request, res: Response): Promise<number | null> {
  const companyId = Number(req.session.currentCompanyId);
  if (!Number.isInteger(companyId) || companyId <= 0) {
    res.status(400).json({ message: "No company selected" });
    return null;
  }

  const [company] = await db
    .select({ companyType: companies.companyType })
    .from(companies)
    .where(eq(companies.id, companyId))
    .limit(1);

  if (!company || company.companyType !== "retail") {
    res.status(403).json({ message: "Retail reporting is only available for Retail / Variant Inventory companies" });
    return null;
  }
  return companyId;
}

async function validateLocation(companyId: number, locationId?: number): Promise<void> {
  if (!locationId) return;
  const [location] = await db
    .select({ id: locations.id })
    .from(locations)
    .where(and(eq(locations.id, locationId), eq(locations.companyId, companyId), eq(locations.active, true)))
    .limit(1);
  if (!location) throw new Error("Retail report location is not active or does not belong to the selected company");
}

async function reportLocation(req: Request, res: Response, companyId: number, companyWide = false) {
  const requested = parseOptionalPositiveInteger(req.query.locationId);
  const scope = await requireRetailLocationScope(req, res, companyId, requested);
  if (!scope) return null;
  if (hasRolePermission(scope.role, "pos.terminal") || (companyWide && scope.locations)) {
    res.status(403).json({ message: "This report requires company-wide Retail access." });
    return null;
  }
  return { locationId: scope.locations?.[0] ?? requested };
}

/** Stock by Variant: JSON rows, one header facet page, or the toolbar-scoped CSV. */
async function sendStockReport(req: Request, res: Response) {
  try {
    const companyId = await requireRetailCompany(req, res);
    if (!companyId) return;
    const scope = await reportLocation(req, res, companyId);
    if (!scope) return;
    const filters = { ...variantReportFilters(req, companyId), locationId: scope.locationId };
    const headerRequest = variantHeaderRequest(req, retailStockReportContract);
    if (!headerRequest) return res.status(400).json({ code: "INVALID_COLUMN_FILTERS" });
    await validateLocation(companyId, filters.locationId);
    const { facet } = headerRequest;
    if (facet) return res.json(await getRetailStockReportFacet(filters, { ...headerRequest, facet }));
    const rows = await getRetailStockReport(filters, headerRequest);
    if (req.query.format === "csv") return sendCsv(res, "retail-stock", toCsv(rows, STOCK_REPORT_COLUMNS));
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: getErrorMessage(error) });
  }
}

/** Sales by Variant: JSON rows, one header facet page, or the toolbar-scoped CSV. */
async function sendVariantSalesReport(req: Request, res: Response) {
  try {
    const companyId = await requireRetailCompany(req, res);
    if (!companyId) return;
    const scope = await reportLocation(req, res, companyId);
    if (!scope) return;
    const filters = { ...variantReportFilters(req, companyId), locationId: scope.locationId };
    if (filters.from && filters.to && filters.from >= filters.to) {
      return res.status(400).json({ message: "Report start date must be before end date" });
    }
    const headerRequest = variantHeaderRequest(req, retailSalesReportContract);
    if (!headerRequest) return res.status(400).json({ code: "INVALID_COLUMN_FILTERS" });
    await validateLocation(companyId, filters.locationId);
    const { facet } = headerRequest;
    if (facet) return res.json(await getRetailVariantSalesReportFacet(filters, { ...headerRequest, facet }));
    const rows = await getRetailVariantSalesReport(filters, headerRequest);
    if (req.query.format === "csv") return sendCsv(res, "retail-variant-sales", toCsv(rows, SALES_REPORT_COLUMNS));
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: getErrorMessage(error) });
  }
}

export function registerRetailReportingRoutes(app: Express): void {
  app.get("/api/retail/reporting/dashboard", requireAuth, requireNonPOS, async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;

      const now = new Date();
      const defaultFrom = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      const from = parseDate(req.query.from, defaultFrom);
      const to = parseDate(req.query.to, now);
      const scope = await reportLocation(req, res, companyId);
      if (!scope) return;
      const { locationId } = scope;
      const slowMovingDays = parseOptionalPositiveInteger(req.query.slowMovingDays) ?? 60;
      const limit = Math.min(parseOptionalPositiveInteger(req.query.limit) ?? 10, 50);

      if (from >= to) return res.status(400).json({ message: "Report start date must be before end date" });
      await validateLocation(companyId, locationId);

      res.json(await getRetailDashboard({ companyId, from, to, locationId, slowMovingDays, limit }));
    } catch (error) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  app.get("/api/retail/reporting/stock", requireAuth, requireNonPOS, sendStockReport);
  app.get("/api/retail/reporting/variant-sales", requireAuth, requireNonPOS, sendVariantSalesReport);

  app.get("/api/retail/reporting/audit", requireAuth, requireNonPOS, async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      if (!(await reportLocation(req, res, companyId, true))) return;
      res.json(await runRetailAudit(companyId));
    } catch (error) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  app.get("/api/retail/reporting/readiness", requireAuth, requireNonPOS, async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      if (!(await reportLocation(req, res, companyId, true))) return;
      const audit = await runRetailAudit(companyId);
      sendRetailReadiness(res, audit);
    } catch (error) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}

function sendRetailReadiness(res: Response, audit: Awaited<ReturnType<typeof runRetailAudit>>) {
  res.status(audit.ready ? 200 : 409).json({
    ready: audit.ready,
    blockingErrors: audit.errors,
    warnings: audit.warnings,
    checks: {
      posToStock: !audit.issues.some((issue) => issue.code === "duplicate_pos_deductions"),
      returnsToStock: !audit.issues.some((issue) => issue.code === "return_stock_restoration"),
      transferConservation: !audit.issues.some((issue) => issue.code === "transfer_conservation"),
      inventoryToMovementHistory: !audit.issues.some(
        (issue) => issue.code === "incorrect_inventory_totals" || issue.code === "movement_chain_break"
      ),
      variantIntegrity: !audit.issues.some(
        (issue) => issue.code === "duplicate_barcodes" || issue.code === "orphan_variants"
      ),
    },
  });
}
