import { useMemo } from "react";
import { EmptyState } from "@/components/ui/page-state";
import { Button } from "@/components/ui/button";
import { Package } from "lucide-react";
import { formatUsd } from "@/lib/moneyDisplay";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import type { SupplierStatementRowsProps, StatementExportRow } from "./SupplierStatementRowsTypes";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { FilterNoMatchesMessage } from "@/pages/stock-ledger/columnFilterParts";
import { supplierLedgerColumns } from "./supplierStatementColumns";
import { SupplierStatementSummaryCards } from "./SupplierStatementSummaryCards";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog, factorySuppliersText } from "@/i18n/catalog/factory-suppliers";
import { DataTable } from "@/components/ui/data-table";
import { ledgerColumns } from "./supplierLedgerTableColumns";

function supplierClosingBalanceLabel(
  currencyTotals: SupplierStatementRowsProps["currencyTotals"],
  fmtCcAmt: (currency: string, amount: number) => string
) {
  return (
    Object.entries(currencyTotals)
      .filter(([, value]) => Math.abs(value) > 0.005)
      .map(([cc, value]) => fmtCcAmt(cc, value) + (value > 0 ? " CR" : " DR"))
      .join(" / ") || "—"
  );
}

export function SupplierStatementRows({
  statementData,
  primaryCc,
  sfTotalPurchases,
  sfTotalPayments,
  sfPurchasesQty,
  sfTxCount,
  currencyTotals,
  statDateFilter,
  filterScope,
  setStatDateFilter,
  displayedRows,
  balanceByKey,
  formatDate,
  formatNum,
  typeBadge,
  statusDisplayLabel,
}: SupplierStatementRowsProps) {
  const { t, tNode } = useModuleTranslation(factorySuppliersCatalog);
  const columns = useMemo(() => supplierLedgerColumns(statusDisplayLabel), [statusDisplayLabel]);
  const rules = useToolbarColumnRules(
    displayedRows,
    columns,
    filterScope,
    "factory-supplier-ledger",
    t("factory-suppliers.accountLedger")
  );
  if (displayedRows.length === 0 && statDateFilter === "all")
    return <EmptyState icon={Package} title={t("factory-suppliers.noActivityYet")} />;

  const fmtCcAmt = (cc: string, amt: number) =>
    cc !== "USD" ? `${cc} ${formatNum(String(Math.abs(amt).toFixed(2)))}` : formatUsd(Math.abs(amt), 2);

  const finalBalanceStr = supplierClosingBalanceLabel(currencyTotals, fmtCcAmt);

  return (
    <div className="space-y-3">
      <SupplierStatementSummaryCards
        totalPurchases={fmtCcAmt(primaryCc, sfTotalPurchases)}
        totalPayments={fmtCcAmt(primaryCc, sfTotalPayments)}
        purchasesQty={sfPurchasesQty}
        txCount={sfTxCount}
        balance={finalBalanceStr}
      />

      <div className="flex items-center gap-1.5 flex-wrap">
        {(["all", "today", "yesterday", "this_month", "this_year"] as const).map((f) => (
          <Button
            key={f}
            variant={statDateFilter === f ? "default" : "outline"}
            size="sm"
            onClick={() => setStatDateFilter(f)}
            data-testid={`button-stat-date-filter-${f}`}
          >
            {f === "all"
              ? t("factory-suppliers.all")
              : f === "today"
                ? t("factory-suppliers.today")
                : f === "yesterday"
                  ? t("factory-suppliers.yesterday")
                  : f === "this_month"
                    ? t("factory-suppliers.thisMonth")
                    : t("factory-suppliers.thisYear")}
          </Button>
        ))}
        {statDateFilter !== "all" && (
          <span className="ms-1 text-xs text-muted-foreground">
            {tNode("factory-suppliers.results", { count: Number(sfTxCount), sfTxCount })}
          </span>
        )}
        <RowsExportMenu<StatementExportRow>
          title={t("factory-suppliers.supplierStatement")}
          filters={[{ label: t("factory-suppliers.supplier"), value: statementData.supplier.name }]}
          rows={[
            ...displayedRows.map((row) => {
              const balEntry = balanceByKey[row.key];
              const bal = balEntry?.bal ?? 0;
              const ledgerSide =
                row.type === "purchase" || row.type === "freight" || row.type === "commission"
                  ? " CR"
                  : row.type === "payment"
                    ? " DR"
                    : "";
              const resolveBalCrDr = () => (bal > 0 ? " CR" : bal < 0 ? " DR" : "");
              return {
                date: formatDate(row.date || ""),
                type: row.type.toUpperCase(),
                reference: row.ref,
                status: row.status ? statusDisplayLabel(row.status) : "",
                detail: row.detail ?? "",
                amount:
                  (!ledgerSide && row.amountIsNeg ? "−" : "") +
                  row.amount +
                  (row.optional ? ` (${factorySuppliersText("factory-suppliers.optional3")})` : ledgerSide),
                balance: fmtCcAmt(balEntry?.cc ?? row.rowCc, bal) + resolveBalCrDr(),
              };
            }),
            ...Object.entries(currencyTotals)
              .filter(([, v]) => v !== 0)
              .map(([cc, total]) => ({
                date: factorySuppliersText("factory-suppliers.netBalance2", { cc }),
                type: "",
                reference: "",
                status: "",
                detail: "",
                amount: "",
                balance: fmtCcAmt(cc, total) + (total > 0 ? " CR" : total < 0 ? " DR" : ""),
              })),
          ]}
          columns={[
            { header: t("factory-suppliers.date"), value: (row) => row.date },
            { header: t("factory-suppliers.type"), value: (row) => row.type },
            { header: t("factory-suppliers.reference"), value: (row) => row.reference },
            { header: t("factory-suppliers.status"), value: (row) => row.status },
            { header: t("factory-suppliers.detail"), value: (row) => row.detail },
            { header: t("factory-suppliers.amount2"), value: (row) => row.amount },
            { header: t("factory-suppliers.balance"), value: (row) => row.balance },
          ]}
          resource="factory.accounting"
          className="ms-auto"
          data-testid="button-export-supplier-statement"
        />
      </div>
      {rules.controls}
      <DataTable
        columns={ledgerColumns({
          balanceByKey,
          currencyTotals,
          fmtCcAmt,
          formatDate,
          statusLabel: statusDisplayLabel,
          typeBadge,
        })}
        rows={rules.filteredRows}
        rowKey={(row) => row.key}
        rowProps={(row) => ({ "data-testid": `row-ledger-${row.key}` })}
        emptyMessage={<FilterNoMatchesMessage />}
        footerWhenEmpty
      />
      {Object.entries(currencyTotals).some(([, v]) => v < -0.005) && (
        <OverpaymentDetectedSection currencyTotals={currencyTotals} fmtCcAmt={fmtCcAmt} />
      )}
    </div>
  );
}

function OverpaymentDetectedSection({
  currencyTotals,
  fmtCcAmt,
}: {
  currencyTotals: SupplierStatementRowsProps["currencyTotals"];
  fmtCcAmt: (cc: string, amt: number) => string;
}) {
  const { t, tNode } = useModuleTranslation(factorySuppliersCatalog);
  return (
    <div className="mt-3 rounded-md border border-warning bg-warning-soft px-4 py-3 flex flex-col gap-1">
      <p className="text-sm font-semibold text-warning-soft-foreground">{t("factory-suppliers.overpaymentDetected")}</p>
      {Object.entries(currencyTotals)
        .filter(([, v]) => v < -0.005)
        .map(([cc, total]) => (
          <p key={cc} className="text-sm text-warning-soft-foreground tabular-nums">
            {tNode("factory-suppliers.overpaidExcessCreditOn", { fmtCcAmt: fmtCcAmt(cc, Math.abs(total)), cc })}
          </p>
        ))}
    </div>
  );
}
