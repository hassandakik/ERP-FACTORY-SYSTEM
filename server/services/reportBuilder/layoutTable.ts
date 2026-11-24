import Decimal from "decimal.js";
import { tableFieldIssues } from "@shared/reportBuilder/layoutFieldValidation";
import type { TemplateTable } from "@shared/reportBuilder/templateDefinition";
import type {
  ReportSourceResult,
  ReportSourceColumn,
  ReportSourceRow,
  ReportCellValue,
} from "@shared/reportBuilder/dataSources";
import { WorksheetLayoutError } from "@shared/reportBuilder/worksheetLayout";

const ExactDecimal = Decimal.clone({ precision: 100 });
export interface PreparedTable {
  readonly section: TemplateTable;
  readonly fields: readonly ReportSourceColumn[];
  readonly rows: readonly ReportSourceRow[];
  readonly totals: ReadonlyMap<string, ReportCellValue>;
  readonly height: number;
  readonly width: number;
}

function decimal(value: ReportCellValue): Decimal {
  if (
    (typeof value !== "string" && typeof value !== "number") ||
    !/^-?\d+(\.\d+)?$/.test(String(value)) ||
    String(value).length > 60
  ) {
    throw new WorksheetLayoutError("INVALID_TOTAL", "Total requires a bounded, non-null numeric value");
  }
  return new ExactDecimal(value);
}

export function prepareLayoutTable(section: TemplateTable, data: ReportSourceResult): PreparedTable {
  if (
    data.source === "account-fx-closing" &&
    section.columns.some((c) => c.field === "closing") &&
    !["currency", "valuationMode", "valuationDate"].every((field) => section.columns.some((c) => c.field === field))
  ) {
    throw new WorksheetLayoutError(
      "INVALID_FIELD",
      "FX closing requires visible currency, valuation mode and valuation date"
    );
  }
  if (
    ["erp-logistics", "sp-logistics"].includes(data.source) &&
    section.columns.some((c) => c.field === "storedAmount") &&
    !section.columns.some((c) => c.field === "amountBasis")
  ) {
    throw new WorksheetLayoutError("INVALID_FIELD", "Stored container amount requires visible source basis");
  }
  if (data.source === "account-statement") {
    if (
      section.filters.length ||
      !["rowKind", "runningBalance", "currency"].every((field) => section.columns.some((c) => c.field === field)) ||
      section.totals.some(
        (t) =>
          t.operation !== "sum" ||
          !["debit", "credit"].includes(t.targetField) ||
          t.unit.kind !== "currency" ||
          t.unit.code !== "USD" ||
          t.unit.currencyField !== "currency"
      )
    ) {
      throw new WorksheetLayoutError(
        "INVALID_FIELD",
        "Statement requires complete chronological rows, visible balance basis and only USD movement sums"
      );
    }
  }
  if (
    data.source === "manual-inputs" &&
    section.columns.some((c) => c.field === "amount") &&
    !["inputKey", "kind", "currency", "unit", "revision"].every((field) =>
      section.columns.some((c) => c.field === field)
    )
  ) {
    throw new WorksheetLayoutError("INVALID_FIELD", "Manual amounts require visible key, type, unit and revision");
  }
  const issues = tableFieldIssues(section, data.columns);
  if (issues.length) throw new WorksheetLayoutError("INVALID_FIELD", "Invalid table fields, filters or totals");
  const descriptors = new Map(data.columns.map((column) => [column.key, column]));
  const field = (name: string): ReportSourceColumn => {
    const column = descriptors.get(name);
    if (!column) throw new WorksheetLayoutError("INVALID_FIELD", "Table references an unavailable source field");
    return column;
  };
  const fields = section.columns.map((column) => field(column.field));
  for (const filter of section.filters) {
    if (data.rows.some((row) => !Object.hasOwn(row, filter.field) || row[filter.field] === undefined)) {
      throw new WorksheetLayoutError("INVALID_FIELD", "Filter source field missing");
    }
  }
  // No coercion: a decimal string is not a number; null is not empty text.
  const rows = data.rows.filter((row) => section.filters.every((filter) => row[filter.field] === filter.equals));
  if (data.source === "manual-inputs") {
    if (!rows.length) throw new WorksheetLayoutError("EMPTY_REQUIRED_TABLE", "Selected manual input unavailable");
    for (const t of section.totals)
      if (t.operation === "sum") {
        const unit = t.unit;
        if (
          t.targetField !== "amount" ||
          (unit.kind === "currency"
            ? unit.currencyField !== "currency" || rows.some((r) => r.kind !== "money")
            : rows.some((r) => r.kind !== "quantity" || r.unit !== unit.label))
        ) {
          throw new WorksheetLayoutError("INVALID_TOTAL", "Manual input total requires explicit matching units");
        }
      }
  }
  if (!rows.length && !section.allowEmpty)
    throw new WorksheetLayoutError("EMPTY_REQUIRED_TABLE", "Required table has no matching records");
  const totals = new Map<string, ReportCellValue>();
  for (const total of section.totals) {
    if (total.operation === "count") {
      totals.set(total.targetField, rows.length);
      continue;
    }
    const column = field(total.targetField);
    if (
      ["erp-logistics", "sp-logistics"].includes(data.source) &&
      ["storedAmount", "transportFee", "dutyFee", "estimatedClearedUsd", "estimatedRemainingUsd"].includes(
        total.targetField
      )
    ) {
      if (total.targetField === "storedAmount") {
        throw new WorksheetLayoutError(
          "INVALID_TOTAL",
          "Stored container amounts have different source bases; use explicit reviewed source-specific calculations"
        );
      }
      if (total.unit.kind !== "currency" || total.unit.code !== "USD" || total.unit.currencyField !== "feeCurrency") {
        throw new WorksheetLayoutError("INVALID_TOTAL", "Operational estimates require explicit USD fee currency");
      }
    }
    if (data.source === "account-fx-closing") {
      const currencyField =
        total.targetField === "closing"
          ? "currency"
          : ["bookClosingUsd", "historicalBaseUsd"].includes(total.targetField)
            ? "bookCurrency"
            : null;
      if (!currencyField || total.unit.kind !== "currency" || total.unit.currencyField !== currencyField) {
        throw new WorksheetLayoutError(
          "INVALID_TOTAL",
          "FX amounts require an explicit matching monetary basis and currency"
        );
      }
    }
    if (column.type !== "decimal" && column.type !== "integer") {
      throw new WorksheetLayoutError("INVALID_TOTAL", "Sum requires a numeric source field");
    }
    if (total.unit.kind === "currency") {
      const currency = total.unit;
      if (
        field(currency.currencyField).type !== "text" ||
        rows.some((row) => row[currency.currencyField] !== currency.code)
      ) {
        throw new WorksheetLayoutError("INVALID_TOTAL", "Missing or mixed currency in table total");
      }
    }
    // This is an explicitly configured same-unit column sum, not a canonical
    // accounting balance or a currency conversion. Publication must validate the unit.
    const sum = rows.reduce((acc, row) => acc.plus(decimal(row[total.targetField])), new ExactDecimal(0));
    totals.set(total.targetField, sum.toFixed());
  }
  return {
    section,
    fields,
    rows,
    totals,
    height: 1 + Math.max(1, rows.length) + (totals.size ? 1 : 0),
    width: fields.length,
  };
}
