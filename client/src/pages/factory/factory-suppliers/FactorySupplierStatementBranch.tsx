import { buildSupplierStatement, supplierStatementPayments } from "./buildSupplierStatement";
import { useSupplierSystemRates } from "./useSupplierSystemRates";
import { Badge } from "@/components/ui/badge";
import { SupplierStatement } from "./SupplierStatement";
import { FactorySuppliersMoveContainerDialog } from "./FactorySuppliersMoveContainerDialog";
import type { useFactorySuppliersModel } from "./useFactorySuppliersModel";

type SuppliersModel = ReturnType<typeof useFactorySuppliersModel>;

function typeBadge(type: string) {
  return (
    <Badge variant="outline" className="text-[11px] uppercase font-bold">
      {type}
    </Badge>
  );
}

export function FactorySupplierStatementBranch({ model }: { model: SuppliersModel }) {
  const { payments, vouchers } = supplierStatementPayments(model.statementData);
  const rates = useSupplierSystemRates(model.statementData?.supplier.companyId, [
    ...payments.map((p) => p.currencyCode),
    ...vouchers.map((v) => v.currency),
  ]);
  if (!model.statementSupplierId) return null;
  const statement = buildSupplierStatement(model, rates);

  return (
    <>
      <SupplierStatement
        statementSupplierId={model.statementSupplierId}
        statementData={model.statementData}
        statementLoading={model.statementLoading}
        statementError={model.statementError}
        supplierIncludeOtw={model.supplierIncludeOtw}
        setSupplierIncludeOtw={model.setSupplierIncludeOtw}
        collapsedStmtSections={model.collapsedStmtSections}
        toggleStmtSection={model.toggleStmtSection}
        isBrokerStatement={model.isBrokerStatement}
        statementReturnToParent={model.statementReturnToParent}
        setStatementSupplierId={model.setStatementSupplierId}
        setStatementReturnToParent={model.setStatementReturnToParent}
        openFxConversionDialog={(fromSupplierId, toSupplierId, currencyCode, amount, totalCommission) => {
          model.setFxConversionForm({
            fromSupplierId,
            toSupplierId,
            selectedCurrency: currencyCode,
            amount,
            availableBalance: amount,
            supplierBalance: amount,
            commissionBalance: totalCommission || "0",
            fxRateToUsd: "",
            date: model.today,
            notes: "",
            effectiveDate: "",
          });
          model.setFxConversionOpen(true);
        }}
        formatNum={model.formatNum}
        formatDate={model.formatDate}
        formatKg={model.formatKg}
        today={model.today}
        fxConversionOpen={model.fxConversionOpen}
        setFxConversionOpen={model.setFxConversionOpen}
        fxConversionForm={model.fxConversionForm}
        setFxConversionForm={model.setFxConversionForm}
        fxSourceType={model.fxSourceType}
        setFxSourceType={model.setFxSourceType}
        allSuppliers={model.allSuppliers}
        subAccountsByParent={model.subAccountsByParent}
        wrapAdminAction={model.wrapAdminAction}
        deleteFxTransferMutation={model.deleteFxTransferMutation}
        statDateFilter={model.statDateFilter}
        setStatDateFilter={model.setStatDateFilter}
        onEditPayment={() => {
          // Payments are not editable from this statement view; only deletion is offered.
        }}
        onDeletePayment={(id) => model.wrapAdminAction(() => model.deletePaymentMutation.mutate(id), "Delete Payment")}
        setEditObComm={model.setEditObComm}
        statusDisplayLabel={model.statusDisplayLabel}
        typeBadge={typeBadge}
        displayedRows={statement.displayedRows}
        balanceByKey={statement.balanceByKey}
        sfTotalPurchases={statement.totalPurchases}
        sfTotalPayments={statement.totalPayments}
        sfPurchasesQty={statement.purchaseCount}
        sfTxCount={statement.displayedRows.length}
        currencyTotals={{ USD: statement.runningBalance }}
        primaryCc="USD"
        onRenameSupplier={
          model.canChangeExistingRecords ? (id, name) => model.renameSupplierMutation.mutate({ id, name }) : undefined
        }
        onDeleteSupplier={
          model.canChangeExistingRecords
            ? (id) =>
                model.wrapAdminAction(() => {
                  model.permanentDeleteMutation.mutate(id);
                  model.setStatementSupplierId(null);
                  if (model.statementReturnToParent) model.setStatementReturnToParent(false);
                }, "Delete Supplier")
            : undefined
        }
        canRecordFxTransfer={model.canRecordFxTransfer}
        canChangeExistingRecords={model.canChangeExistingRecords}
      />
      <FactorySuppliersMoveContainerDialog model={model} />
    </>
  );
}
