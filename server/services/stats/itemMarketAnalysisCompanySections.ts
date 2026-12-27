import { pool } from "../../db";
import { getItemMarketAnalysis } from "../reports/itemMarketAnalysisService";

export type ItemMarketCompany = { id: number; code: string; name: string; companyType: string };

export type ItemMarketSection = {
  company: ItemMarketCompany;
  analysis: Awaited<ReturnType<typeof getItemMarketAnalysis>>;
};

async function loadItemMarketCompanies(companyIds: number[]) {
  const companyResult = await pool.query(
    `SELECT id, code, name, COALESCE(company_type, 'erp') AS company_type
         FROM companies
         WHERE id = ANY($1::int[]) AND active = true`,
    [companyIds]
  );
  return new Map<number, ItemMarketCompany>(
    companyResult.rows.map((row) => [
      Number(row.id),
      {
        id: Number(row.id),
        code: String(row.code || ""),
        name: String(row.name || ""),
        companyType: String(row.company_type || "erp"),
      },
    ])
  );
}

/** The active ERP companies being compared, in request order, or the refusal for the selection. */
export async function selectItemMarketCompanies(
  companyIds: number[]
): Promise<{ status: 403 | 404; message: string } | { selectedCompanies: ItemMarketCompany[] }> {
  const companiesById = await loadItemMarketCompanies(companyIds);

  if (companiesById.size !== companyIds.length) {
    return { status: 404, message: "One or more selected companies could not be found" };
  }

  const selectedCompanies: ItemMarketCompany[] = [];
  for (const id of companyIds) {
    const company = companiesById.get(id);
    if (!company) return { status: 404, message: "One or more selected companies could not be found" };
    selectedCompanies.push(company);
  }
  if (selectedCompanies.some((company) => company.companyType !== "erp")) {
    return { status: 403, message: "Item Market Analysis can only compare ERP companies" };
  }
  return { selectedCompanies };
}

export function listItemMarketStockGroups(companyIds: number[]) {
  return pool.query<{ name: string }>(
    `SELECT DISTINCT BTRIM(sg.name) AS name
               FROM stock_groups sg
               WHERE sg.company_id = ANY($1::int[])
                 AND sg.deleted_at IS NULL
                 AND COALESCE(sg.active, true) = true
                 AND EXISTS (
                   SELECT 1
                   FROM stock_items si
                   WHERE si.company_id = sg.company_id
                     AND si.stock_group_id = sg.id
                     AND si.deleted_at IS NULL
                 )
               ORDER BY BTRIM(sg.name)`,
    [companyIds]
  );
}

/** Company-tagged rows plus the overall, per-company and Sales Report totals. */
export function summarizeItemMarketSections(sections: ItemMarketSection[]) {
  const rows = sections.flatMap(({ company, analysis }) =>
    analysis.rows.map((row) => ({
      ...row,
      companyId: company.id,
      companyCode: company.code,
      companyName: company.name,
    }))
  );

  const totals = rows.reduce(
    (acc, row) => ({
      importedQty: acc.importedQty + row.importedQty,
      soldQty: acc.soldQty + row.soldQty,
      revenue: acc.revenue + row.revenue,
      profit: acc.profit + row.profit,
    }),
    { importedQty: 0, soldQty: 0, revenue: 0, profit: 0 }
  );

  const companySummaries = sections.map(({ company, analysis }) => ({
    companyId: company.id,
    companyCode: company.code,
    companyName: company.name,
    ...analysis.summary,
  }));

  const salesReportTotals = sections.reduce(
    (acc, { analysis }) => ({
      soldQty: acc.soldQty + analysis.salesReportTotals.soldQty,
      revenue: acc.revenue + analysis.salesReportTotals.revenue,
      profit: acc.profit + analysis.salesReportTotals.profit,
    }),
    { soldQty: 0, revenue: 0, profit: 0 }
  );

  const itemCount = new Set(
    rows.map((row) => row.code.trim().toLocaleUpperCase() || `ID:${row.companyId}:${row.stockItemId}`)
  ).size;

  return { rows, totals, companySummaries, salesReportTotals, itemCount };
}
