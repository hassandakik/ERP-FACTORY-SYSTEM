import { ErrorText } from "@/components/error-help/ErrorText";
import { useQuery } from "@tanstack/react-query";
import { LargestAccountsChart } from "./LargestAccountsChart";
import { AnalyticsNetPositionReconciliation } from "./AnalyticsNetPositionReconciliation";
import { selectExpensePeriodReport } from "../useAnalyticsLegacyWithExpenseParents";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { TrendingDown, DollarSign, FileText } from "lucide-react";

import { formatSignedSmartCurrency } from "../accountMath";
import type { AnalyticsLegacyState } from "../useAnalyticsLegacy";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { analyticsCatalog, analyticsText } from "@/i18n/catalog/analytics";

export function ExpenseSectionsPanel({ analytics }: { analytics: AnalyticsLegacyState }) {
  const { t } = useModuleTranslation(analyticsCatalog);
  const {
    activeSection,
    periodExpenses,
    loadingPeriodExpenses,
    periodExpensesError,
    renderNetProfitAccountsList,
    selectedCompany,
  } = analytics;

  const { data: currentUser } = useQuery<{ role?: string; currentRole?: string; id: string }>({
    queryKey: [API.auth.me.path],
  });
  const isDeveloperMode =
    (currentUser?.currentRole ?? selectedCompany?.role ?? currentUser?.role ?? "") === "Developer";

  if (!["expenses", "direct-expenses", "indirect-expenses"].includes(activeSection)) return null;

  const isAll = activeSection === "expenses";
  const report = periodExpenses ? selectExpensePeriodReport(periodExpenses, activeSection) : undefined;

  return (
    <div className="space-y-4">
      <LargestExpenses report={report} analytics={analytics} />
      <Card className="p-6">
        <ExpenseHeader activeSection={activeSection} report={report} />
        {loadingPeriodExpenses ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
        ) : periodExpensesError || !report ? (
          <ErrorText className="text-sm text-destructive py-6 text-center" role="alert">
            {t("analytics.couldNotLoadExpenses")}
          </ErrorText>
        ) : (
          <ExpenseTable report={report} renderNetProfitAccountsList={renderNetProfitAccountsList} />
        )}
      </Card>
      {isDeveloperMode && isAll && report && <ExpenseReconciliation analytics={analytics} report={report} />}
    </div>
  );
}

type ExpenseReport = NonNullable<ReturnType<typeof selectExpensePeriodReport>>;

function LargestExpenses({
  analytics,
  report,
}: {
  analytics: AnalyticsLegacyState;
  report: ExpenseReport | undefined;
}) {
  if (!report || analytics.loadingPeriodExpenses || analytics.periodExpensesError) return null;
  return (
    <LargestAccountsChart
      accounts={report.accounts.map((account) => ({ id: account.id, name: account.name, amount: account.balance }))}
    />
  );
}

function ExpenseHeader({ activeSection, report }: { activeSection: string; report: ExpenseReport | undefined }) {
  const { t } = useModuleTranslation(analyticsCatalog);
  const { title, Icon, iconClasses } = expenseHeading(activeSection);
  return (
    <div className="flex items-center justify-between -mx-6 px-6 pb-4 mb-4 border-b border-border">
      <div className="flex items-center gap-3">
        <div className={`flex h-8 w-8 items-center justify-center rounded-md ${iconClasses}`}>
          <Icon className="h-4 w-4" />
        </div>
        <div>
          <h3 className="font-semibold text-base">{title}</h3>
          <p className="text-xs text-muted-foreground">
            {report?.stockAdjustmentExpense !== undefined || report?.otherManagementAdjustments.length
              ? t("analytics.postedExpenses")
              : t("analytics.postedActivity")}
          </p>
        </div>
      </div>
      <div className="text-end">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          {t("analytics.totalLabel")}
        </p>
        <p
          className={`text-2xl font-bold font-mono tabular-nums ${report && report.total < 0 ? "text-destructive-soft-foreground" : ""}`}
          data-testid="analytics-expense-period-total"
        >
          {report ? formatSignedSmartCurrency(report.total) : "—"}
        </p>
      </div>
    </div>
  );
}

function ExpenseTable({
  report,
  renderNetProfitAccountsList,
}: {
  report: ExpenseReport;
  renderNetProfitAccountsList: AnalyticsLegacyState["renderNetProfitAccountsList"];
}) {
  const { t } = useModuleTranslation(analyticsCatalog);
  return (
    <div className="table-responsive">
      <Table mobileLayout="cards">
        <TableHeader className="sticky top-0 z-30 bg-background">
          <TableRow>
            <TableHead>{t("analytics.accountName")}</TableHead>
            <TableHead className="text-end">{t("analytics.netExpense")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(report.accounts.length > 0 ||
            (report.stockAdjustmentExpense === undefined && report.otherManagementAdjustments.length === 0)) &&
            renderNetProfitAccountsList(report.accounts)}
          {report.stockAdjustmentExpense !== undefined && (
            <TableRow data-testid="analytics-stock-mixing-adjustment">
              <TableCell className="text-sm font-medium">{t("analytics.stockAdjustment")}</TableCell>
              <TableCell
                className={`text-end font-mono text-sm ${report.stockAdjustmentExpense < 0 ? "text-destructive-soft-foreground" : "text-success-soft-foreground"}`}
              >
                {formatSignedSmartCurrency(report.stockAdjustmentExpense)}
              </TableCell>
            </TableRow>
          )}
          {report.otherManagementAdjustments.map((row) => (
            <TableRow key={row.name}>
              <TableCell className="text-sm font-medium">{row.name}</TableCell>
              <TableCell
                className={`text-end font-mono text-sm ${row.amount < 0 ? "text-destructive-soft-foreground" : "text-success-soft-foreground"}`}
              >
                {formatSignedSmartCurrency(row.amount)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell className="font-semibold">{t("analytics.totalLabel")}</TableCell>
            <TableCell
              className={`text-end font-bold font-mono ${report.total < 0 ? "text-destructive-soft-foreground" : ""}`}
            >
              {formatSignedSmartCurrency(report.total)}
            </TableCell>
          </TableRow>
        </TableFooter>
      </Table>
      <ExpenseNotes report={report} />
    </div>
  );
}

function ExpenseReconciliation({ analytics, report }: { analytics: AnalyticsLegacyState; report: ExpenseReport }) {
  const { appMode, selectedCompany, plStartDate, plEndDate, periodExpensesError } = analytics;
  if (appMode === "factory" || selectedCompany?.companyType !== "erp" || periodExpensesError) return null;
  return (
    <AnalyticsNetPositionReconciliation
      companyId={selectedCompany.id}
      startDate={plStartDate || null}
      endDate={plEndDate || null}
      analyticsOperatingExpenses={report.operatingTotal}
    />
  );
}

function expenseHeading(activeSection: string) {
  const isAll = activeSection === "expenses";
  const isDirect = activeSection === "direct-expenses";
  const title = isAll
    ? analyticsText("analytics.allExpenseAccounts")
    : isDirect
      ? analyticsText("analytics.directExpenseAccounts")
      : analyticsText("analytics.indirectExpenseAccounts");
  const Icon = isAll ? TrendingDown : isDirect ? DollarSign : FileText;
  const iconClasses = isAll
    ? "bg-destructive/10 text-destructive"
    : isDirect
      ? "bg-destructive-soft text-destructive-soft-foreground"
      : "bg-warning-soft text-warning-soft-foreground";
  return { title, Icon, iconClasses };
}

function ExpenseNotes({ report }: { report: ExpenseReport }) {
  const { t, tNode } = useModuleTranslation(analyticsCatalog);
  return (
    <>
      {" "}
      {(report.stockAdjustmentExpense !== undefined || report.otherManagementAdjustments.length > 0) && (
        <p className="mt-3 text-xs text-muted-foreground">
          {tNode("analytics.inventoryAdjustments", {
            value: (report.stockMixing?.missingDocumentCount ?? 0) > 0 && ` ${t("analytics.someMixingDocuments")}`,
          })}
        </p>
      )}
      {report.inventoryCostBasisUnavailable && (
        <p className="mt-3 text-xs text-muted-foreground">{t("analytics.inventoryCostBasis")}</p>
      )}
    </>
  );
}
