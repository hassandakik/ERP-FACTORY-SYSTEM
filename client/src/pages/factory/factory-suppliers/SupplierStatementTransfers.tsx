// Extracted from ./SupplierStatement.tsx
import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { ArrowRightLeft, BookOpen, ChevronDown, Trash2 } from "lucide-react";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { FilterNoMatchesMessage } from "@/pages/stock-ledger/columnFilterParts";
import type { FxTransfer, StatementResponse } from "./factorySupplierTypes";
import type { SupplierStatementLedgerData } from "./SupplierStatementRowsTypes";
import { fxTransferColumns, fxTransferDirection } from "./supplierStatementColumns";
import { useCompany } from "@/contexts/CompanyContext";
import { SupplierStatementRows } from "./SupplierStatementRows";
import type { SupplierStatementProps } from "./SupplierStatement";
import { activationProps } from "@/lib/keyboardActivation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog, factorySuppliersText } from "@/i18n/catalog/factory-suppliers";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { formatUsdOrZero } from "@/lib/moneyDisplay";

interface SupplierFxSettlementLogProps {
  fxTransfers: FxTransfer[];
  statementSupplierId: number;
  /** Company and supplier; a change starts with no rules. */
  filterScope: string;
  collapsed: boolean;
  toggleStmtSection: SupplierStatementProps["toggleStmtSection"];
  formatDate: SupplierStatementProps["formatDate"];
  formatNum: SupplierStatementProps["formatNum"];
  canChangeExistingRecords: boolean;
  wrapAdminAction: SupplierStatementProps["wrapAdminAction"];
  deleteFxTransferMutation: FxTransferDeletion;
}

/** The part of the delete mutation an FX transfer row uses. */
type FxTransferDeletion = Pick<SupplierStatementProps["deleteFxTransferMutation"], "mutate" | "isPending">;

type FxTransferRowProps = Pick<
  SupplierFxSettlementLogProps,
  | "statementSupplierId"
  | "formatDate"
  | "formatNum"
  | "canChangeExistingRecords"
  | "wrapAdminAction"
  | "deleteFxTransferMutation"
>;

function fxTransferTableColumns({
  statementSupplierId,
  formatDate,
  formatNum,
  canChangeExistingRecords,
  wrapAdminAction,
  deleteFxTransferMutation,
}: FxTransferRowProps): DataTableColumn<FxTransfer>[] {
  const t = factorySuppliersText;
  return [
    {
      id: "date",
      header: t("factory-suppliers.date"),
      width: "8rem",
      className: "text-sm",
      cell: (f) => formatDate(f.date),
    },
    {
      id: "type",
      header: t("factory-suppliers.type"),
      className: "text-sm",
      cell: (f) => (
        <>
          {fxTransferDirection(f, statementSupplierId)}
          {f.sourceType && <span className="ms-1 opacity-60">({f.sourceType})</span>}
        </>
      ),
    },
    {
      id: "from",
      header: t("factory-suppliers.from"),
      numeric: true,
      className: "text-sm",
      cell: (f) => {
        const displayRate = parseFloat(f.fxRateToUsd) > 0 ? 1 / parseFloat(f.fxRateToUsd) : 0;
        return `${f.fromCurrencyCode} ${formatNum(f.fromAmount)} @ ${displayRate.toFixed(4)}`;
      },
    },
    {
      id: "costUsd",
      header: t("factory-suppliers.costUsd"),
      numeric: true,
      className: "text-sm font-bold",
      cell: (f) => formatUsdOrZero(f.toAmountUsd),
    },
    {
      id: "actions",
      header: "",
      label: t("factory-suppliers.actions"),
      width: "3rem",
      align: "end",
      phone: "actions",
      cell: (f) => {
        if (!canChangeExistingRecords) return null;
        return (
          <Button
            aria-label={t("factory-suppliers.delete")}
            variant="ghost"
            size="icon"
            className="text-destructive"
            onClick={() =>
              wrapAdminAction(() => deleteFxTransferMutation.mutate(f.id), t("factory-suppliers.deleteFxTransfer"))
            }
            disabled={deleteFxTransferMutation.isPending}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        );
      },
    },
  ];
}

function SupplierFxSettlementLog({
  fxTransfers,
  filterScope,
  collapsed,
  toggleStmtSection,
  ...rowProps
}: SupplierFxSettlementLogProps) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  const { statementSupplierId } = rowProps;
  const columns = useMemo(() => fxTransferColumns(statementSupplierId), [statementSupplierId]);
  const rules = useToolbarColumnRules(
    fxTransfers,
    columns,
    filterScope,
    "factory-supplier-fx-log",
    t("factory-suppliers.fxSettlementLog")
  );
  if (fxTransfers.length === 0) return null;
  return (
    <div className="rounded-xl border overflow-hidden">
      <div
        className="flex items-center justify-between gap-2 px-4 py-3 border-b bg-muted/20 cursor-pointer hover-elevate"
        {...activationProps(() => toggleStmtSection("fxTransfers"))}
      >
        <span className="flex items-center gap-2 flex-1">
          <ArrowRightLeft className="h-4 w-4" />
          <span className="text-sm font-semibold">{t("factory-suppliers.fxSettlementLog")}</span>
          <ChevronDown
            className={`h-4 w-4 text-muted-foreground transition-transform ${collapsed ? "" : "rotate-180"}`}
          />
        </span>
      </div>
      {!collapsed && (
        <div>
          {rules.controls && <div className="px-4 pt-3">{rules.controls}</div>}
          <DataTable
            columns={fxTransferTableColumns(rowProps)}
            rows={rules.filteredRows}
            rowKey={(f) => f.id}
            rowProps={(f) => ({ "data-testid": `row-fx-transfer-${f.id}` })}
            emptyMessage={<FilterNoMatchesMessage />}
            wrapperClassName="rounded-none border-0"
          />
        </div>
      )}
    </div>
  );
}

export function SupplierStatementTransfers({
  statementData,
  toggleStmtSection,
  collapsedStmtSections,
  statementSupplierId,
  formatDate,
  formatNum,
  canChangeExistingRecords,
  wrapAdminAction,
  deleteFxTransferMutation,
  primaryCc,
  sfTotalPurchases,
  sfTotalPayments,
  sfPurchasesQty,
  sfTxCount,
  currencyTotals,
  statDateFilter,
  setStatDateFilter,
  displayedRows,
  balanceByKey,
  typeBadge,
  statusDisplayLabel,
  onEditPayment,
  onDeletePayment,
}: {
  statementData: SupplierStatementLedgerData & Pick<StatementResponse, "fxTransfers">;
  toggleStmtSection: SupplierStatementProps["toggleStmtSection"];
  collapsedStmtSections: SupplierStatementProps["collapsedStmtSections"];
  statementSupplierId: SupplierStatementProps["statementSupplierId"];
  formatDate: SupplierStatementProps["formatDate"];
  formatNum: SupplierStatementProps["formatNum"];
  canChangeExistingRecords: Exclude<SupplierStatementProps["canChangeExistingRecords"], undefined>;
  wrapAdminAction: SupplierStatementProps["wrapAdminAction"];
  deleteFxTransferMutation: FxTransferDeletion;
  primaryCc: SupplierStatementProps["primaryCc"];
  sfTotalPurchases: SupplierStatementProps["sfTotalPurchases"];
  sfTotalPayments: SupplierStatementProps["sfTotalPayments"];
  sfPurchasesQty: SupplierStatementProps["sfPurchasesQty"];
  sfTxCount: SupplierStatementProps["sfTxCount"];
  currencyTotals: SupplierStatementProps["currencyTotals"];
  statDateFilter: SupplierStatementProps["statDateFilter"];
  setStatDateFilter: SupplierStatementProps["setStatDateFilter"];
  displayedRows: SupplierStatementProps["displayedRows"];
  balanceByKey: SupplierStatementProps["balanceByKey"];
  typeBadge: SupplierStatementProps["typeBadge"];
  statusDisplayLabel: SupplierStatementProps["statusDisplayLabel"];
  onEditPayment: SupplierStatementProps["onEditPayment"];
  onDeletePayment: SupplierStatementProps["onDeletePayment"];
}) {
  const companyId = useCompany().selectedCompany?.id ?? "none";
  const purchaseTotals = { sfTotalPurchases, sfTotalPayments, sfPurchasesQty, sfTxCount };
  return (
    <>
      <SupplierFxSettlementLog
        fxTransfers={statementData.fxTransfers || []}
        statementSupplierId={statementSupplierId}
        filterScope={`${companyId}:${statementSupplierId}`}
        collapsed={collapsedStmtSections.has("fxTransfers")}
        toggleStmtSection={toggleStmtSection}
        formatDate={formatDate}
        formatNum={formatNum}
        canChangeExistingRecords={canChangeExistingRecords}
        wrapAdminAction={wrapAdminAction}
        deleteFxTransferMutation={deleteFxTransferMutation}
      />

      <div className="rounded-xl border overflow-hidden">
        <div
          className="flex items-center justify-between gap-2 px-4 py-3 border-b bg-muted/20 cursor-pointer hover-elevate"
          {...activationProps(() => toggleStmtSection("allActivity"))}
        >
          <AccountLedgerSection collapsedStmtSections={collapsedStmtSections} />
        </div>
        {!collapsedStmtSections.has("allActivity") && (
          <div className="p-4">
            <SupplierStatementRows
              statementData={statementData}
              primaryCc={primaryCc}
              {...purchaseTotals}
              currencyTotals={currencyTotals}
              statDateFilter={statDateFilter}
              filterScope={`${companyId}:${statementSupplierId}:${statDateFilter}`}
              setStatDateFilter={setStatDateFilter}
              displayedRows={displayedRows}
              balanceByKey={balanceByKey}
              formatDate={formatDate}
              formatNum={formatNum}
              typeBadge={typeBadge}
              statusDisplayLabel={statusDisplayLabel}
              onEditPayment={onEditPayment}
              onDeletePayment={onDeletePayment}
            />
          </div>
        )}
      </div>
    </>
  );
}

function AccountLedgerSection({
  collapsedStmtSections,
}: {
  collapsedStmtSections: SupplierStatementProps["collapsedStmtSections"];
}) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  return (
    <span className="flex items-center gap-2 flex-1">
      <BookOpen className="h-4 w-4" />
      <span className="text-sm font-semibold">{t("factory-suppliers.accountLedger")}</span>
      <ChevronDown
        className={`h-4 w-4 text-muted-foreground transition-transform ${collapsedStmtSections.has("allActivity") ? "" : "rotate-180"}`}
      />
    </span>
  );
}
