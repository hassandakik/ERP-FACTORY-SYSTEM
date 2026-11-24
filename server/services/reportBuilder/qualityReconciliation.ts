import Decimal from "decimal.js";
import type { TemplateBinding, TemplateDefinition } from "@shared/reportBuilder/templateDefinition";
import type { ReportSnapshot } from "@shared/reportBuilder/snapshot";
import type { WorksheetPlan } from "@shared/reportBuilder/worksheetLayout";
import type { ReportGenerationIssue } from "@shared/reportBuilder/generationCommands";
import type { ReportSourceResult, ReportSourceRow } from "@shared/reportBuilder/dataSources";
import { accountIdentityKey, REPORT_ACCOUNT_KINDS, type ReportAccountKind } from "@shared/reportBuilder/dataSources";
import { FINANCIAL_METRICS } from "@shared/reportBuilder/financialAnalysis";
import { resolveLayoutDatasets } from "./layoutSnapshot";
const D = Decimal.clone({ precision: 100 });
function number(value: unknown): Decimal {
  if (
    (typeof value !== "string" && typeof value !== "number") ||
    !/^-?\d+(?:\.\d+)?$/.test(String(value)) ||
    String(value).length > 60
  )
    throw Error("Invalid numeric evidence");
  return new D(value);
}
function fail(): never {
  throw Error("Reconciliation failed");
}
function balance(row: ReportSourceRow) {
  const opening = number(row.opening),
    debit = number(row.periodDebit),
    credit = number(row.periodCredit),
    closing = number(row.closing);
  if (row.currency !== "USD" || debit.lt(0) || credit.lt(0) || !opening.plus(debit).minus(credit).eq(closing)) fail();
  return { opening, debit, credit, closing };
}
export function reconcileDataset(data: ReportSourceResult) {
  if (data.source === "account-balances") for (const row of data.rows) balance(row);
  if (data.source === "account-fx-closing")
    for (const row of data.rows) {
      if (
        typeof row.nativeBalances !== "string" ||
        typeof row.rateEvidence !== "string" ||
        row.valuationDate !== data.asOf ||
        row.bookCurrency !== "USD"
      )
        fail();
      const native = JSON.parse(row.nativeBalances as string) as Record<string, unknown>;
      const quotes = JSON.parse(row.rateEvidence as string) as {
        currency: string;
        baseCurrency: string;
        effectiveDate: string;
        source: string;
        rateId: number;
        rateUnitPerBase: string;
        rateBasePerUnit: string;
      }[];
      if (
        !native ||
        typeof native !== "object" ||
        Array.isArray(native) ||
        !Array.isArray(quotes) ||
        Object.keys(native).length > 100 ||
        quotes.length > 100
      )
        fail();
      for (const [currency, value] of Object.entries(native)) {
        if (!/^[A-Z]{3}$/.test(currency)) fail();
        number(value);
      }
      if (row.valuationMode === "native") {
        if (
          typeof row.currency !== "string" ||
          quotes.length ||
          !number(native[row.currency] ?? "0").eq(number(row.closing))
        )
          fail();
      } else {
        if (row.valuationMode !== "translated-usd" || row.currency !== "USD") fail();
        const byCurrency = new Map(quotes.map((quote) => [quote.currency, quote]));
        if (
          byCurrency.size !== quotes.length ||
          quotes.length !== Object.keys(native).filter((c) => c !== "USD").length
        )
          fail();
        let sum = new D(0);
        for (const [currency, value] of Object.entries(native)) {
          const amount = number(value);
          if (currency === "USD") {
            sum = sum.plus(amount);
            continue;
          }
          const quote = byCurrency.get(currency);
          if (
            !quote ||
            quote.baseCurrency !== "USD" ||
            typeof quote.effectiveDate !== "string" ||
            !data.asOf ||
            quote.effectiveDate > data.asOf ||
            !Number.isSafeInteger(quote.rateId) ||
            quote.rateId <= 0
          )
            fail();
          if (quote.source === "DIRECT_RECORDED") {
            const rate = number(quote.rateUnitPerBase);
            if (rate.lte(0)) fail();
            sum = sum.plus(amount.div(rate));
          } else if (quote.source === "INVERSE_RECORDED") {
            const rate = number(quote.rateBasePerUnit);
            if (rate.lte(0)) fail();
            sum = sum.plus(amount.times(rate));
          } else fail();
        }
        if (!sum.toDecimalPlaces(6, Decimal.ROUND_HALF_UP).eq(number(row.closing))) fail();
      }
      number(row.bookClosingUsd);
      number(row.historicalBaseUsd);
    }
  if (data.source === "account-statement") {
    const rows = data.rows,
      first = rows[0],
      last = rows.at(-1);
    if (rows.length < 2 || first.rowKind !== "opening" || last?.rowKind !== "closing") return fail();
    let running = number(first.runningBalance);
    const ids = new Set<unknown>();
    let previous = "";
    for (const [i, row] of rows.entries()) {
      if (
        row.currency !== "USD" ||
        row.accountId !== first.accountId ||
        row.accountKind !== first.accountKind ||
        row.companyId !== first.companyId ||
        row.recordId !== i + 1
      )
        fail();
      const debit = number(row.debit),
        credit = number(row.credit);
      if (debit.lt(0) || credit.lt(0) || (debit.gt(0) && credit.gt(0))) fail();
      if (i === 0 || i === rows.length - 1) {
        if (!debit.isZero() || !credit.isZero() || row.entryId !== null) fail();
      } else {
        if (
          row.rowKind !== "posted" ||
          !Number.isSafeInteger(row.entryId) ||
          Number(row.entryId) <= 0 ||
          ids.has(row.entryId) ||
          typeof row.bookedDate !== "string" ||
          row.bookedDate < previous ||
          (data.from && row.bookedDate < data.from) ||
          (data.asOf && row.bookedDate > data.asOf)
        )
          fail();
        ids.add(row.entryId);
        previous = String(row.bookedDate);
        running = running.plus(debit).minus(credit);
      }
      if (!running.eq(number(row.runningBalance))) fail();
    }
  }
}
function checkSelection(binding: TemplateBinding, data: ReportSourceResult) {
  if (
    data.source !== binding.source ||
    JSON.stringify([...data.companyIds].sort((a, b) => a - b)) !==
      JSON.stringify([...binding.companyIds].sort((a, b) => a - b))
  )
    fail();
  if (data.rows.some((r) => !data.companyIds.includes(r.companyId))) fail();
  if (data.source === "manual-inputs") {
    const entries = binding.manualInputs?.entries;
    if (
      !entries ||
      entries.length !== data.rows.length ||
      new Set(data.rows.map((r) => r.inputKey)).size !== entries.length
    )
      fail();
    for (const entry of entries) {
      const row = data.rows.find((r) => r.inputKey === entry.key);
      if (
        !row ||
        row.templateId !== binding.manualInputs?.templateId ||
        row.kind !== entry.kind ||
        !Number.isSafeInteger(row.revision) ||
        Number(row.revision) < 1 ||
        (entry.kind === "money" && row.currency !== entry.currency) ||
        (entry.kind === "quantity" && row.unit !== entry.unit)
      )
        fail();
    }
  } else if (data.source === "account-statement") {
    if (data.rows.some((r) => r.accountId !== binding.recordIds?.[0] || r.accountKind !== binding.accountKind)) fail();
  } else if (binding.accountSelections) {
    const selected = new Set(binding.accountSelections.map(accountIdentityKey));
    for (const r of data.rows)
      if (
        !REPORT_ACCOUNT_KINDS.includes(r.kind as ReportAccountKind) ||
        !selected.delete(
          accountIdentityKey({
            companyId: r.companyId,
            accountId: r.recordId,
            accountKind: r.kind as ReportAccountKind,
          })
        )
      )
        fail();
    if (selected.size) fail();
  } else if (data.source === "intercompany-links") {
    const selected = new Set(binding.recordIds);
    for (const r of data.rows)
      if (!selected.delete(r.recordId) || !data.companyIds.includes(Number(r.destinationCompanyId))) fail();
    if (selected.size) fail();
  } else if (binding.recordIds || binding.companyRecords) {
    const selected = new Set(
      binding.companyIds.flatMap((id) =>
        (binding.companyRecords?.find((r) => r.companyId === id)?.recordIds ?? binding.recordIds ?? []).map(
          (record) => id + ":" + record
        )
      )
    );
    for (const r of data.rows)
      if (!selected.delete(r.companyId + ":" + r.recordId) || (binding.accountKind && r.kind !== binding.accountKind))
        fail();
    if (selected.size) fail();
  }
}
export function reconcilePlan(
  definition: TemplateDefinition,
  snapshot: ReportSnapshot | null,
  plan: WorksheetPlan
): ReportGenerationIssue[] {
  const issues: ReportGenerationIssue[] = [];
  const add = (code: string, severity: "error" | "warning", location: Partial<ReportGenerationIssue> = {}) => {
    if (issues.length < 127) issues.push({ code, severity, ...location });
    else if (issues.length === 127) issues.push({ code: "QUALITY_ISSUE_LIMIT", severity: "error" });
  };
  const datasets = resolveLayoutDatasets(definition, snapshot);
  if (
    plan.snapshotSha256 !== (snapshot?.metadata.sha256 ?? null) ||
    plan.sheets.length !== definition.worksheets.length
  )
    fail();
  if (snapshot) {
    const rowCount = snapshot.datasets.reduce((n, d) => n + d.data.rows.length, 0);
    const bytes = snapshot.metadata.datasets.reduce((n, d) => n + d.bytes, 0);
    if (rowCount !== snapshot.metadata.rowCount || bytes !== snapshot.metadata.bytes) fail();
  }
  for (const [bindingKey, data] of datasets) {
    try {
      const binding = definition.bindings.find((b) => b.key === bindingKey);
      if (!binding) fail();
      checkSelection(binding, data);
      reconcileDataset(data);
    } catch {
      add("SOURCE_RECONCILIATION_FAILED", "error", { bindingKey });
    }
    if (data.emptyCompanyIds.length && data.source !== "intercompany-links")
      add("EMPTY_SOURCE_COMPANY", "warning", { bindingKey });
    if (data.rows.some((r) => r.openingSideAssumed === true)) add("ASSUMED_OPENING_SIDE", "warning", { bindingKey });
  }
  for (const [index, sheet] of definition.worksheets.entries()) {
    const planned = plan.sheets[index];
    if (planned.key !== sheet.key || planned.name !== sheet.name || planned.sections.length !== sheet.sections.length)
      fail();
    const cells = new Map(planned.cells.map((c) => [c.row + ":" + c.column, c.value]));
    const get = (r: number, c: number) => cells.get(r + ":" + c);
    for (const section of sheet.sections) {
      const loc = { sheetKey: sheet.key, sectionKey: section.key };
      const range = planned.sections.find((s) => s.key === section.key);
      if (!range) {
        add("SECTION_MISSING", "error", loc);
        continue;
      }
      try {
        if (section.kind === "label") {
          if (
            range.kind !== "label" ||
            get(range.bounds.top, range.bounds.left) !== section.text ||
            range.bounds.right - range.bounds.left + 1 !== section.span
          )
            fail();
        } else if (section.kind === "table") {
          if (
            range.kind !== "table" ||
            !range.header ||
            range.columns.length !== section.columns.length ||
            section.columns.some(
              (c, i) =>
                range.columns[i]?.field !== c.field || get(range.header!.top, range.columns[i].column) !== c.header
            )
          )
            fail();
          const data = datasets.get(section.bindingKey);
          if (!data) return fail();
          if (!section.operational && !section.statement) {
            const rows = data.rows.filter((row) => section.filters.every((f) => row[f.field] === f.equals));
            if (rows.length !== range.rowCount) fail();
            for (const [i, row] of rows.entries())
              for (const column of range.columns)
                if (!range.data || get(range.data.top + i, column.column) !== row[column.field]) fail();
          }
          if (!range.rowCount) {
            if (!section.allowEmpty || !range.empty || get(range.empty.top, range.empty.left) !== section.emptyLabel)
              fail();
            add("EMPTY_ALLOWED_TABLE", "warning", loc);
          }
          if (section.operational?.mode === "duties") add("OPERATIONAL_ESTIMATE_REVIEW", "warning", loc);
          if (section.statement && range.data) {
            if (range.rowCount !== data.rows.length) fail();
            for (const [i, row] of data.rows.entries())
              for (const col of range.columns)
                if (Object.hasOwn(row, col.field) && get(range.data.top + i, col.column) !== row[col.field]) fail();
          }
          for (const total of section.totals) {
            const column = range.columns.find((c) => c.field === total.targetField);
            if (!column || !range.footer) return fail();
            let sum = new D(0);
            if (total.operation === "count") sum = new D(range.rowCount);
            else if (range.data)
              for (let r = range.data.top; r <= range.data.bottom; r++) sum = sum.plus(number(get(r, column.column)));
            if (!sum.eq(number(get(range.footer.top, column.column)))) fail();
          }
        } else if (section.kind === "financial") {
          if (
            range.kind !== "financial" ||
            !range.header ||
            !range.data ||
            range.columns.length !== section.financial.columns.length ||
            section.financial.columns.some(
              (c, i) =>
                range.columns[i]?.field !== c.field || get(range.header!.top, range.columns[i].column) !== c.header
            )
          )
            fail();
          let displayRow = range.data.top;
          const compareDisplay = (values: Record<string, unknown>) => {
            if (!range.data || displayRow > range.data.bottom) fail();
            for (const col of range.columns) {
              const v = values[col.field];
              const actual = get(displayRow, col.column);
              if (FINANCIAL_METRICS.some((m) => m === col.field)) {
                if (!number(v).eq(number(actual))) fail();
              } else if (actual !== v) fail();
            }
            displayRow++;
          };
          const result = plan.financialResults?.find((r) => r.sheetKey === sheet.key && r.sectionKey === section.key);
          if (!result || result.currency !== "USD" || result.groups.length !== section.financial.groups.length)
            return fail();
          const groupsByKey = new Map(result.groups.map((g) => [g.key, g]));
          for (const config of section.financial.groups) {
            const group = groupsByKey.get(config.key),
              data = datasets.get(config.bindingKey);
            if (!group || !data || group.sign !== config.sign || group.members.length !== data.rows.length)
              return fail();
            const sums = Object.fromEntries(FINANCIAL_METRICS.map((m) => [m, new D(0)])) as Record<
              (typeof FINANCIAL_METRICS)[number],
              Decimal
            >;
            const identities = new Set(group.members.map(accountIdentityKey)),
              factor = config.sign === "credit-positive" ? -1 : 1;
            const detailRows: Record<string, unknown>[] = [];
            const companySums = new Map<number, Record<(typeof FINANCIAL_METRICS)[number], Decimal>>();
            for (const row of data.rows) {
              if (
                !REPORT_ACCOUNT_KINDS.includes(row.kind as ReportAccountKind) ||
                !identities.delete(
                  accountIdentityKey({
                    companyId: row.companyId,
                    accountId: row.recordId,
                    accountKind: row.kind as ReportAccountKind,
                  })
                )
              )
                fail();
              const b = balance(row);
              const values = {
                opening: b.opening.times(factor),
                debit: b.debit,
                credit: b.credit,
                movement: b.debit.minus(b.credit).times(factor),
                closing: b.closing.times(factor),
                debitBalance: D.max(b.closing, 0),
                creditBalance: D.max(b.closing.neg(), 0),
              };
              const company =
                companySums.get(row.companyId) ??
                (Object.fromEntries(FINANCIAL_METRICS.map((m) => [m, new D(0)])) as Record<
                  (typeof FINANCIAL_METRICS)[number],
                  Decimal
                >);
              for (const metric of FINANCIAL_METRICS) {
                sums[metric] = sums[metric].plus(values[metric]);
                company[metric] = company[metric].plus(values[metric]);
              }
              companySums.set(row.companyId, company);
              detailRows.push({
                label: row.name,
                group: config.label,
                sign: config.sign,
                rowType: "account",
                currency: "USD",
                companyId: row.companyId,
                accountKind: row.kind,
                accountId: row.recordId,
                ...Object.fromEntries(FINANCIAL_METRICS.map((m) => [m, values[m].toFixed(2)])),
              });
            }
            if (identities.size || FINANCIAL_METRICS.some((m) => !sums[m].eq(number(group.values[m])))) fail();
            const common = {
              group: config.label,
              sign: config.sign,
              currency: "USD",
              companyId: null,
              accountKind: null,
              accountId: null,
            };
            if (["combined", "both"].includes(section.financial.presentation))
              compareDisplay({ ...common, label: config.label, rowType: "group-total", ...group.values });
            if (["detailed", "both"].includes(section.financial.presentation))
              for (const detail of detailRows) compareDisplay(detail);
            if (section.financial.presentation === "by-company")
              for (const [companyId, values] of [...companySums].sort(([a], [b]) => a - b))
                compareDisplay({
                  ...common,
                  companyId,
                  label: config.label + " / Company " + companyId,
                  rowType: "company-total",
                  ...Object.fromEntries(FINANCIAL_METRICS.map((m) => [m, values[m].toFixed(2)])),
                });
          }
          if (result.elimination)
            compareDisplay({
              label: "Intercompany elimination adjustment",
              group: "",
              sign: section.financial.groups[0].sign,
              rowType: "elimination-adjustment",
              currency: "USD",
              companyId: null,
              accountId: null,
              accountKind: null,
              ...result.elimination.adjustment,
            });
          if (!range.data || displayRow !== range.data.bottom + 1) fail();
          if (section.financial.grandTotal) {
            if (!result.grandTotal || !range.footer) return fail();
            for (const metric of FINANCIAL_METRICS) {
              const sum = result.groups.reduce((v, g) => v.plus(number(g.values[metric])), new D(0));
              const adjusted = result.elimination ? sum.plus(number(result.elimination.adjustment[metric])) : sum;
              if (!adjusted.eq(number(result.grandTotal.values[metric]))) fail();
              const column = range.columns.find((c) => c.field === metric);
              if (column && !adjusted.eq(number(get(range.footer.top, column.column)))) fail();
            }
          }
        } else if (section.kind === "formula") {
          const result = plan.formulaResults?.find((r) => r.sheetKey === sheet.key && r.sectionKey === section.key);
          if (!result || !number(result.value).eq(number(get(range.bounds.top, range.bounds.left)))) fail();
        }
      } catch {
        add("SECTION_RECONCILIATION_FAILED", "error", loc);
      }
    }
  }
  return issues;
}
