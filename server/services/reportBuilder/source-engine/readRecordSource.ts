import { sql } from "drizzle-orm";
import type { DatabaseOrTransaction } from "../../../db";
import { ReportSourceError, type ReportSourceRequest, type ReportSourceRow } from "@shared/reportBuilder/dataSources";
import { sourceProjection, type RecordSource } from "./sourceCatalog";

/** Row budget for one company read plus optional paging, cancellation and byte limits. */
export interface RecordPageBudget {
  remaining: number;
  pageSize?: number;
  checkpoint?: () => void;
  maxBytes?: number;
}

/** Adds serialized row sizes to the bytes already used; fails as soon as the limit is crossed. */
export function chargeRowBytes(rows: readonly ReportSourceRow[], usedBytes: number, maxBytes?: number): number {
  if (maxBytes === undefined) return usedBytes;
  let used = usedBytes;
  for (const row of rows) {
    used += Buffer.byteLength(JSON.stringify(row), "utf8");
    if (used > maxBytes) {
      throw new ReportSourceError("SOURCE_LIMIT", "Source exceeds remaining report byte budget");
    }
  }
  return used;
}

function resolvePageSize(budget: RecordPageBudget): number {
  const pageSize = budget.pageSize ?? Math.max(1, budget.remaining);
  if (
    !Number.isSafeInteger(pageSize) ||
    pageSize < 1 ||
    !Number.isSafeInteger(budget.remaining) ||
    budget.remaining < 0
  ) {
    throw new ReportSourceError("INVALID_REQUEST", "Invalid source pagination budget");
  }
  return pageSize;
}

// Validate the lookahead too, so a duplicate join at a page boundary
// cannot disappear when the next query advances its keyset cursor.
function assertKeysetPage(rows: readonly ReportSourceRow[], companyId: number, lastId: number): void {
  let previousId = lastId;
  for (const row of rows) {
    if (row.companyId !== companyId || !Number.isSafeInteger(row.recordId) || row.recordId <= previousId) {
      throw new ReportSourceError("SOURCE_CONTRACT", "Invalid or duplicate paginated source identity");
    }
    previousId = row.recordId;
  }
}

function assertRequestedRecordsFound(request: ReportSourceRequest, rows: readonly ReportSourceRow[]): void {
  if (!request.recordIds) return;
  const found = new Set(rows.map((row) => row.recordId));
  if (request.recordIds.some((id) => !found.has(id))) {
    throw new ReportSourceError("MISSING_RECORD", "Required source record unavailable");
  }
}

/** Keyset pages run on the same held transaction, not independently committed reads. */
export async function readRecordSource(
  executor: Pick<DatabaseOrTransaction, "execute">,
  source: RecordSource,
  request: ReportSourceRequest,
  companyId: number,
  budget: RecordPageBudget
): Promise<ReportSourceRow[]> {
  const conditions = [sql`${sql.raw(source.company)} = ${companyId}`];
  if (source.predicate) conditions.push(sql.raw(source.predicate));
  if (request.recordIds)
    conditions.push(
      sql`${sql.raw(source.id)} IN (${sql.join(
        request.recordIds.map((id) => sql`${id}`),
        sql`, `
      )})`
    );
  if (source.dateExpression && request.asOf) {
    conditions.push(sql`${sql.raw(source.dateExpression)} <= ${request.asOf}::date`);
    if (request.from) conditions.push(sql`${sql.raw(source.dateExpression)} >= ${request.from}::date`);
  }

  const rows: ReportSourceRow[] = [];
  const remaining = budget.remaining;
  const pageSize = resolvePageSize(budget);
  let lastId = 0;
  let rowBytes = 0;
  while (true) {
    budget.checkpoint?.();
    const take = Math.min(pageSize, remaining - rows.length);
    const result = await executor.execute<ReportSourceRow>(sql`
      SELECT ${sourceProjection(source)} FROM ${sql.raw(source.fromSql)}
      WHERE ${sql.join([...conditions, sql`${sql.raw(source.id)} > ${lastId}`], sql` AND `)}
      ORDER BY ${sql.raw(source.id)} ASC LIMIT ${take + 1}
    `);
    budget.checkpoint?.();
    if (result.rows.length > take && take === remaining - rows.length) {
      throw new ReportSourceError("SOURCE_LIMIT", "Source exceeds report row budget");
    }
    assertKeysetPage(result.rows, companyId, lastId);
    const page = result.rows.slice(0, take);
    rowBytes = chargeRowBytes(page, rowBytes, budget.maxBytes);
    rows.push(...page);
    if (result.rows.length <= take) break;
    lastId = page[page.length - 1].recordId;
  }
  assertRequestedRecordsFound(request, rows);
  return rows;
}
