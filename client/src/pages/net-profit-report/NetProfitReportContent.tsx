// Extracted from ./NetProfitReport.tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { ShoppingCart, Receipt, TrendingUp } from "lucide-react";
import { AccountSection, KpiCard, formatAmount, useNetProfitReportState } from "./useNetProfitReportState";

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
  return (
    <>
      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <KpiCard
          title="Total Revenue"
          value={props.salesTotal + props.directIncTotal + props.indirectIncTotal}
          icon={ShoppingCart}
          color="bg-blue-600"
        />
        <KpiCard
          title="Total Expenses"
          value={props.purchasesTotal + props.directExpTotal + props.indirectExpTotal}
          icon={Receipt}
          color="bg-destructive"
        />
        <KpiCard
          title="Net Profit"
          value={props.netProfit}
          icon={TrendingUp}
          color={props.netProfit >= 0 ? "bg-green-600" : "bg-orange-600"}
          isProfit
        />
      </div>

      {/* Profit & Loss Summary */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Profit & Loss — {props.periodLabel}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Income side */}
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">Income</p>
              {[
                { label: "Sales (Revenue)", value: props.salesTotal },
                { label: "Closing Stock", value: props.closingStock },
                { label: "Direct Incomes", value: props.directIncTotal },
                { label: "Indirect Incomes", value: props.indirectIncTotal },
              ].map(({ label, value }) => (
                <div key={label} className="flex justify-between text-sm">
                  <span className="text-muted-foreground">{label}</span>
                  <span className="text-success-soft-foreground font-mono">{formatAmount(value)}</span>
                </div>
              ))}
              <Separator className="my-2" />
              <div className="flex justify-between text-sm font-semibold">
                <span>Total Income</span>
                <span className="text-success-soft-foreground font-mono">{formatAmount(props.totalIncome)}</span>
              </div>
            </div>

            {/* Expense side */}
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">Expenses</p>
              {[
                { label: "Opening Stock", value: props.openingStock },
                { label: "Purchases", value: props.purchasesTotal },
                { label: "Direct Expenses", value: props.directExpTotal },
                { label: "Indirect Expenses", value: props.indirectExpTotal },
              ].map(({ label, value }) => (
                <div key={label} className="flex justify-between text-sm">
                  <span className="text-muted-foreground">{label}</span>
                  <span className="text-destructive-soft-foreground font-mono">{formatAmount(value)}</span>
                </div>
              ))}
              <Separator className="my-2" />
              <div className="flex justify-between text-sm font-semibold">
                <span>Total Expenses</span>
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
            <span>{props.netProfit >= 0 ? "Net Profit" : "Net Loss"}</span>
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
          <p className="text-xs text-muted-foreground">
            Sales revenue uses the workbook calculation (POS sales plus applicable non-POS income). The Sales account
            rows show ledger movements; their sum may differ from that revenue total.
          </p>
          <AccountSection
            title="Sales"
            accounts={props.rp?.salesAccounts?.accounts || []}
            total={props.salesTotal}
            type="income"
            badgeColor="bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300"
          />
          <AccountSection
            title="Purchases"
            accounts={props.lp?.purchaseAccounts?.accounts || []}
            total={props.purchasesTotal}
            type="expense"
            badgeColor="bg-destructive-soft text-destructive-soft-foreground"
          />
          <AccountSection
            title="Direct Incomes"
            accounts={props.rp?.directIncomes?.accounts || []}
            total={props.directIncTotal}
            type="income"
            badgeColor="bg-success-soft text-success-soft-foreground"
          />
          <AccountSection
            title="Direct Expenses"
            accounts={props.lp?.directExpenses?.accounts || []}
            total={props.directExpTotal}
            type="expense"
            badgeColor="bg-warning-soft text-warning-soft-foreground"
          />
          <AccountSection
            title="Indirect Incomes"
            accounts={props.rp?.indirectIncomes?.accounts || []}
            total={props.indirectIncTotal}
            type="income"
            badgeColor="bg-cyan-100 text-cyan-800 dark:bg-cyan-900/40 dark:text-cyan-300"
          />
          <AccountSection
            title="Indirect Expenses"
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
      <CardTitle className="text-base">Account Breakdown</CardTitle>
    </CardHeader>
  );
}
