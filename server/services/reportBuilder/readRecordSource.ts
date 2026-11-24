import { sql } from "drizzle-orm";
import type { DatabaseOrTransaction } from "../../db";
import { ReportSourceError, type ReportSourceRequest, type ReportSourceRow } from "@shared/reportBuilder/dataSources";
import { sourceProjection, type RecordSource } from "./sourceCatalog";

export async function readRecordSource(
  executor: DatabaseOrTransaction, source: RecordSource, request: ReportSourceRequest, companyId: number, remaining: number
): Promise<ReportSourceRow[]> {
  const conditions = [sql`${sql.raw(source.company)} = ${companyId}`];
  if (source.predicate) conditions.push(sql.raw(source.predicate));
  if (request.recordIds) conditions.push(sql`${sql.raw(source.id)} IN (${sql.join(
    request.recordIds.map((id) => sql`${id}`), sql`, `
  )})`);
  if (source.dateExpression && request.asOf) {
    conditions.push(sql`${sql.raw(source.dateExpression)} <= ${request.asOf}::date`);
    if (request.from) conditions.push(sql`${sql.raw(source.dateExpression)} >= ${request.from}::date`);
  }
  const result = await executor.execute<ReportSourceRow>(sql`
    SELECT ${sourceProjection(source)} FROM ${sql.raw(source.fromSql)}
    WHERE ${sql.join(conditions, sql` AND `)}
    ORDER BY ${sql.raw(source.id)} ASC LIMIT ${remaining + 1}
  `);
  if (result.rows.length > remaining) throw new ReportSourceError("SOURCE_LIMIT", "Source exceeds report row budget");
  if (request.recordIds && request.recordIds.some((id) => !result.rows.some((row) => row.recordId === id))) {
    throw new ReportSourceError("MISSING_RECORD", "Required source record unavailable");
  }
  return result.rows;
}
