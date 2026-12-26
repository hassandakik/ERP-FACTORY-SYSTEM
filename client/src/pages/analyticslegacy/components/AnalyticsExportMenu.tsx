import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { selectExpensePeriodReport } from "../useAnalyticsLegacyWithExpenseParents";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";

import { calculateNetAccountTotal } from "../accountMath";
import { hierarchicalAccountRows, netProfitAccountRows, type AnalyticsExportRow } from "../analyticsExportRows";
import type { AnalyticsLegacyState } from "../useAnalyticsLegacy";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { analyticsCatalog, analyticsText } from "@/i18n/catalog/analytics";

const BALANCE_SECTIONS = {
  assets: {
    get title() {
      return analyticsText("analytics.assetAccounts");
    },
    list: "assetAccounts",
  },
  liabilities: {
    get title() {
      return analyticsText("analytics.liabilityAccounts");
    },
    list: "liabilityAccounts",
  },
  cash: {
    get title() {
      return analyticsText("analytics.cashAccounts");
    },
    list: "cashAccounts",
  },
  "loans-banks": {
    get title() {
      return analyticsText("analytics.loansAndBanks");
    },
    list: "loansBanksAccounts",
  },
} as const;

const EXPENSE_TITLES: Record<string, string> = {
  get expenses() {
    return analyticsText("analytics.allExpenseAccounts");
  },
  get "direct-expenses"() {
    return analyticsText("analytics.directExpenseAccounts");
  },
  get "indirect-expenses"() {
    return analyticsText("analytics.indirectExpenseAccounts");
  },
};

/**
 * Excel export of the open Analytics account table (balance and expense
 * sections): the rows on screen, including only the groups that are expanded,
 * and the table's total. Other sections have no export here.
 */
export function AnalyticsExportMenu({ analytics }: { analytics: AnalyticsLegacyState }) {
  const { t } = useModuleTranslation(analyticsCatalog);
  const projection = useUsdReportProjection();
  const { activeSection, expandedAccounts, periodFilter, periodExpenses } = analytics;
  let title: string | null = null;
  let rows: AnalyticsExportRow[] = [];
  let total = 0;
  let amountHeader = t("analytics.balance");

  if (activeSection in BALANCE_SECTIONS && !analytics.accountsFailed) {
    const section = BALANCE_SECTIONS[activeSection as keyof typeof BALANCE_SECTIONS];
    const accounts = analytics[section.list];
    title = section.title;
    rows = hierarchicalAccountRows(accounts, expandedAccounts);
    total = calculateNetAccountTotal(accounts);
  } else if (activeSection in EXPENSE_TITLES && periodExpenses) {
    const report = selectExpensePeriodReport(periodExpenses, activeSection);
    title = EXPENSE_TITLES[activeSection];
    rows = netProfitAccountRows(report.accounts, expandedAccounts);
    if (report.stockAdjustmentExpense !== undefined)
      rows.push({ name: t("analytics.stockAdjustment"), depth: 0, balance: report.stockAdjustmentExpense });
    rows.push(...report.otherManagementAdjustments.map((row) => ({ name: row.name, depth: 0, balance: row.amount })));
    total = report.total;
    amountHeader = "Net Expense";
  }
  if (!title) return null;

  return (
    <RowsExportMenu
      title={title}
      period={{ from: periodFilter.fromDate, to: periodFilter.toDate }}
      rows={rows}
      columns={[
        { header: t("analytics.accountName"), value: (row) => `${"    ".repeat(row.depth)}${row.name}` },
        { header: amountHeader, value: (row) => projection.amount(row.balance), type: "money" },
      ]}
      footer={[t("analytics.total2"), projection.amount(total)]}
      currencyCode={projection.currencyCode}
      resource="erp.analytics"
      data-testid="button-export-analytics"
    />
  );
}
