// Extracted from ./sourceCatalog.ts
import type {
  ReportColumnType,
  ReportSourceColumn,
  ReportSourceDescriptor,
  ReportSourceId,
} from "@shared/reportBuilder/dataSources";

export type Field = ReportSourceColumn & { expression: string };
export interface RecordSource {
  descriptor: ReportSourceDescriptor;
  fromSql: string;
  company: string;
  id: string;
  predicate?: string;
  dateExpression?: string;
  fields: readonly Field[];
}

// All expressions below are server-authored constants, never user input.
export const f = (key: string, expression: string, type: ReportColumnType = "text", nullable = true): Field => ({
  key,
  expression,
  type,
  nullable,
});
const idFields = [f("companyId", "t.company_id", "integer", false), f("recordId", "t.id", "integer", false)];
export const money = (key: string, expression: string) => f(key, expression + "::text", "decimal");
export const date = (key: string, expression: string) => f(key, expression + "::text", "date");
export const stamp = (key: string, expression: string) => f(key, expression + "::text", "timestamp");
export interface RecordSourceDetails {
  notes: string;
  predicate?: string;
  dateExpression?: string;
  basis?: ReportSourceDescriptor["basis"];
}
export function source(
  id: ReportSourceId,
  label: string,
  fromSql: string,
  fields: Field[],
  details: RecordSourceDetails
): RecordSource {
  const all = [...idFields, ...fields];
  return {
    descriptor: {
      id,
      label,
      basis: details.basis ?? "current-state",
      columns: all.map(({ key, type, nullable }) => ({ key, type, nullable })),
      notes: details.notes,
    },
    fromSql,
    company: "t.company_id",
    id: "t.id",
    fields: all,
    predicate: details.predicate,
    dateExpression: details.dateExpression,
  };
}
