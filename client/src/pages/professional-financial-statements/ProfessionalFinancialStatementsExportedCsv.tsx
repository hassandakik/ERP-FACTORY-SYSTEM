// Extracted from ./ProfessionalFinancialStatements.tsx to keep that module under the source-size cap.
import { exportErpReportCsv } from "@/erp-core";
import { exportFileName } from "@/lib/exportFile";
import { formatNumber } from "@/lib/format/numbers";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import {
  professionalFinancialStatementsCatalog,
  professionalFinancialStatementsText as text,
} from "@/i18n/catalog/professional-financial-statements";

interface Line {
  kind: string;
  id: number | null;
  code: string | null;
  name: string;
  accountType: string | null;
  category: string;
  amountUsd: string;
  openingSideAssumed: boolean;
  currentSourceIsMutable: boolean;
}

interface Section {
  lines: Line[];
  totalUsd: string;
}

interface Single {
  fromDate: string;
  asOfDate: string;
  currency: string;
  financialPosition: {
    assets: Section;
    liabilities: Section;
    equity: Section;
    unclassified: Section;
    unclosedEarningsUsd: string;
    totalEquityIncludingEarningsUsd: string;
    reportedBalanceSheetDifferenceUsd: string;
    assetsMinusLiabilitiesAndEquityUsd: string;
    balanced: boolean;
  };
  profitAndLoss: {
    revenue: Section;
    otherIncome: Section;
    costOfSales: Section;
    operatingExpenses: Section;
    grossProfitUsd: string;
    operatingResultUsd: string;
    periodNetResultUsd: string;
  };
  changesInEquity: {
    openingTotalEquityUsd: string;
    periodResultUsd: string;
    otherBookedEquityMovementsUsd: string;
    closingTotalEquityUsd: string;
    differenceUsd: string;
    otherMovementsRequireReview: boolean;
  };
  cashFlow: {
    operatingUsd: string;
    investingUsd: string;
    financingUsd: string;
    unclassifiedUsd: string;
    recognizedCashMovementUsd: string;
    actualCashMovementUsd: string;
    cashFlowClassificationDifferenceUsd: string;
    openingCashUsd: string;
    closingCashUsd: string;
    sourceVoucherCount: number;
    sampleTruncated: boolean;
    sourceSample: Array<{
      voucherId: number;
      voucherNumber: string;
      bookedOn: string;
      changeUsd: string;
      classification: string;
    }>;
  };
  controls: {
    trialBalanceDifferenceUsd: string;
    trialBalanceBalanced: boolean;
    assumedOpeningSides: number;
    unknownAccounts: number;
    unknownAbsAmountUsd: string;
    recognizedCashAndSourceAgree: boolean;
    certified: false;
    blockers: string[];
    warnings: string[];
  };
}

export interface Package {
  companyId: number;
  fromDate: string;
  asOfDate: string;
  currency: "USD";
  current: Single;
  comparison: Single | null;
  comparisonPeriod: { fromDate: string; asOfDate: string } | null;
  reportStatus: "PROVISIONAL_NOT_CERTIFIED";
  historicalFx: {
    ready: boolean;
    legacyCompatibilityMode: boolean;
    unresolvedEntryCount: number;
    unresolvedVoucherCount: number;
    unresolvedLedgerOpeningCount: number;
    unresolvedBankOpeningCount: number;
    unresolvedCustomerOpeningCount: number;
    unresolvedSupplierOpeningCount: number;
    certified: false;
    caveat: string;
  };
  comparisonHistoricalFx: Package["historicalFx"] | null;
  disclosure: Record<string, string>;
}

export async function get(url: string): Promise<Package> {
  const response = await fetch(url, { credentials: "include" });
  const body = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(body.message ?? text("professional-financial-statements.unableToRetrieveFinancial"));
  return body as Package;
}

export const number = (v: string) => formatNumber(Number(v), { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Equity and cash movements, one row per stored figure. */
function movementRows(current: Single, prior: Package["comparison"]): string[][] {
  const rows: string[][] = [];
  for (const key of [
    "openingTotalEquityUsd",
    "periodResultUsd",
    "otherBookedEquityMovementsUsd",
    "closingTotalEquityUsd",
    "differenceUsd",
  ] as const) {
    rows.push([
      text("professional-financial-statements.changesInEquity"),
      key,
      current.changesInEquity[key],
      prior?.changesInEquity[key] ?? "",
    ]);
  }
  for (const key of [
    "operatingUsd",
    "investingUsd",
    "financingUsd",
    "unclassifiedUsd",
    "actualCashMovementUsd",
    "cashFlowClassificationDifferenceUsd",
    "openingCashUsd",
    "closingCashUsd",
  ] as const) {
    rows.push([
      text("professional-financial-statements.cashFlow"),
      key,
      current.cashFlow[key],
      prior?.cashFlow[key] ?? "",
    ]);
  }
  return rows;
}

export function exportedCsv(record: Package) {
  const rows: string[][] = [
    ["PROVISIONAL FINANCIAL STATEMENTS — NOT CERTIFIED"],
    [text("professional-financial-statements.company"), String(record.companyId)],
    [text("professional-financial-statements.from"), record.fromDate],
    [text("professional-financial-statements.asOf"), record.asOfDate],
    [text("professional-financial-statements.currency"), "USD"],
    csvHeader(),
  ];
  const current = record.current,
    prior = record.comparison;
  function detail(name: string, section: Section, prev?: Section) {
    addDetailRows(prev, section, rows, name);
  }
  detail(
    text("professional-financial-statements.revenue"),
    current.profitAndLoss.revenue,
    prior?.profitAndLoss.revenue
  );
  detail(
    text("professional-financial-statements.otherIncome"),
    current.profitAndLoss.otherIncome,
    prior?.profitAndLoss.otherIncome
  );
  detail(
    text("professional-financial-statements.costOfSales"),
    current.profitAndLoss.costOfSales,
    prior?.profitAndLoss.costOfSales
  );
  detail(
    text("professional-financial-statements.operatingExpenses"),
    current.profitAndLoss.operatingExpenses,
    prior?.profitAndLoss.operatingExpenses
  );
  rows.push([
    text("professional-financial-statements.profitAndLoss"),
    "NET RESULT",
    current.profitAndLoss.periodNetResultUsd,
    prior?.profitAndLoss.periodNetResultUsd ?? "",
  ]);
  detail(
    text("professional-financial-statements.assets"),
    current.financialPosition.assets,
    prior?.financialPosition.assets
  );
  detail(
    text("professional-financial-statements.liabilities"),
    current.financialPosition.liabilities,
    prior?.financialPosition.liabilities
  );
  detail(
    text("professional-financial-statements.equity"),
    current.financialPosition.equity,
    prior?.financialPosition.equity
  );
  detail(
    text("professional-financial-statements.unclassified"),
    current.financialPosition.unclassified,
    prior?.financialPosition.unclassified
  );
  rows.push([
    text("professional-financial-statements.financialPosition"),
    text("professional-financial-statements.unclosedCurrentEarnings"),
    current.financialPosition.unclosedEarningsUsd,
    prior?.financialPosition.unclosedEarningsUsd ?? "",
  ]);
  rows.push([
    text("professional-financial-statements.financialPosition"),
    "ASSETS MINUS LIABILITIES AND EQUITY",
    current.financialPosition.reportedBalanceSheetDifferenceUsd,
    prior?.financialPosition.reportedBalanceSheetDifferenceUsd ?? "",
  ]);
  rows.push([
    text("professional-financial-statements.financialPosition"),
    "RESIDUAL AFTER UNCLASSIFIED",
    current.financialPosition.assetsMinusLiabilitiesAndEquityUsd,
    prior?.financialPosition.assetsMinusLiabilitiesAndEquityUsd ?? "",
  ]);
  rows.push(...movementRows(current, prior));
  rows.push(["", "DISCLAIMER", text("professional-financial-statements.allStatementsProvisionalNo"), ""]);
  exportErpReportCsv({
    headers: [],
    rows,
    fileName: exportFileName(`financial statements ${record.companyId}`, "csv", { date: record.asOfDate }),
  });
}

function csvHeader(): string[] {
  return [
    text("professional-financial-statements.statement"),
    text("professional-financial-statements.account"),
    text("professional-financial-statements.currentUsd"),
    text("professional-financial-statements.priorUsd"),
  ];
}

function addDetailRows(prev: Section | undefined, section: Section, rows: string[][], name: string) {
  const prevMap = new Map((prev?.lines ?? []).map((l) => [`${l.kind}:${l.id}`, l.amountUsd]));
  const included = new Set(section.lines.map((line) => `${line.kind}:${line.id}`));
  for (const line of section.lines) {
    rows.push([
      name,
      line.code ? line.code + " — " + line.name : line.name,
      line.amountUsd,
      prevMap.get(`${line.kind}:${line.id}`) ?? "",
    ]);
  }
  for (const line of prev?.lines ?? []) {
    if (included.has(`${line.kind}:${line.id}`)) continue;
    rows.push([name, line.code ? line.code + " — " + line.name : line.name, "0.00", line.amountUsd]);
  }
  rows.push([name, "TOTAL", section.totalUsd, prev?.totalUsd ?? ""]);
}

export function SectionTable({ title, current, previous }: { title: string; current: Section; previous?: Section }) {
  const { t } = useModuleTranslation(professionalFinancialStatementsCatalog);
  const previousMap = new Map((previous?.lines ?? []).map((l) => [`${l.kind}:${l.id}`, l.amountUsd]));
  const existing = new Set(current.lines.map((l) => `${l.kind}:${l.id}`));
  const lines = [
    ...current.lines,
    ...(previous?.lines ?? [])
      .filter((l) => !existing.has(`${l.kind}:${l.id}`))
      .map((l) => ({ ...l, amountUsd: "0.00" })),
  ];
  return (
    <div className="space-y-1">
      <h3 className="font-semibold text-base">{title}</h3>
      <div className="overflow-x-auto">
        <MobileCardsTable className="w-full text-sm">
          <thead>
            <tr className="border-b text-start">
              <th className="p-2">{t("professional-financial-statements.accountParty")}</th>
              <th className="p-2 text-end">{t("professional-financial-statements.currentUsd")}</th>
              {previous && <th className="p-2 text-end">{t("professional-financial-statements.comparisonUsd")}</th>}
            </tr>
          </thead>
          <tbody>
            {lines.map((line, i) => (
              <tr key={line.kind + ":" + line.id + ":" + i} className="border-b">
                <td className="p-2">
                  {line.code ? line.code + " · " : ""}
                  {line.name}
                  {line.openingSideAssumed && (
                    <span className="text-xs text-muted-foreground">
                      {" "}
                      {t("professional-financial-statements.openingSideAssumed")}
                    </span>
                  )}
                </td>
                <td className="p-2 text-end tabular-nums">{number(line.amountUsd)}</td>
                {previous && (
                  <td className="p-2 text-end tabular-nums">
                    {previousMap.has(`${line.kind}:${line.id}`)
                      ? number(previousMap.get(`${line.kind}:${line.id}`) ?? "0")
                      : "—"}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-semibold border-t">
              <td className="p-2">TOTAL {title.toUpperCase()}</td>
              <td className="p-2 text-end tabular-nums">{number(current.totalUsd)}</td>
              {previous && <td className="p-2 text-end tabular-nums">{number(previous.totalUsd)}</td>}
            </tr>
          </tfoot>
        </MobileCardsTable>
      </div>
    </div>
  );
}

export function Figure({ label, current, previous }: { label: string; current: string; previous?: string }) {
  return (
    <div className="flex justify-between items-center gap-2 border-b py-2 text-sm">
      <span>{label}</span>
      <div className="flex gap-4 items-center font-semibold tabular-nums">
        <span>{number(current)}</span>
        {previous !== undefined && <span className="text-muted-foreground">{number(previous)}</span>}
      </div>
    </div>
  );
}
