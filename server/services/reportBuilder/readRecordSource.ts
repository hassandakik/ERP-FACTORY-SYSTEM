import { sql } from "drizzle-orm";
import type { DatabaseOrTransaction } from "../../db";
import { ReportSourceError, type ReportSourceRequest, type ReportSourceRow } from "@shared/reportBuilder/dataSources";
import { sourceProjection, type RecordSource } from "./sourceCatalog";

interface PageOptions {
  pageSize?: number;
  checkpoint?: () => void;
  maxBytes?: number;
}

/** Keyset pages run on the same held transaction, not independently committed reads. */
export async function readRecordSource(
  executor: DatabaseOrTransaction,
  source: RecordSource,
  request: ReportSourceRequest,
  companyId: number,
  remaining: number,
  options: PageOptions = {}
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
  const pageSize = options.pageSize ?? Math.max(1, remaining);
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || !Number.isSafeInteger(remaining) || remaining < 0) {
    throw new ReportSourceError("INVALID_REQUEST", "Invalid source pagination budget");
  }
  let lastId = 0;
  let rowBytes = 0;
  while (true) {
    options.checkpoint?.();
    const take = Math.min(pageSize, remaining - rows.length);
    const result = await executor.execute<ReportSourceRow>(sql`
      SELECT ${sourceProjection(source)} FROM ${sql.raw(source.fromSql)}
      WHERE ${sql.join([...conditions, sql`${sql.raw(source.id)} > ${lastId}`], sql` AND `)}
      ORDER BY ${sql.raw(source.id)} ASC LIMIT ${take + 1}
    `);
    options.checkpoint?.();
    if (result.rows.length > take && take === remaining - rows.length) {
      throw new ReportSourceError("SOURCE_LIMIT", "Source exceeds report row budget");
    }
    // Validate the lookahead too, so a duplicate join at a page boundary
    // cannot disappear when the next query advances its keyset cursor.
    let previousId = lastId;
    for (const row of result.rows) {
      if (row.companyId !== companyId || !Number.isSafeInteger(row.recordId) || row.recordId <= previousId) {
        throw new ReportSourceError("SOURCE_CONTRACT", "Invalid or duplicate paginated source identity");
      }
      previousId = row.recordId;
    }
    const page = result.rows.slice(0, take);
    if (options.maxBytes !== undefined) {
      for (const row of page) {
        rowBytes += Buffer.byteLength(JSON.stringify(row), "utf8");
        if (rowBytes > options.maxBytes) {
          throw new ReportSourceError("SOURCE_LIMIT", "Source exceeds remaining report byte budget");
        }
      }
    }
    rows.push(...page);
    if (result.rows.length <= take) break;
    lastId = page[page.length - 1].recordId;
  }
  if (request.recordIds) {
    const found = new Set(rows.map((row) => row.recordId));
    if (request.recordIds.some((id) => !found.has(id))) {
      throw new ReportSourceError("MISSING_RECORD", "Required source record unavailable");
    }
  }
  return rows;
}
