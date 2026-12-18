import type { Request } from "express";
import { pool } from "../../db";
import { authorizedWholeCompanyAnalyticsIds } from "../../services/security/filterReportReadAccess";
import { storage } from "../../storage";
import { type CompanyOption, type SummaryGroup } from "./salesReportBandwidthRoutesHelpers";
export function buildSummaryTotals(groups: SummaryGroup[]) {
  return groups.reduce(
    (totals, group) => {
      totals.itemCount += group.itemCount;
      totals.totalQty += group.totalQty;
      totals.totalSales += group.totalSales;
      totals.totalCost += group.totalCost;
      totals.totalConfiguredCost += group.totalConfiguredCost;
      totals.costProfit += group.costProfit;
      totals.configuredProfit += group.configuredProfit;
      return totals;
    },
    {
      itemCount: 0,
      totalQty: 0,
      totalSales: 0,
      totalCost: 0,
      totalConfiguredCost: 0,
      costProfit: 0,
      configuredProfit: 0,
    }
  );
}

export async function getAccessibleCompanies(req: Request): Promise<CompanyOption[]> {
  const accessibleIds = await authorizedWholeCompanyAnalyticsIds(req, true);
  if (accessibleIds.length === 0) return [];
  const accessibleSet = new Set(accessibleIds);
  const companies = await storage.getAllCompanies();
  return companies
    .filter((company) => accessibleSet.has(company.id))
    .map((company) => ({ id: company.id, code: company.code, name: company.name }))
    .sort((a, b) => a.code.localeCompare(b.code));
}

export function filterCompaniesByCodes(companies: CompanyOption[], value: unknown): CompanyOption[] {
  if (typeof value !== "string" || !value.trim()) return companies;
  const codes = new Set(
    value
      .split(",")
      .map((code) => code.trim())
      .filter(Boolean)
  );
  return companies.filter((company) => codes.has(company.code));
}

export function exactComparisonCodes(value: unknown): string[] | null {
  if (typeof value !== "string") return null;
  const raw = value
    .split(",")
    .map((code) => code.trim())
    .filter(Boolean);
  const canonical = [...new Set(raw)].sort((a, b) => a.localeCompare(b));
  return canonical.length >= 2 && canonical.length === raw.length ? canonical : null;
}

export function exactComparisonDate(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  return Number.isNaN(Date.parse(`${value}T00:00:00.000Z`)) ? null : value;
}

export async function buildComparisonRows(companies: CompanyOption[], req: Request) {
  if (companies.length === 0) return [];
  const values: unknown[] = [];
  const bind = (value: unknown): string => {
    values.push(value);
    return `$${values.length}`;
  };
  const conditions = [
    `v.company_id = ANY(${bind(companies.map((company) => company.id))}::int[])`,
    `v.optional = FALSE`,
    `v.deleted_at IS NULL`,
  ];
  if (typeof req.query.startDate === "string" && req.query.startDate) {
    conditions.push(`v.voucher_date >= ${bind(req.query.startDate)}::date`);
  }
  if (typeof req.query.endDate === "string" && req.query.endDate) {
    conditions.push(`v.voucher_date <= ${bind(req.query.endDate)}::date`);
  }

  const result = await pool.query(
    `
      SELECT
        v.company_id AS "companyId",
        MIN(sales.stock_item_id)::int AS "stockItemId",
        COALESCE(si.code, '') AS "stockItemCode",
        COALESCE(si.name, '') AS "stockItemName",
        COALESCE(sg.name, '') AS "stockGroupName",
        COALESCE(SUM(COALESCE(sales.quantity, 0)::numeric), 0)::text AS quantity,
        COALESCE(SUM(COALESCE(sales.total_sales, 0)::numeric), 0)::text AS "totalSales",
        COALESCE(SUM(COALESCE(sales.total_sales, 0)::numeric - COALESCE(sales.total_cost, 0)::numeric), 0)::text AS "costProfit"
      FROM sales_items sales
      INNER JOIN vouchers v ON sales.voucher_id = v.id
      INNER JOIN stock_items si ON sales.stock_item_id = si.id
      LEFT JOIN stock_groups sg ON si.stock_group_id = sg.id
      WHERE ${conditions.join(" AND ")}
      GROUP BY v.company_id, si.code, si.name, sg.name
      ORDER BY si.name ASC, si.code ASC, v.company_id ASC
    `,
    values
  );

  const byId = new Map(companies.map((company) => [company.id, company]));
  return result.rows.map((row: Record<string, unknown>) => {
    const company = byId.get(Number(row.companyId));
    return {
      stockItemId: Number(row.stockItemId || 0),
      stockItemCode: String(row.stockItemCode || ""),
      stockItemName: String(row.stockItemName || ""),
      stockGroupName: row.stockGroupName ? String(row.stockGroupName) : null,
      quantity: String(row.quantity || "0"),
      totalSales: String(row.totalSales || "0"),
      costProfit: String(row.costProfit || "0"),
      companyId: Number(row.companyId),
      companyCode: company?.code || "",
      companyName: company?.name || "Unknown",
    };
  });
}

export const invalidComparisonMessage = "Exact comparison requires two or more unique companies and valid dates";
