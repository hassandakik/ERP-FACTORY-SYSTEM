import { pool } from "../../db";
import { runWithPinnedDbClient } from "../../lib/pinnedDbClient";
import { createTenantDatabaseScope, runWithDatabaseScopeRuntimeContext } from "../security/databaseScopeRuntimeContext";
type CompanyOption = { id: number; code: string; name: string };
type DateFilter = { startDate?: unknown; endDate?: unknown };
export async function buildComparisonRows(companies: CompanyOption[], query: DateFilter) {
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
  if (typeof query.startDate === "string" && query.startDate) {
    conditions.push(`v.voucher_date >= ${bind(query.startDate)}::date`);
  }
  if (typeof query.endDate === "string" && query.endDate) {
    conditions.push(`v.voucher_date <= ${bind(query.endDate)}::date`);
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

export async function exactSalesComparison(
  selected: CompanyOption[],
  activeCompanyId: number,
  authorizedIds: number[],
  query: DateFilter
) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const rows = await runWithPinnedDbClient(client, () =>
      runWithDatabaseScopeRuntimeContext(
        createTenantDatabaseScope(activeCompanyId, authorizedIds, "authorized-companies"),
        () => buildComparisonRows(selected, query)
      )
    );
    await client.query("COMMIT");
    return rows;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
