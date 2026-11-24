import {
  REPORT_ACCOUNT_KINDS,
  accountIdentityKey,
  type ReportAccountIdentity,
  type ReportAccountKind,
  type ReportSourceResult,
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

function display(
  label: string,
  group: string,
  sign: string,
  rowType: string,
  values: FinancialValues,
  member?: ReportAccountIdentity,
  companyId?: number
): DisplayRow {
  return {
    label,
    group,
    sign,
    rowType,
    currency: "USD",
    companyId: member?.companyId ?? companyId ?? null,
    accountKind: member?.accountKind ?? null,
    accountId: member?.accountId ?? null,
    ...values,
  };
}

export function prepareFinancialAnalysis(
  section: TemplateFinancial,
  sheetKey: string,
  bindings: ReadonlyMap<string, TemplateBinding>,
  datasets: ReadonlyMap<string, ReportSourceResult>,
  consume: (accounts: number) => void = () => {},
  reportingDate?: string
): PreparedFinancial {
  const config = section.financial;
  const seen = new Set<string>();
  const rows: DisplayRow[] = [];
  const groups: FinancialGroupResult[] = [];
  const allAccounts: ConsolidationAccount[] = [];
  let period: { from: string | null; asOf: string } | undefined;
  let assumedOpeningSideCount = 0;

  for (const group of config.groups) {
    const binding = bindings.get(group.bindingKey);
    const data = datasets.get(group.bindingKey);
    if (!binding || !data || data.source !== "account-balances" || data.basis !== "posted-ledger-usd" || !data.asOf) {
      return fail("Required canonical account dataset unavailable");
    }
    if (period && (period.from !== data.from || period.asOf !== data.asOf)) {
      throw new WorksheetLayoutError("FINANCIAL_PERIOD", "Financial groups must use the same period");
    }
    period = { from: data.from, asOf: data.asOf };
    consume(data.rows.length);
    const expected = new Set(expectedFinancialMembers(binding).map(accountIdentityKey));
    const accounts = data.rows.map((row) => {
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
      const member: ReportAccountIdentity = {
        companyId: row.companyId,
        accountKind: row.kind as ReportAccountKind,
        accountId: row.recordId,
      };
      const identity = accountIdentityKey(member);
      if (seen.has(identity))
        throw new WorksheetLayoutError("FINANCIAL_OVERLAP", "Account occurs in more than one financial group");
      if (!expected.delete(identity)) return fail("Unexpected or duplicate financial account");
      seen.add(identity);
      if (row.openingSideAssumed) {
        assumedOpeningSideCount++;
        if (!config.allowAssumedOpeningSide) return fail("Opening balance side requires explicit review");
      }
      return { member, name: row.name, amounts: accountAmounts(row, group.sign) };
    });
    if (expected.size || !accounts.length || data.emptyCompanyIds.length)
      return fail("Financial account selection is incomplete");
    const amounts = accounts.map((a) => a.amounts);
    allAccounts.push(...accounts);
    const values = formatAmounts(combineAmounts(amounts));
    groups.push({
      key: group.key,
      label: group.label,
      sign: group.sign,
      members: accounts.map((a) => a.member),
      values,
    });
    if (config.presentation === "combined" || config.presentation === "both") {
      rows.push(display(group.label, group.label, group.sign, "group-total", values));
    }
    if (config.presentation === "detailed" || config.presentation === "both") {
      for (const account of accounts)
        rows.push(
          display(account.name, group.label, group.sign, "account", formatAmounts(account.amounts), account.member)
        );
    }
    if (config.presentation === "by-company") {
      for (const companyId of [...new Set(accounts.map((a) => a.member.companyId))].sort((a, b) => a - b)) {
        rows.push(
          display(
            group.label + " / Company " + companyId,
            group.label,
            group.sign,
            "company-total",
            formatAmounts(
              combineAmounts(accounts.filter((a) => a.member.companyId === companyId).map((a) => a.amounts))
            ),
            undefined,
            companyId
          )
        );
      }
    }
  }
  if (!period) return fail("Missing financial period");
  let consolidation = allAccounts;
  let elimination: FinancialSectionResult["elimination"];
  if (config.elimination) {
    if (period.asOf !== reportingDate)
      throw new WorksheetLayoutError(
        "FINANCIAL_PERIOD",
        "Current account links cannot certify a historical elimination period"
      );
    const binding = bindings.get(config.elimination.bindingKey);
    const data = datasets.get(config.elimination.bindingKey);
    if (!binding || !data) return fail("Required intercompany link dataset unavailable");
    if (assumedOpeningSideCount) return fail("Elimination requires verified opening balance sides");
    const matched = eliminateMatchedAccounts(allAccounts, binding, data);
    consolidation = matched.retained;
    elimination = matched.evidence;
    rows.push(
      display(
        "Intercompany elimination adjustment",
        "",
        config.groups[0].sign,
        "elimination-adjustment",
        elimination.adjustment
      )
    );
  }
  const grandTotal: FinancialGroupResult | null = config.grandTotal
    ? {
        key: "grandTotal",
        label: elimination ? "Grand total (after elimination)" : "Grand total",
        sign: config.groups[0].sign,
        members: consolidation.map((a) => a.member),
        values: formatAmounts(combineAmounts(consolidation.map((a) => a.amounts))),
      }
    : null;
  const footer = grandTotal ? display(grandTotal.label, "", grandTotal.sign, "grand-total", grandTotal.values) : null;
  const fields: ReportSourceColumn[] = config.columns.map(({ field }) => ({
    key: field,
    type: FINANCIAL_METRICS.some((m) => m === field)
      ? "decimal"
      : field === "companyId" || field === "accountId"
        ? "integer"
        : "text",
    nullable: ["companyId", "accountId", "accountKind"].includes(field),
  }));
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
