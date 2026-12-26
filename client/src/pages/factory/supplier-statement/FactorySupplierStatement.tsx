import { statementContainerColumns, brokerCommissionColumns } from "./supplierStatementExports";
import { FileText, TrendingUp } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import type { CurrencyGroup } from "../factory-suppliers/factorySupplierTypes";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber } from "@/lib/formatNumber";
import {
  FactorySupplierStatementCardSection,
  useFactorySupplierStatementState,
  type StatementRow,
} from "./useFactorySupplierStatementState";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { FactorySupplierCurrencyGroupCard } from "./FactorySupplierCurrencyGroupCard";
import { FactorySupplierStatementUsdEstimate } from "./FactorySupplierStatementUsdEstimate";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { brokerCommissionTableColumns } from "./brokerCommissionColumns";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog, FactorySuppliersMessage } from "@/i18n/catalog/factory-suppliers";

export default function FactorySupplierStatement() {
  const { t, tNode } = useModuleTranslation(factorySuppliersCatalog);
  const {
    suppliersFailed,
    refetchSuppliers,
    statementError,
    refetchStatement,
    companyId,
    currenciesInStatement,
    estimatedRates,
    estimatedUsdTotal,
    formatDisplayDate,
    getRate,
    isAdmin,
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
    t("factory-suppliers.commissionEarned")
  );

  const renderStatement = () =>
    statement &&
    !statementLoading && (
      <>
        {statement.currencyGroups?.map((group: CurrencyGroup) => {
          const { groupTotalValue, groupCommission, groupNetToSupplier, groupPaid, groupOutstanding } =
            supplierAmounts(group);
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

        {noGroups(statement.currencyGroups) && (
          <EmptyState icon={FileText} title={t("factory-suppliers.noContainersFoundFor")} />
        )}

        {statement.brokerContainers && statement.brokerContainers.length > 0 && (
          <Card>
            {renderBrokerHeader()}
            <CardContent>
              {brokerRules.controls}
              <div className="table-responsive">
                <Table mobileLayout="cards">
                  {renderTableHeader()}
                  <TableBody>
                    {brokerRules.noMatches && (
                      <TableRow>
                        <TableCell colSpan={6} className="py-6 text-center text-muted-foreground">
                          {t("factory-suppliers.noContainersMatchThe")}
                        </TableCell>
                      </TableRow>
                    )}
                    {brokerRules.filteredRows.map((c: StatementRow) => renderTableRow(c, formatDisplayDate))}
                  </TableBody>
                </Table>
              </div>
              <div className="mt-3 flex justify-end">
                <div className="text-sm font-medium">
                  {tNode("factory-suppliers.totalCommissionEarned", {
                    totalBrokerCommission: <BrokerCommissionTotalSection statement={statement} />,
                  })}
                </div>
              </div>
              <p className="text-xs text-muted-foreground mt-2">{t("factory-suppliers.thisIsCommissionEarned")}</p>
            </CardContent>
          </Card>
        )}
      </>
    );
  const renderRowsExportMenu = () => (
    <PageHeader
      title={t("factory-suppliers.supplierStatement")}
      subtitle={t("factory-suppliers.multiCurrencySupplierAccount")}
    >
      {statement && !statementLoading && (
        <SupplierStatementSection
          suppliers={suppliers}
          supplierId={supplierId}
          statement={statement}
          formatDisplayDate={formatDisplayDate}
        />
      )}
    </PageHeader>
  );
  return (
    <div className="space-y-6">
      <div>{renderRowsExportMenu()}</div>
      <FactorySupplierStatementCardSection
        companyId={companyId}
        setSupplierId={setSupplierId}
        supplierId={supplierId}
        suppliers={suppliers}
        suppliersLoading={suppliersLoading}
      />

      {statementLoading && <LoadingState title={t("factory-suppliers.loadingStatement")} />}

      {statementError && !statement && !statementLoading && (
        <ErrorState onAction={() => void refetchStatement()} actionLabel={t("factory-suppliers.tryAgain")} />
      )}

      {renderStatement()}

      {suppliersFailed && (
        <ErrorState onAction={() => void refetchSuppliers()} actionLabel={t("factory-suppliers.tryAgain")} />
      )}

      {!supplierId && (
        <Card>
          <CardContent className="pt-6">
            <div className="text-center py-8">
              <FileText className="mx-auto h-10 w-10 text-muted-foreground" />
              <p className="text-sm text-muted-foreground mt-3">{t("factory-suppliers.selectASupplierTo")}</p>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function renderTableRow(
  c: StatementRow,
  formatDisplayDate: ReturnType<typeof useFactorySupplierStatementState>["formatDisplayDate"]
) {
  return (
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
      <TableCell className="text-end text-muted-foreground text-sm">{c.commissionCurrencyCode || "USD"}</TableCell>
    </TableRow>
  );
}

function renderTableHeader() {
  return (
    <TableHeader className="sticky top-0 z-30 bg-background">
      <TableRow>
        <TableHead>
          <FactorySuppliersMessage k="factory-suppliers.container" />
        </TableHead>
        <TableHead>
          <FactorySuppliersMessage k="factory-suppliers.purchaseSupplier" />
        </TableHead>
        <TableHead>
          <FactorySuppliersMessage k="factory-suppliers.date" />
        </TableHead>
        <TableHead>
          <FactorySuppliersMessage k="factory-suppliers.status" />
        </TableHead>
        <TableHead className="text-end">
          <FactorySuppliersMessage k="factory-suppliers.commissionEarned2" />
        </TableHead>
        <TableHead className="text-end">
          <FactorySuppliersMessage k="factory-suppliers.currency" />
        </TableHead>
      </TableRow>
    </TableHeader>
  );
}
function supplierAmounts(group: CurrencyGroup) {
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
  return { groupTotalValue, groupCommission, groupNetToSupplier, groupPaid, groupOutstanding };
}
function renderBrokerHeader() {
  return (
    <CardHeader>
      <CardTitle className="flex items-center gap-2">
        <TrendingUp className="h-5 w-5 text-muted-foreground" />
        <FactorySuppliersMessage k="factory-suppliers.commissionEarnedAsBroker" />
      </CardTitle>
      <p className="text-sm text-muted-foreground">
        <FactorySuppliersMessage
          k="factory-suppliers.containersWhereThisSupplier"
          params={{
            em: (
              <em>
                <FactorySuppliersMessage k="factory-suppliers.another" />
              </em>
            ),
          }}
        />
      </p>
    </CardHeader>
  );
}
function noGroups(groups: readonly unknown[] | null | undefined) {
  return !groups || groups.length === 0;
}

function BrokerCommissionTotalSection({
  statement,
}: {
  statement: ReturnType<typeof useFactorySupplierStatementState>["statement"];
}) {
  return (
    <span className="font-mono text-success-soft-foreground" data-testid="text-broker-commission-total">
      {formatNumber(parseFloat(statement.summary?.totalBrokerCommission || "0"))}
    </span>
  );
}

function SupplierStatementSection({
  suppliers,
  supplierId,
  statement,
  formatDisplayDate,
}: {
  suppliers: ReturnType<typeof useFactorySupplierStatementState>["suppliers"];
  supplierId: ReturnType<typeof useFactorySupplierStatementState>["supplierId"];
  statement: ReturnType<typeof useFactorySupplierStatementState>["statement"];
  formatDisplayDate: ReturnType<typeof useFactorySupplierStatementState>["formatDisplayDate"];
}) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  return (
    <RowsExportMenu
      title={t("factory-suppliers.supplierStatement")}
      filters={[
        {
          label: t("factory-suppliers.supplier"),
          value: suppliers.find((s) => String(s.id) === supplierId)?.name ?? supplierId,
        },
      ]}
      sheetName={t("factory-suppliers.containers4", {
        currencyCode: String(statement.currencyGroups?.[0]?.currencyCode ?? "USD"),
      })}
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
  );
}
