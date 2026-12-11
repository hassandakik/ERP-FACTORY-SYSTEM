import { useQuery } from "@tanstack/react-query";
import Decimal from "decimal.js";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { apiRequest } from "@/lib/queryClient";
import { calculateErpOperatingBridge, differenceErpReconciliation } from "@shared/erpNetPositionReconciliation";
import type { NetProfitData } from "../../netprofitdetails/NetProfitDetailsTypes";
import { formatSignedSmartCurrency } from "../accountMath";

type ReconciliationRow = { label: string; value: number | null; total?: boolean };
const money = (value: Decimal.Value) => new Decimal(value).toDecimalPlaces(2).toNumber();
const diff = (a: number, b: number) => money(new Decimal(a).minus(b));
const previousDay = (iso: string) => {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
};

async function snapshot(date: string | null): Promise<NetProfitData> {
  const suffix = date ? `&toDate=${encodeURIComponent(date)}` : "";
  const response = await apiRequest("GET", `/api/stats/net-profit?reconcile=1${suffix}`);
  if (!response.ok) throw new Error("Could not load Net Position");
  return response.json();
}

/** Reuse Net Position's actual reporting basis. The expense table is a
 * management view, not the authority for total assets minus liabilities. */
export function AnalyticsNetPositionReconciliation({
  companyId,
  startDate,
  endDate,
  analyticsOperatingExpenses,
}: {
  companyId: number;
  startDate: string | null;
  endDate: string | null;
  analyticsOperatingExpenses: number;
}) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["/api/stats/net-profit", companyId, "analytics-reconciliation", startDate, endDate],
    queryFn: async () => {
      const closing = await snapshot(endDate);
      if (!startDate) return closing;
      const opening = await snapshot(previousDay(startDate));
      const settlement = (report: NetProfitData) =>
        report.expenses.accounts
          .filter((account) => account.code === "SUPPLIER_SETTLEMENT_VARIANCE")
          .reduce((sum, account) => new Decimal(sum).plus(account.value).toNumber(), 0);
      // Only the fields consumed by the reconciliation panel are period-diffed.
      return {
        ...closing,
        incomeTotal: diff(closing.incomeTotal, opening.incomeTotal),
        expensesTotal: diff(closing.expensesTotal, opening.expensesTotal),
        netPosition: diff(closing.netPosition, opening.netPosition),
        erpReconciliation: differenceErpReconciliation(closing.erpReconciliation, opening.erpReconciliation),
        expenses: {
          ...closing.expenses,
          accounts: [
            {
              name: "Supplier Settlement / Invoice Variance",
              code: "SUPPLIER_SETTLEMENT_VARIANCE",
              category: "Indirect Expense",
              value: diff(settlement(closing), settlement(opening)),
            },
          ],
        },
      };
    },
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });

  const source = data?.erpReconciliation;
  if (isLoading)
    return (
      <Card className="p-4">
        <Skeleton className="h-24 w-full" />
      </Card>
    );
  if (isError || !data || !source)
    return (
      <Card className="p-4 text-sm text-destructive" role="alert">
        Net Position reconciliation unavailable. Refresh to retry.
      </Card>
    );
  if (!source.periodicInventory)
    return (
      <Card className="p-4 text-sm text-muted-foreground">
        This company uses a different inventory accounting basis. Use the balance sheet for Net Position.
      </Card>
    );
  const bridge = calculateErpOperatingBridge(source, data);
  const settlement = data.expenses.accounts
    .filter((account) => account.code === "SUPPLIER_SETTLEMENT_VARIANCE")
    .reduce((sum, account) => new Decimal(sum).plus(account.value).toNumber(), 0);
  // Explain the difference between the expense table and the actual Net
  // Position report basis explicitly rather than silently adjusting the total.
  const expenseBasisDifference = diff(analyticsOperatingExpenses, data.expensesTotal);
  const operatingWithoutSettlement = diff(analyticsOperatingExpenses, settlement);
  const rows: ReconciliationRow[] = [
    { label: "Cost Profit", value: bridge.costProfit },
    { label: "Operating Expenses", value: -operatingWithoutSettlement },
    { label: "Supplier Settlement Difference (posted)", value: -settlement },
    ...(expenseBasisDifference !== 0
      ? [{ label: "Expense Report Basis Difference", value: expenseBasisDifference }]
      : []),
    { label: "Stock Mixing Adjustment", value: source.stockMixingAdjustment },
    { label: "Supplier Settlement Difference (unposted)", value: source.unpostedSupplierOpeningDifference ?? null },
    { label: "Inventory Cost-Basis Difference", value: source.inventoryCostBasisDifference ?? null },
    { label: "Other Income / Returns", value: bridge.otherIncome },
    ...(bridge.containerCostCorrectionEffect !== 0
      ? [{ label: "Dated Container Cost Corrections", value: bridge.containerCostCorrectionEffect }]
      : []),
    ...(bridge.advanceDeductionEffect !== 0
      ? [{ label: "Salary Advances Recovered Through Deductions", value: bridge.advanceDeductionEffect }]
      : []),
    { label: "Unexplained / Other Movements", value: bridge.otherBalanceSheetMovements },
    { label: startDate ? "Net Position Change" : "Net Position", value: data.netPosition, total: true },
  ];
  const dated = !!(startDate || endDate);
  const stale = (data as NetProfitData & { _dashboardData?: { status?: string } })._dashboardData?.status === "stale";
  const provisional =
    stale ||
    data.currency?.totalsProvisional === true ||
    source.inventoryCostBasisDifference == null ||
    source.legacyMixingLineCount > 0 ||
    source.missingMixingDocumentCount > 0;
  return (
    <Card className="p-5 space-y-3" data-testid="analytics-net-position-reconciliation">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold">Net Position Reconciliation</h3>
          <p className="text-xs text-muted-foreground">
            {startDate ? "Change over selected period" : endDate ? "As of selected end date" : "All time"}
          </p>
        </div>
        <RowsExportMenu
          title="Net Position Reconciliation"
          period={{ from: startDate ?? undefined, to: endDate ?? undefined }}
          rows={rows.filter((row) => !row.total)}
          columns={[
            { header: "Component", value: (row) => row.label },
            { header: "Amount", value: (row) => row.value ?? null, type: "number" },
          ]}
          footer={[startDate ? "Net Position Change" : "Net Position", data.netPosition]}
          resource="erp.analytics"
          data-testid="button-export-net-position-reconciliation"
        />
      </div>
      <Table mobileLayout="cards">
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.label} className={row.total ? "font-semibold bg-muted/40" : undefined}>
              <TableCell className="text-sm">{row.label}</TableCell>
              <TableCell
                className={`text-end font-mono tabular-nums ${row.value != null && row.value < 0 ? "text-destructive" : ""}`}
              >
                {row.value == null ? "—" : formatSignedSmartCurrency(row.value)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {bridge.otherBalanceSheetMovements !== 0 && (
        <p className="text-xs text-destructive" role="status">
          Unexplained or other movements remain. Do not book a balancing entry to force a match.
        </p>
      )}
      {provisional && (
        <p className="text-xs text-muted-foreground">
          {stale ? "Net Position is using a previous snapshot; refresh before reconciling. " : ""}
          {dated ? "Live-only cost and opening evidence is unavailable for historical snapshots. " : ""}
          {source.legacyMixingLineCount > 0 ? "Legacy mixing lines use stored document cost. " : ""}
          {source.missingMixingDocumentCount > 0 ? "Some mixing vouchers lack stock lines. " : ""}
          {data.currency?.totalsProvisional ? "Historical currency evidence is provisional. " : ""}
          {source.inventoryQuantityMismatchCount ? "Inventory quantities require review. " : ""}A dash means the source
          is unavailable or not applicable, not a zero expense.
        </p>
      )}
      {source.unpostedSupplierOpeningDifference != null && (
        <p className="text-xs text-muted-foreground">
          Supplier opening difference is identified but has not been posted as an expense.
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Reconciliation only; inventory and posted expenses are not deducted twice.
      </p>
    </Card>
  );
}
