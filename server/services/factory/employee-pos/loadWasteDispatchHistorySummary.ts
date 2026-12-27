import { db } from "../../../db";
import { sql, type SQL } from "drizzle-orm";
import { resultRows } from "../../../lib/queryResult";

interface LoadWasteDispatchHistorySummaryInput {
  companyId: number;
  dateConditions: SQL<unknown>;
  limit: number;
  offset: number;
  page: number;
}

export async function loadWasteDispatchHistorySummary({
  companyId,
  dateConditions,
  limit,
  offset,
  page,
}: LoadWasteDispatchHistorySummaryInput) {
  const [pageRaw, totalsRaw] = await Promise.all([
    db.execute(sql`
          SELECT
            id,
            dispatch_number AS "dispatchNumber",
            dispatch_date AS "dispatchDate",
            notes,
            COALESCE(total_bales, 0)::int AS "totalBales",
            COALESCE(total_weight_kg, 0)::float AS "totalWeightKg",
            COALESCE(total_cost_written_off, 0)::float AS "totalCostWrittenOff",
            created_by AS "createdBy",
            created_at AS "createdAt"
          FROM factory_bale_waste_dispatches
          WHERE company_id = ${companyId}
            ${dateConditions}
          ORDER BY id DESC
          LIMIT ${limit}
          OFFSET ${offset}
        `),
    db.execute(sql`
          SELECT
            COUNT(*)::int AS "total",
            COALESCE(SUM(total_bales), 0)::float AS "bales",
            COALESCE(SUM(total_weight_kg), 0)::float AS "weightKg",
            COALESCE(SUM(total_cost_written_off), 0)::float AS "amount"
          FROM factory_bale_waste_dispatches
          WHERE company_id = ${companyId}
            ${dateConditions}
        `),
  ]);

  const rows = (Array.isArray(pageRaw) ? pageRaw : resultRows(pageRaw)) as Record<string, unknown>[];
  const aggregateRows = (Array.isArray(totalsRaw) ? totalsRaw : resultRows(totalsRaw)) as Record<string, unknown>[];
  const aggregate = aggregateRows[0];
  const total = Number(aggregate?.total || 0);
  const resolveTotals = () => ({
    bales: Number(aggregate?.bales || 0),
    weightKg: Number(aggregate?.weightKg || 0),
    amount: Number(aggregate?.amount || 0),
  });
  return {
    items: rows.map((row) => ({
      ...row,
      id: Number(row.id),
      totalBales: Number(row.totalBales || 0),
      totalWeightKg: Number(row.totalWeightKg || 0),
      totalCostWrittenOff: Number(row.totalCostWrittenOff || 0),
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
    totals: resolveTotals(),
  };
}
