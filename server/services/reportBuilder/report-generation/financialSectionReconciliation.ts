import type Decimal from "decimal.js";
import type { TemplateFinancial } from "@shared/reportBuilder/templateDefinition";
import type { ReportSourceResult, ReportSourceRow } from "@shared/reportBuilder/dataSources";
import type { CellRectangle, SectionRange } from "@shared/reportBuilder/worksheetLayout";
import {
  FINANCIAL_METRICS,
  type FinancialGroupResult,
  type FinancialMetric,
  type FinancialSectionResult,
} from "@shared/reportBuilder/financialAnalysis";
import { accountIdentityKey } from "@shared/reportBuilder/dataSources";
import {
  ReconciliationDecimal as D,
  failReconciliation as fail,
  headersMatch,
  numericEvidence as number,
  postedBalance,
  rowAccountKey,
  type PlannedCellReader,
  type SectionReconciliationContext,
} from "./reconciliationEvidence";

type FinancialConfig = TemplateFinancial["financial"];
type FinancialGroupConfig = FinancialConfig["groups"][number];
type MetricSums = Record<FinancialMetric, Decimal>;
type DisplayValues = Record<string, unknown>;
interface FinancialDisplayCursor {
  compare(values: DisplayValues): void;
  complete(): boolean;
}

const emptyMetricSums = () => Object.fromEntries(FINANCIAL_METRICS.map((m) => [m, new D(0)])) as MetricSums;
const fixedMetrics = (values: MetricSums) =>
  Object.fromEntries(FINANCIAL_METRICS.map((m) => [m, values[m].toFixed(2)]));
const isMetricField = (field: string) => FINANCIAL_METRICS.some((m) => m === field);

function addMetrics(target: MetricSums, values: MetricSums) {
  for (const metric of FINANCIAL_METRICS) target[metric] = target[metric].plus(values[metric]);
}

function displayCellMatches(field: string, expected: unknown, actual: unknown) {
  return isMetricField(field) ? number(expected).eq(number(actual)) : actual === expected;
}

/** Walks the planned financial rows in display order; every metric cell is compared exactly. */
function financialDisplayCursor(
  range: SectionRange,
  data: CellRectangle,
  get: PlannedCellReader
): FinancialDisplayCursor {
  let displayRow = data.top;
  return {
    compare(values) {
      if (displayRow > data.bottom) fail();
      for (const col of range.columns)
        if (!displayCellMatches(col.field, values[col.field], get(displayRow, col.column))) fail();
      displayRow++;
    },
    complete: () => displayRow === data.bottom + 1,
  };
}

/** Signed per-account values derived from the captured posted balance. */
function financialRowValues(row: ReportSourceRow, factor: number): MetricSums {
  const b = postedBalance(row);
  return {
    opening: b.opening.times(factor),
    debit: b.debit,
    credit: b.credit,
    movement: b.debit.minus(b.credit).times(factor),
    closing: b.closing.times(factor),
    debitBalance: D.max(b.closing, 0),
    creditBalance: D.max(b.closing.neg(), 0),
  };
}

function financialDetailRow(row: ReportSourceRow, config: FinancialGroupConfig, values: MetricSums): DisplayValues {
  return {
    label: row.name,
    group: config.label,
    sign: config.sign,
    rowType: "account",
    currency: "USD",
    companyId: row.companyId,
    accountKind: row.kind,
    accountId: row.recordId,
    ...fixedMetrics(values),
  };
}

/** Recompute one group from captured rows; members and totals must match the planned result exactly. */
function accumulateFinancialGroup(config: FinancialGroupConfig, group: FinancialGroupResult, data: ReportSourceResult) {
  const sums = emptyMetricSums();
  const identities = new Set(group.members.map(accountIdentityKey)),
    factor = config.sign === "credit-positive" ? -1 : 1;
  const detailRows: DisplayValues[] = [];
  const companySums = new Map<number, MetricSums>();
  for (const row of data.rows) {
    const key = rowAccountKey(row);
    if (key === null || !identities.delete(key)) fail();
    const values = financialRowValues(row, factor);
    const company = companySums.get(row.companyId) ?? emptyMetricSums();
    addMetrics(sums, values);
    addMetrics(company, values);
    companySums.set(row.companyId, company);
    detailRows.push(financialDetailRow(row, config, values));
  }
  if (identities.size || FINANCIAL_METRICS.some((m) => !sums[m].eq(number(group.values[m])))) fail();
  return { detailRows, companySums };
}

function displayFinancialGroup(
  config: FinancialGroupConfig,
  group: FinancialGroupResult,
  totals: ReturnType<typeof accumulateFinancialGroup>,
  presentation: FinancialConfig["presentation"],
  cursor: FinancialDisplayCursor
) {
  const common = {
    group: config.label,
    sign: config.sign,
    currency: "USD",
    companyId: null,
    accountKind: null,
    accountId: null,
  };
  if (["combined", "both"].includes(presentation))
    cursor.compare({ ...common, label: config.label, rowType: "group-total", ...group.values });
  if (["detailed", "both"].includes(presentation)) for (const detail of totals.detailRows) cursor.compare(detail);
  if (presentation === "by-company")
    for (const [companyId, values] of [...totals.companySums].sort(([a], [b]) => a - b))
      cursor.compare({
        ...common,
        companyId,
        label: config.label + " / Company " + companyId,
        rowType: "company-total",
        ...fixedMetrics(values),
      });
}

function reconcileFinancialGroup(
  config: FinancialGroupConfig,
  group: FinancialGroupResult | undefined,
  data: ReportSourceResult | undefined,
  presentation: FinancialConfig["presentation"],
  cursor: FinancialDisplayCursor
) {
  if (!group || !data || group.sign !== config.sign || group.members.length !== data.rows.length) fail();
  displayFinancialGroup(config, group, accumulateFinancialGroup(config, group, data), presentation, cursor);
}

function verifyFinancialGrandTotal(result: FinancialSectionResult, range: SectionRange, get: PlannedCellReader) {
  const grandTotal = result.grandTotal,
    footer = range.footer;
  if (!grandTotal || !footer) fail();
  for (const metric of FINANCIAL_METRICS) {
    const sum = result.groups.reduce((v, g) => v.plus(number(g.values[metric])), new D(0));
    const adjusted = result.elimination ? sum.plus(number(result.elimination.adjustment[metric])) : sum;
    if (!adjusted.eq(number(grandTotal.values[metric]))) fail();
    const column = range.columns.find((c) => c.field === metric);
    if (column && !adjusted.eq(number(get(footer.top, column.column)))) fail();
  }
}

function compareEliminationRow(
  cursor: FinancialDisplayCursor,
  elimination: NonNullable<FinancialSectionResult["elimination"]>,
  config: FinancialConfig
) {
  cursor.compare({
    label: "Intercompany elimination adjustment",
    group: "",
    sign: config.groups[0].sign,
    rowType: "elimination-adjustment",
    currency: "USD",
    companyId: null,
    accountId: null,
    accountKind: null,
    ...elimination.adjustment,
  });
}

function plannedFinancialResult(ctx: SectionReconciliationContext, sectionKey: string, groupCount: number) {
  const result = ctx.plan.financialResults?.find((r) => r.sheetKey === ctx.sheetKey && r.sectionKey === sectionKey);
  if (!result || result.currency !== "USD" || result.groups.length !== groupCount) fail();
  return result;
}

/** Re-derive a financial section from captured balances and compare result, display rows and footer. */
export function verifyFinancialSection(
  section: TemplateFinancial,
  range: SectionRange,
  ctx: SectionReconciliationContext
) {
  const config = section.financial,
    data = range.data;
  if (range.kind !== "financial" || !data || !headersMatch(range, config.columns, ctx.get)) fail();
  const cursor = financialDisplayCursor(range, data, ctx.get);
  const result = plannedFinancialResult(ctx, section.key, config.groups.length);
  const groupsByKey = new Map(result.groups.map((g) => [g.key, g]));
  for (const group of config.groups)
    reconcileFinancialGroup(
      group,
      groupsByKey.get(group.key),
      ctx.datasets.get(group.bindingKey),
      config.presentation,
      cursor
    );
  if (result.elimination) compareEliminationRow(cursor, result.elimination, config);
  if (!cursor.complete()) fail();
  if (config.grandTotal) verifyFinancialGrandTotal(result, range, ctx.get);
}
