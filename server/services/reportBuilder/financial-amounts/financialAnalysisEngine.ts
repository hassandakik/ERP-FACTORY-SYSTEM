import {
  REPORT_ACCOUNT_KINDS,
  accountIdentityKey,
  type ReportAccountIdentity,
  type ReportAccountKind,
  type ReportSourceResult,
  type ReportSourceRow,
  type ReportCellValue,
  type ReportSourceColumn,
} from "@shared/reportBuilder/dataSources";
import type { TemplateBinding, TemplateFinancial } from "@shared/reportBuilder/templateDefinition";
import {
  FINANCIAL_METRICS,
  type FinancialField,
  type FinancialGroupResult,
  type FinancialSectionResult,
  type FinancialValues,
} from "@shared/reportBuilder/financialAnalysis";
import { WorksheetLayoutError } from "@shared/reportBuilder/worksheetLayout";
import { accountAmounts, combineAmounts, formatAmounts } from "./financialAmounts";
import { eliminateMatchedAccounts, type ConsolidationAccount } from "./intercompanyElimination";

type DisplayRow = Record<FinancialField, ReportCellValue>;
export interface PreparedFinancial {
  fields: ReportSourceColumn[];
  rows: DisplayRow[];
  footer: DisplayRow | null;
  result: FinancialSectionResult;
  width: number;
  height: number;
}
function fail(message: string): never {
  throw new WorksheetLayoutError("FINANCIAL_DATA", message);
}

export function expectedFinancialMembers(binding: TemplateBinding): ReportAccountIdentity[] {
  if (binding.source !== "account-balances") return fail("Financial source must use canonical account balances");
  if (binding.accountSelections) return binding.accountSelections;
  if (!binding.accountKind) return fail("Account kind required");
  const kind = binding.accountKind;
  return binding.companyIds.flatMap((companyId) => {
    const ids = binding.companyRecords?.find((r) => r.companyId === companyId)?.recordIds ?? binding.recordIds;
    if (!ids?.length) return fail("Explicit account selections required");
    return ids.map((accountId) => ({ companyId, accountKind: kind, accountId }));
  });
}

interface DisplayHeading {
  label: string;
  group: string;
  sign: string;
  rowType: string;
}
type FinancialConfig = TemplateFinancial["financial"];
type FinancialGroupConfig = FinancialConfig["groups"][number];
type FinancialPeriod = { from: string | null; asOf: string };
interface PreparedAccount extends ConsolidationAccount {
  name: string;
}
/** Shared state across groups: accounts may appear in only one group. */
interface GroupScan {
  readonly seen: Set<string>;
  assumedOpeningSideCount: number;
}

function display(
  heading: DisplayHeading,
  values: FinancialValues,
  identity: { member?: ReportAccountIdentity; companyId?: number } = {}
): DisplayRow {
  return {
    ...heading,
    currency: "USD",
    companyId: identity.member?.companyId ?? identity.companyId ?? null,
    accountKind: identity.member?.accountKind ?? null,
    accountId: identity.member?.accountId ?? null,
    ...values,
  };
}

function groupDataset(
  group: FinancialGroupConfig,
  bindings: ReadonlyMap<string, TemplateBinding>,
  datasets: ReadonlyMap<string, ReportSourceResult>
) {
  const binding = bindings.get(group.bindingKey);
  const data = datasets.get(group.bindingKey);
  if (!binding || !data || data.source !== "account-balances" || data.basis !== "posted-ledger-usd" || !data.asOf) {
    return fail("Required canonical account dataset unavailable");
  }
  return { binding, data, asOf: data.asOf };
}

function commonPeriod(period: FinancialPeriod | undefined, data: ReportSourceResult, asOf: string): FinancialPeriod {
  if (period && (period.from !== data.from || period.asOf !== asOf)) {
    throw new WorksheetLayoutError("FINANCIAL_PERIOD", "Financial groups must use the same period");
  }
  return { from: data.from, asOf };
}

function accountMember(row: ReportSourceRow): ReportAccountIdentity {
  if (
    !REPORT_ACCOUNT_KINDS.includes(row.kind as ReportAccountKind) ||
    !Number.isSafeInteger(row.companyId) ||
    !Number.isSafeInteger(row.recordId) ||
    row.companyId <= 0 ||
    row.recordId <= 0 ||
    row.currency !== "USD" ||
    typeof row.name !== "string" ||
    typeof row.openingSideAssumed !== "boolean"
  ) {
    return fail("Invalid financial account identity, currency or metadata");
  }
  return { companyId: row.companyId, accountKind: row.kind as ReportAccountKind, accountId: row.recordId };
}

function prepareAccount(
  row: ReportSourceRow,
  group: FinancialGroupConfig,
  expected: Set<string>,
  scan: GroupScan,
  allowAssumedOpeningSide: boolean | undefined
): PreparedAccount {
  const member = accountMember(row);
  const identity = accountIdentityKey(member);
  if (scan.seen.has(identity))
    throw new WorksheetLayoutError("FINANCIAL_OVERLAP", "Account occurs in more than one financial group");
  if (!expected.delete(identity)) return fail("Unexpected or duplicate financial account");
  scan.seen.add(identity);
  if (row.openingSideAssumed) {
    scan.assumedOpeningSideCount++;
    if (!allowAssumedOpeningSide) return fail("Opening balance side requires explicit review");
  }
  return { member, name: String(row.name), amounts: accountAmounts(row, group.sign) };
}

function groupDisplayRows(
  group: FinancialGroupConfig,
  accounts: readonly PreparedAccount[],
  values: FinancialValues,
  presentation: FinancialConfig["presentation"]
): DisplayRow[] {
  const rows: DisplayRow[] = [];
  const heading = (label: string, rowType: string) => ({ label, group: group.label, sign: group.sign, rowType });
  if (presentation === "combined" || presentation === "both")
    rows.push(display(heading(group.label, "group-total"), values));
  if (presentation === "detailed" || presentation === "both")
    for (const account of accounts)
      rows.push(display(heading(account.name, "account"), formatAmounts(account.amounts), { member: account.member }));
  if (presentation === "by-company")
    for (const companyId of [...new Set(accounts.map((a) => a.member.companyId))].sort((a, b) => a - b))
      rows.push(
        display(
          heading(group.label + " / Company " + companyId, "company-total"),
          formatAmounts(combineAmounts(accounts.filter((a) => a.member.companyId === companyId).map((a) => a.amounts))),
          { companyId }
        )
      );
  return rows;
}

function applyElimination(
  config: FinancialConfig,
  period: FinancialPeriod,
  context: {
    bindings: ReadonlyMap<string, TemplateBinding>;
    datasets: ReadonlyMap<string, ReportSourceResult>;
    reportingDate?: string;
    assumedOpeningSideCount: number;
  },
  allAccounts: ConsolidationAccount[]
) {
  const eliminationConfig = config.elimination;
  if (!eliminationConfig) return { consolidation: allAccounts, elimination: undefined, row: null };
  if (period.asOf !== context.reportingDate)
    throw new WorksheetLayoutError(
      "FINANCIAL_PERIOD",
      "Current account links cannot certify a historical elimination period"
    );
  const binding = context.bindings.get(eliminationConfig.bindingKey);
  const data = context.datasets.get(eliminationConfig.bindingKey);
  if (!binding || !data) return fail("Required intercompany link dataset unavailable");
  if (context.assumedOpeningSideCount) return fail("Elimination requires verified opening balance sides");
  const matched = eliminateMatchedAccounts(allAccounts, binding, data);
  const row = display(
    {
      label: "Intercompany elimination adjustment",
      group: "",
      sign: config.groups[0].sign,
      rowType: "elimination-adjustment",
    },
    matched.evidence.adjustment
  );
  return { consolidation: matched.retained, elimination: matched.evidence, row };
}

function grandTotalResult(
  config: FinancialConfig,
  consolidation: readonly ConsolidationAccount[],
  eliminated: boolean
): FinancialGroupResult | null {
  if (!config.grandTotal) return null;
  return {
    key: "grandTotal",
    label: eliminated ? "Grand total (after elimination)" : "Grand total",
    sign: config.groups[0].sign,
    members: consolidation.map((a) => a.member),
    values: formatAmounts(combineAmounts(consolidation.map((a) => a.amounts))),
  };
}

function fieldType(field: string): ReportSourceColumn["type"] {
  if (FINANCIAL_METRICS.some((m) => m === field)) return "decimal";
  return field === "companyId" || field === "accountId" ? "integer" : "text";
}

function financialFields(config: FinancialConfig): ReportSourceColumn[] {
  return config.columns.map(({ field }) => ({
    key: field,
    type: fieldType(field),
    nullable: ["companyId", "accountId", "accountKind"].includes(field),
  }));
}

export interface FinancialAnalysisInputs {
  bindings: ReadonlyMap<string, TemplateBinding>;
  datasets: ReadonlyMap<string, ReportSourceResult>;
  consume?: (accounts: number) => void;
  reportingDate?: string;
}
export function prepareFinancialAnalysis(
  section: TemplateFinancial,
  sheetKey: string,
  inputs: FinancialAnalysisInputs
): PreparedFinancial {
  const {
    bindings,
    datasets,
    consume = () => {
      // Callers that do not meter account usage pass no consumer.
    },
    reportingDate,
  } = inputs;
  const config = section.financial;
  const scan: GroupScan = { seen: new Set<string>(), assumedOpeningSideCount: 0 };
  const rows: DisplayRow[] = [];
  const groups: FinancialGroupResult[] = [];
  const allAccounts: ConsolidationAccount[] = [];
  let period: FinancialPeriod | undefined;

  for (const group of config.groups) {
    const { binding, data, asOf } = groupDataset(group, bindings, datasets);
    period = commonPeriod(period, data, asOf);
    consume(data.rows.length);
    const expected = new Set(expectedFinancialMembers(binding).map(accountIdentityKey));
    const accounts = data.rows.map((row) => prepareAccount(row, group, expected, scan, config.allowAssumedOpeningSide));
    if (expected.size || !accounts.length || data.emptyCompanyIds.length)
      return fail("Financial account selection is incomplete");
    allAccounts.push(...accounts);
    const values = formatAmounts(combineAmounts(accounts.map((a) => a.amounts)));
    groups.push({
      key: group.key,
      label: group.label,
      sign: group.sign,
      members: accounts.map((a) => a.member),
      values,
    });
    rows.push(...groupDisplayRows(group, accounts, values, config.presentation));
  }
  if (!period) return fail("Missing financial period");
  const { assumedOpeningSideCount } = scan;
  const { consolidation, elimination, row } = applyElimination(
    config,
    period,
    { bindings, datasets, reportingDate, assumedOpeningSideCount },
    allAccounts
  );
  if (row) rows.push(row);
  const grandTotal = grandTotalResult(config, consolidation, !!elimination);
  const footer = grandTotal
    ? display({ label: grandTotal.label, group: "", sign: grandTotal.sign, rowType: "grand-total" }, grandTotal.values)
    : null;
  const fields = financialFields(config);
  return {
    fields,
    rows,
    footer,
    width: fields.length,
    height: 1 + rows.length + (footer ? 1 : 0),
    result: {
      sheetKey,
      sectionKey: section.key,
      basis: "posted-ledger-usd",
      currency: "USD",
      ...period,
      groups,
      grandTotal,
      assumedOpeningSideCount,
      ...(elimination ? { elimination } : {}),
    },
  };
}
