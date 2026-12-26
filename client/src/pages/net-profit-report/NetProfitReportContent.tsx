// Extracted from ./NetProfitReport.tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { ShoppingCart, Receipt, TrendingUp } from "lucide-react";
import { AccountSection, KpiCard, formatAmount, useNetProfitReportState } from "./useNetProfitReportState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { netProfitReportCatalog, NetProfitReportMessage } from "@/i18n/catalog/net-profit-report";

export function NetProfitReportContent(
  props: Pick<
    ReturnType<typeof useNetProfitReportState>,
    | "closingStock"
    | "directExpTotal"
    | "directIncTotal"
    | "indirectExpTotal"
    | "indirectIncTotal"
    | "lp"
    | "netProfit"
    | "openingStock"
    | "periodLabel"
    | "purchasesTotal"
    | "rp"
    | "salesTotal"
    | "totalExpenses"
    | "totalIncome"
  >
) {
  const { t, tNode } = useModuleTranslation(netProfitReportCatalog);
  return (
    <>
      {/* KPI Cards */}
      <ProfitTotals
        revenue={props.salesTotal + props.directIncTotal + props.indirectIncTotal}
        expenses={props.purchasesTotal + props.directExpTotal + props.indirectExpTotal}
        netProfit={props.netProfit}
      />

      {/* Profit & Loss Summary */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            {tNode("net-profit-report.profitLoss", { periodLabel: props.periodLabel })}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Income side */}
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">
                {t("net-profit-report.income")}
              </p>
              {[
                { label: t("net-profit-report.salesRevenue"), value: props.salesTotal },
                { label: t("net-profit-report.closingStock"), value: props.closingStock },
                { label: t("net-profit-report.directIncomes"), value: props.directIncTotal },
                { label: t("net-profit-report.indirectIncomes"), value: props.indirectIncTotal },
              ].map(({ label, value }) => (
                <div key={label} className="flex justify-between text-sm">
                  <span className="text-muted-foreground">{label}</span>
                  <span className="text-success-soft-foreground font-mono">{formatAmount(value)}</span>
                </div>
              ))}
              <Separator className="my-2" />
              <div className="flex justify-between text-sm font-semibold">
                <span>{t("net-profit-report.totalIncome")}</span>
                <span className="text-success-soft-foreground font-mono">{formatAmount(props.totalIncome)}</span>
              </div>
            </div>

            {/* Expense side */}
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">
                {t("net-profit-report.expenses")}
              </p>
              {[
                { label: t("net-profit-report.openingStock"), value: props.openingStock },
                { label: t("net-profit-report.purchases"), value: props.purchasesTotal },
                { label: t("net-profit-report.directExpenses"), value: props.directExpTotal },
                { label: t("net-profit-report.indirectExpenses"), value: props.indirectExpTotal },
              ].map(({ label, value }) => (
                <div key={label} className="flex justify-between text-sm">
                  <span className="text-muted-foreground">{label}</span>
                  <span className="text-destructive-soft-foreground font-mono">{formatAmount(value)}</span>
                </div>
              ))}
              <Separator className="my-2" />
              <div className="flex justify-between text-sm font-semibold">
                <span>{t("net-profit-report.totalExpenses")}</span>
                <span className="text-destructive-soft-foreground font-mono">{formatAmount(props.totalExpenses)}</span>
              </div>
            </div>
          </div>

          <Separator className="my-4" />

          {/* Net Profit bottom line */}
          <div
            className={`flex justify-between items-center font-bold text-base rounded-md px-4 py-3 ${
              props.netProfit >= 0 ? "bg-success-soft" : "bg-destructive-soft"
            }`}
          >
            <span>{props.netProfit >= 0 ? t("net-profit-report.netProfit") : t("net-profit-report.netLoss")}</span>
            <span
              className={`font-mono ${
                props.netProfit >= 0 ? "text-success-soft-foreground" : "text-destructive-soft-foreground"
              }`}
            >
              {props.netProfit < 0 ? "-" : ""}
              {formatAmount(Math.abs(props.netProfit))}
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Account Breakdown */}
      <Card>
        {renderCardHeader()}
        <CardContent className="space-y-1">
          <p className="text-xs text-muted-foreground">{t("net-profit-report.salesRevenueUsesThe")}</p>
          <AccountSection
            id="sales"
            title={t("net-profit-report.sales")}
            accounts={props.rp?.salesAccounts?.accounts || []}
            total={props.salesTotal}
            type="income"
            badgeColor="bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300"
          />
          <AccountSection
            id="purchases"
            title={t("net-profit-report.purchases")}
            accounts={props.lp?.purchaseAccounts?.accounts || []}
            total={props.purchasesTotal}
            type="expense"
            badgeColor="bg-destructive-soft text-destructive-soft-foreground"
          />
          <AccountSection
            id="direct-incomes"
            title={t("net-profit-report.directIncomes")}
            accounts={props.rp?.directIncomes?.accounts || []}
            total={props.directIncTotal}
            type="income"
            badgeColor="bg-success-soft text-success-soft-foreground"
          />
          <AccountSection
            id="direct-expenses"
            title={t("net-profit-report.directExpenses")}
            accounts={props.lp?.directExpenses?.accounts || []}
            total={props.directExpTotal}
            type="expense"
            badgeColor="bg-warning-soft text-warning-soft-foreground"
          />
          <AccountSection
            id="indirect-incomes"
            title={t("net-profit-report.indirectIncomes")}
            accounts={props.rp?.indirectIncomes?.accounts || []}
            total={props.indirectIncTotal}
            type="income"
            badgeColor="bg-cyan-100 text-cyan-800 dark:bg-cyan-900/40 dark:text-cyan-300"
          />
          <AccountSection
            id="indirect-expenses"
            title={t("net-profit-report.indirectExpenses")}
            accounts={props.lp?.indirectExpenses?.accounts || []}
            total={props.indirectExpTotal}
            type="expense"
            badgeColor="bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300"
          />
        </CardContent>
      </Card>
    </>
  );
}

function renderCardHeader() {
  return (
    <CardHeader className="pb-3">
      <CardTitle className="text-base">
        <NetProfitReportMessage k="net-profit-report.accountBreakdown" />
      </CardTitle>
    </CardHeader>
  );
}

function ProfitTotals({ revenue, expenses, netProfit }: { revenue: number; expenses: number; netProfit: number }) {
  const { t } = useModuleTranslation(netProfitReportCatalog);
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <KpiCard title={t("net-profit-report.totalRevenue")} value={revenue} icon={ShoppingCart} color="bg-blue-600" />
      <KpiCard title={t("net-profit-report.totalExpenses")} value={expenses} icon={Receipt} color="bg-destructive" />
      <KpiCard
        title={t("net-profit-report.netProfit")}
        value={netProfit}
        icon={TrendingUp}
        color={netProfit >= 0 ? "bg-green-600" : "bg-orange-600"}
        isProfit
      />
    </div>
  );
}
