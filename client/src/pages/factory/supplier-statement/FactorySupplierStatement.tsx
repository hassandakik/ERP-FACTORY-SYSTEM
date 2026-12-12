import { FileText, TrendingUp } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu, type RowsExportColumn } from "@/components/export/RowsExportMenu";
import type { CurrencyGroup } from "../factory-suppliers/factorySupplierTypes";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber } from "@/lib/formatNumber";
import {
  FactorySupplierStatementCardSection,
  getRowTotalOwed,
  rowCommissionDisplay,
  rowUsesCanonical,
  useFactorySupplierStatementState,
  type StatementRow,
} from "./useFactorySupplierStatementState";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { FactorySupplierCurrencyGroupCard } from "./FactorySupplierCurrencyGroupCard";
import { FactorySupplierStatementUsdEstimate } from "./FactorySupplierStatementUsdEstimate";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { brokerCommissionTableColumns } from "./brokerCommissionColumns";

type FormatDate = (date: string) => string;
type StatementColumns = RowsExportColumn<StatementRow>[];

/** Columns of a currency group's container table, as the page shows them. */
function statementContainerColumns(formatDate: FormatDate): StatementColumns {
  return [
    { header: "Container", value: (c) => c.containerNumber },
    { header: "Date", value: (c) => (c.date ? formatDate(c.date) : null) },
    { header: "Origin", value: (c) => c.origin },
    { header: "Status", value: (c) => c.status },
    { header: "Kg", value: (c) => parseFloat(c.actualReceivedKg || c.totalKg || "0"), type: "number" },
    { header: "Rate", value: (c) => parseFloat(c.ratePerKg || "0"), type: "number" },
    { header: "Goods Value", value: (c) => parseFloat(c.value), type: "number" },
    { header: "Commission", value: (c) => rowCommissionDisplay(c).amount || null, type: "number" },
    {
      header: "Commission Currency",
      value: (c) => (rowCommissionDisplay(c).amount > 0 ? rowCommissionDisplay(c).currency : null),
    },
    {
      header: "Commission Basis",
      value: (c) => (rowCommissionDisplay(c).amount > 0 ? (rowUsesCanonical(c) ? "canonical" : "est.") : null),
    },
    { header: "Total Owed", value: (c) => getRowTotalOwed(c), type: "number" },
    { header: "Total Basis", value: (c) => (rowUsesCanonical(c) ? "all-in" : "est.") },
  ];
}

/** Columns of the "Commission Earned (as Broker)" table. */
function brokerCommissionColumns(formatDate: FormatDate): StatementColumns {
  return [
    { header: "Container", value: (c) => c.containerNumber },
    { header: "Purchase Supplier", value: (c) => c.supplierName },
    { header: "Date", value: (c) => (c.arrivalDate ? formatDate(c.arrivalDate) : null) },
    { header: "Status", value: (c) => c.status },
    { header: "Commission Earned", value: (c) => parseFloat(c.commissionAmount || "0"), type: "number" },
    { header: "Currency", value: (c) => c.commissionCurrencyCode || "USD" },
  ];
}

// ─── Component ───────────────────────────────────────────────────────────────

export default function FactorySupplierStatement() {
  const {
    statementError,
    refetchStatement,
    companies,
    companyId,
    currenciesInStatement,
    estimatedRates,
    estimatedUsdTotal,
    formatDisplayDate,
    getRate,
    isAdmin,
    setCompanyId,
    setEstimatedRates,
    setSupplierId,
    statement,
    statementLoading,
    supplierId,
    suppliers,
    suppliersLoading,
  } = useFactorySupplierStatementState();
  const brokerRules = useToolbarColumnRules(
    (statement?.brokerContainers ?? []) as StatementRow[],
    brokerCommissionTableColumns,
    `factory-broker-commission:${companyId ?? "none"}:${supplierId || "none"}`,
    "factory-broker-commission",
    "Commission earned"
  );

  return (
    <div className="space-y-6">
      <div>
        <PageHeader title="Supplier Statement" subtitle="Multi-currency supplier account statement">
          {statement && !statementLoading && (
            <RowsExportMenu
              title="Supplier Statement"
              filters={[
                { label: "Supplier", value: suppliers.find((s) => String(s.id) === supplierId)?.name ?? supplierId },
              ]}
              sheetName={`${statement.currencyGroups?.[0]?.currencyCode ?? "USD"} Containers`}
              rows={(statement.currencyGroups?.[0]?.containers ?? []) as StatementRow[]}
              columns={statementContainerColumns(formatDisplayDate)}
              extraSheets={[
                ...((statement.currencyGroups ?? []) as CurrencyGroup[]).slice(1).map((group) => ({
                  name: `${group.currencyCode} Containers`,
                  rows: group.containers as StatementRow[],
                  columns: statementContainerColumns(formatDisplayDate),
                })),
                ...(statement.brokerContainers?.length
                  ? [
                      {
                        name: "Commission Earned",
                        rows: statement.brokerContainers as StatementRow[],
                        columns: brokerCommissionColumns(formatDisplayDate),
                      },
                    ]
                  : []),
              ]}
              resource="factory.accounting"
              data-testid="button-export-supplier-statement"
            />
          )}
        </PageHeader>
      </div>

      <FactorySupplierStatementCardSection
        companies={companies}
        companyId={companyId}
        setCompanyId={setCompanyId}
        setSupplierId={setSupplierId}
        supplierId={supplierId}
        suppliers={suppliers}
        suppliersLoading={suppliersLoading}
      />

      {statementLoading && <LoadingState title="Loading statement..." />}

      {statementError && !statement && !statementLoading && (
        <ErrorState onAction={() => void refetchStatement()} actionLabel="Try again" />
      )}

      {statement && !statementLoading && (
        <>
          {statement.currencyGroups?.map((group: CurrencyGroup) => {
            // Goods value owed to this supplier (before commission deduction)
            const groupTotalValue = parseFloat(group.totalValue || "0");
            // Effective commission — what goes to the BROKER, deducted from supplier payment
            const groupCommission = parseFloat(group.totalCommission || group.totalDirectCommission || "0");
            // Net owed to this goods supplier = goods − broker commission
            const groupNetToSupplier = groupTotalValue - groupCommission;
            // Already-paid amount
            const groupPaid = parseFloat(group.totalPaid || "0");
            // Outstanding = netPayable from backend (cross-checked)
            const groupOutstanding = parseFloat(group.netPayable || "0");

            return (
              <FactorySupplierCurrencyGroupCard
                key={group.currencyCode}
                group={group}
                formatDisplayDate={formatDisplayDate}
                groupTotalValue={groupTotalValue}
                groupCommission={groupCommission}
                groupNetToSupplier={groupNetToSupplier}
                groupPaid={groupPaid}
                groupOutstanding={groupOutstanding}
                filterScope={`${companyId ?? ""}:${supplierId}`}
              />
            );
          })}

          {isAdmin && statement.currencyGroups?.length > 0 && (
            <FactorySupplierStatementUsdEstimate
              currenciesInStatement={currenciesInStatement}
              estimatedRates={estimatedRates}
              setEstimatedRates={setEstimatedRates}
              statement={statement}
              getRate={getRate}
              estimatedUsdTotal={estimatedUsdTotal}
            />
          )}

          {(!statement.currencyGroups || statement.currencyGroups.length === 0) && (
            <EmptyState icon={FileText} title="No containers found for this supplier." />
          )}

          {statement.brokerContainers && statement.brokerContainers.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <TrendingUp className="h-5 w-5 text-muted-foreground" />
                  Commission Earned (as Broker)
                </CardTitle>
                <p className="text-sm text-muted-foreground">
                  Containers where this supplier earns commission as broker on <em>another</em> supplier's goods. This
                  is a separate obligation and does not overlap with the goods payable above.
                </p>
              </CardHeader>
              <CardContent>
                {brokerRules.controls}
                <div className="table-responsive">
                  <Table mobileLayout="cards">
                    <TableHeader className="sticky top-0 z-30 bg-background">
                      <TableRow>
                        <TableHead>Container</TableHead>
                        <TableHead>Purchase Supplier</TableHead>
                        <TableHead>Date</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-end">Commission Earned</TableHead>
                        <TableHead className="text-end">Currency</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {brokerRules.noMatches && (
                        <TableRow>
                          <TableCell colSpan={6} className="py-6 text-center text-muted-foreground">
                            No containers match the column filters.
                          </TableCell>
                        </TableRow>
                      )}
                      {brokerRules.filteredRows.map((c: StatementRow) => (
                        <TableRow key={c.id} data-testid={`row-broker-container-${c.id}`}>
                          <TableCell className="font-mono font-medium">{c.containerNumber}</TableCell>
                          <TableCell className="text-muted-foreground text-sm">{c.supplierName || "—"}</TableCell>
                          <TableCell className="text-muted-foreground text-sm">
                            {c.arrivalDate ? formatDisplayDate(c.arrivalDate) : "—"}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline">{c.status}</Badge>
                          </TableCell>
                          <TableCell className="text-end font-mono font-medium text-success-soft-foreground">
                            {formatNumber(parseFloat(c.commissionAmount || "0"))}
                          </TableCell>
                          <TableCell className="text-end text-muted-foreground text-sm">
                            {c.commissionCurrencyCode || "USD"}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <div className="mt-3 flex justify-end">
                  <div className="text-sm font-medium">
                    Total Commission Earned:{" "}
                    <span className="font-mono text-success-soft-foreground" data-testid="text-broker-commission-total">
                      {formatNumber(parseFloat(statement.summary?.totalBrokerCommission || "0"))}
                    </span>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground mt-2">
                  This is commission earned by acting as broker on another supplier's container. It is a separate
                  receivable and does not affect the goods payable shown above. The two sections never overlap.
                </p>
              </CardContent>
            </Card>
          )}
        </>
      )}

      {!statement && !statementLoading && supplierId && (
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Failed to load statement.</p>
          </CardContent>
        </Card>
      )}

      {!supplierId && (
        <Card>
          <CardContent className="pt-6">
            <div className="text-center py-8">
              <FileText className="mx-auto h-10 w-10 text-muted-foreground" />
              <p className="text-sm text-muted-foreground mt-3">Select a supplier to view their statement.</p>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
