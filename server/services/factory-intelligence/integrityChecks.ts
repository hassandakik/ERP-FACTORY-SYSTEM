/**
 * Factory data checks. Each one only reads, and lists the exact rows behind its count: nothing is
 * repaired, hidden or balanced here.
 */
import { sql } from "drizzle-orm";
import type { ReportRow } from "@shared/factoryIntelligence/report";
import { db } from "../../db";
import { resultRows } from "../../lib/queryResult";
import type { ReportContext } from "./reportContext";
import { type IntegrityCheck, visibleChecks } from "./integrityCatalog";

type CheckRow = Record<"reference" | "item" | "day" | "batch" | "kg" | "who" | "detail", string | null>;

/** Counts of every check, three at a time. */
export async function countChecks(context: ReportContext): Promise<Map<string, number>> {
  const checks = visibleChecks(context);
  const counts = new Map<string, number>();
  for (let index = 0; index < checks.length; index += 3) {
    await Promise.all(
      checks.slice(index, index + 3).map(async (check) => {
        const rows = resultRows<{ count: string }>(
          await db.execute(sql`SELECT COUNT(*) AS count FROM (${check.rows(context)}) found`)
        );
        counts.set(check.id, Number(rows[0]?.count ?? 0));
      })
    );
  }
  return counts;
}

export async function loadCheckRows(
  context: ReportContext,
  check: IntegrityCheck,
  page: { limit: number; offset: number }
) {
  const rows = resultRows<CheckRow & { total: string }>(
    await db.execute(sql`SELECT found.*, COUNT(*) OVER () AS total FROM (${check.rows(context)}) found
      ORDER BY day DESC NULLS LAST, reference LIMIT ${page.limit} OFFSET ${page.offset}`)
  );
  return {
    total: Number(rows[0]?.total ?? 0),
    rows: rows.map(({ total: _total, kg, ...row }): ReportRow => ({
      ...row,
      kg: kg === null ? null : Number(kg),
      cause: check.cause,
      action: check.action,
      link: check.link,
    })),
  };
}
