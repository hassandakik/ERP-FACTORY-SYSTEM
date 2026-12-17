import { useQuery } from "@tanstack/react-query";
import { AnalyticsNetPositionReconciliation } from "./AnalyticsNetPositionReconciliation";
import { selectExpensePeriodReport } from "../useAnalyticsLegacyWithExpenseParents";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { TrendingDown, DollarSign, FileText } from "lucide-react";

import { formatSignedSmartCurrency } from "../accountMath";
import type { AnalyticsLegacyState } from "../useAnalyticsLegacy";
import { API } from "@/lib/api/endpoints";

export function ExpenseSectionsPanel({ analytics }: { analytics: AnalyticsLegacyState }) {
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
      <Card className="p-6">
        <ExpenseHeader activeSection={activeSection} report={report} />
        {loadingPeriodExpenses ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
        ) : periodExpensesError || !report ? (
          <div className="text-sm text-destructive py-6 text-center" role="alert">
            Could not load expenses for this period. Please retry the date filter.
          </div>
        ) : (
          <ExpenseTable report={report} renderNetProfitAccountsList={renderNetProfitAccountsList} />
        )}
      </Card>
      {isDeveloperMode && isAll && report && <ExpenseReconciliation analytics={analytics} report={report} />}
    </div>
  );
}

type ExpenseReport = NonNullable<ReturnType<typeof selectExpensePeriodReport>>;

function ExpenseHeader({ activeSection, report }: { activeSection: string; report: ExpenseReport | undefined }) {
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
            {report?.stockMixing || report?.managementAdjustments.length
              ? "Posted expenses + management adjustments"
              : "Posted activity for the selected date range"}
          </p>
        </div>
      </div>
      <div className="text-end">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Total</p>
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
  return (
    <div className="table-responsive">
      <Table mobileLayout="cards">
        <TableHeader className="sticky top-0 z-30 bg-background">
          <TableRow>
            <TableHead>Account Name</TableHead>
            <TableHead className="text-end">Net Expense</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(report.accounts.length > 0 || (!report.stockMixing && report.managementAdjustments.length === 0)) &&
            renderNetProfitAccountsList(report.accounts)}
          {report.stockMixing && (
            <TableRow data-testid="analytics-stock-mixing-adjustment">
              <TableCell className="text-sm font-medium">
                Stock Mixing Adjustment
                <span className="ms-2 text-xs font-normal text-muted-foreground">
                  ({report.stockMixing.voucherCount} vouchers)
                </span>
              </TableCell>
              <TableCell
                className={`text-end font-mono text-sm ${report.stockMixing.netExpense < 0 ? "text-destructive-soft-foreground" : "text-success-soft-foreground"}`}
              >
                {formatSignedSmartCurrency(report.stockMixing.netExpense)}
              </TableCell>
            </TableRow>
          )}
          {report.managementAdjustments.map((row) => (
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
            <TableCell className="font-semibold">Total</TableCell>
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
  const title = isAll ? "All Expense Accounts" : isDirect ? "Direct Expense Accounts" : "Indirect Expense Accounts";
  const Icon = isAll ? TrendingDown : isDirect ? DollarSign : FileText;
  const iconClasses = isAll
    ? "bg-destructive/10 text-destructive"
    : isDirect
      ? "bg-destructive-soft text-destructive-soft-foreground"
      : "bg-warning-soft text-warning-soft-foreground";
  return { title, Icon, iconClasses };
}

function ExpenseNotes({ report }: { report: ExpenseReport }) {
  return (
    <>
      {" "}
      {(report.stockMixing || report.managementAdjustments.length > 0) && (
        <p className="mt-3 text-xs text-muted-foreground">
          Inventory adjustments already affect stock value; pending settlements are not posted expenses.
          {(report.stockMixing?.missingDocumentCount ?? 0) > 0 &&
            " Some mixing documents are missing; posted accounting evidence is used instead."}
        </p>
      )}
      {report.inventoryCostBasisUnavailable && (
        <p className="mt-3 text-xs text-muted-foreground">
          Inventory cost-basis adjustment unavailable; total excludes it.
        </p>
      )}
    </>
  );
}
