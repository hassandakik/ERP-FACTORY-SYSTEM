import { isVoucherPayment, voucherValue, paymentDisplay, type PaymentFormatters } from "./supplierPaymentDisplay";
import { useSupplierSystemRates } from "./useSupplierSystemRates";
import { Badge } from "@/components/ui/badge";
import { SupplierStatement } from "./SupplierStatement";
import { FactorySuppliersDialogBundle } from "./FactorySuppliersDialogBundle";
import type { useFactorySuppliersModel } from "./useFactorySuppliersModel";
import type { StatementDisplayRow } from "./factorySupplierTypes";

import { formatMoney, toIsoLocalDate } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog, factorySuppliersText } from "@/i18n/catalog/factory-suppliers";
type SuppliersModel = ReturnType<typeof useFactorySuppliersModel>;

const PAYMENT_LABELS: PaymentFormatters["labels"] = {
  rateUnavailable: (currency) => factorySuppliersText("factory-suppliers.unavailable", { currency }),
  usdUnresolved: () => factorySuppliersText("factory-suppliers.usdUnresolved"),
  systemRate: (parts) => factorySuppliersText("factory-suppliers.systemRate", parts),
};

/** A system USD-per-unit quote, e.g. "$1.1555". */
function formatUsdRate(rate: number, fractionDigits: number) {
  return formatMoney(rate, {
    currency: "USD",
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  });
}

/** The local calendar day before `today`, as YYYY-MM-DD. */
function previousIsoDate(today: string) {
  const date = new Date(today);
  date.setDate(date.getDate() - 1);
  return toIsoLocalDate(date);
}

function typeBadge(type: string) {
  return (
    <Badge variant="outline" className="text-[11px] uppercase font-bold">
      {type}
    </Badge>
  );
}

/** Delete the supplier on screen, then leave its statement. */
function deleteStatementSupplier(model: SuppliersModel, id: number) {
  model.permanentDeleteMutation.mutate(id, {
    onSuccess: () => {
      model.setStatementSupplierId(null);
      model.setStatementReturnToParent(false);
    },
  });
}

/** The balance after each row, oldest first; purchases and commissions raise it, payments and FX lower it. */
function runningBalances(rows: StatementDisplayRow[]) {
  let runningBalance = 0;
  const balanceByKey: Record<string, { bal: number; cc: string }> = {};
  for (const row of rows) {
    if (row.type === "purchase" || row.type === "commission") runningBalance += row.amountVal;
    else if (row.type === "payment" || row.type === "fx") runningBalance -= row.amountVal;
    balanceByKey[row.key] = { bal: runningBalance, cc: "USD" };
  }
  return { runningBalance, balanceByKey };
}

function matchesDateFilter(rowDate: string | undefined, filter: string, today: string): boolean {
  const date = rowDate?.slice(0, 10) ?? "";
  if (filter === "today") return date === today;
  if (filter === "yesterday") return date === previousIsoDate(today);
  if (filter === "this_month") return date.slice(0, 7) === today.slice(0, 7);
  if (filter === "this_year") return date.slice(0, 4) === today.slice(0, 4);
  return true;
}

export function FactorySupplierStatementBranch({ model }: { model: SuppliersModel }) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  const rows = model.statementData?.statement || [];
  const payments = model.statementData?.payments || [];
  const voucherPayments = (model.statementData?.voucherPayments || []).filter(isVoucherPayment);
  const vouchers = voucherPayments.map(voucherValue);
  const rates = useSupplierSystemRates(model.statementData?.supplier.companyId, [
    ...payments.map((p) => p.currencyCode),
    ...vouchers.map((v) => v.currency),
  ]);
  if (!model.statementSupplierId) return null;
  const fxTransfers = model.statementData?.fxTransfers || [];
  const openingCommissions = model.statementData?.obCommissions || [];
  /** A row's delete button acts on posted money, so ask first. */
  const confirmDelete = (action: () => void, title: string) =>
    model.setPendingDelete(() => () => model.wrapAdminAction(action, title));
  const allRows: StatementDisplayRow[] = [];
  const formatters = { format: model.formatNum, formatUsdRate, labels: PAYMENT_LABELS };

  for (const row of rows) {
    allRows.push({
      key: `c-${row.id}`,
      date: row.date,
      type: "purchase",
      ref: row.containerNumber,
      amount: model.formatNum(row.value),
      amountVal: parseFloat(row.value),
      rowCc: "USD",
      status: row.status,
      onMove: model.canChangeExistingRecords
        ? () => model.setMoveContainerDialog({ open: true, containerId: row.id, containerRef: row.containerNumber })
        : undefined,
    });
  }

  appendPayments();

  appendConvertedPayments();

  for (const transfer of fxTransfers) {
    allRows.push({
      key: `f-${transfer.id}`,
      date: transfer.date,
      type: "fx",
      ref: t("factory-suppliers.fxSettlementRow"),
      detail: transfer.notes || undefined,
      amount: model.formatNum(transfer.toAmountUsd),
      amountVal: parseFloat(transfer.toAmountUsd),
      rowCc: "USD",
    });
  }

  appendOpeningCommissions();

  const sortedForBalance = [...allRows].sort(
    (left, right) => new Date(left.date).getTime() - new Date(right.date).getTime()
  );
  const { runningBalance, balanceByKey } = runningBalances(sortedForBalance);

  const totalPurchases = allRows.filter((row) => row.type === "purchase").reduce((sum, row) => sum + row.amountVal, 0);
  const totalPayments = allRows.filter((row) => row.type === "payment").reduce((sum, row) => sum + row.amountVal, 0);
  const purchaseCount = allRows.filter((row) => row.type === "purchase").length;
  const filteredRows = allRows
    .filter((row) => matchesDateFilter(row.date, model.statDateFilter, model.today))
    .sort((left, right) => new Date(right.date).getTime() - new Date(left.date).getTime());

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
        today={model.today}
        fxConversionOpen={model.fxConversionOpen}
        setFxConversionOpen={model.setFxConversionOpen}
        fxConversionForm={model.fxConversionForm}
        setFxConversionForm={model.setFxConversionForm}
        fxSourceType={model.fxSourceType}
        setFxSourceType={model.setFxSourceType}
        allSuppliers={model.allSuppliers}
        subAccountsByParent={model.subAccountsByParent}
        wrapAdminAction={confirmDelete}
        deleteFxTransferMutation={model.deleteFxTransferMutation}
        statDateFilter={model.statDateFilter}
        setStatDateFilter={model.setStatDateFilter}
        onEditPayment={() => {
          // Payments are not editable from this statement view; only deletion is offered.
        }}
        onDeletePayment={(id) =>
          confirmDelete(() => model.deletePaymentMutation.mutate(id), t("factory-suppliers.deletePayment"))
        }
        setEditObComm={model.setEditObComm}
        statusDisplayLabel={model.statusDisplayLabel}
        typeBadge={typeBadge}
        displayedRows={filteredRows}
        balanceByKey={balanceByKey}
        sfTotalPurchases={totalPurchases}
        sfTotalPayments={totalPayments}
        sfPurchasesQty={purchaseCount}
        sfTxCount={filteredRows.length}
        currencyTotals={{ USD: runningBalance }}
        primaryCc="USD"
        onRenameSupplier={
          model.canChangeExistingRecords ? (id, name) => model.renameSupplierMutation.mutate({ id, name }) : undefined
        }
        onDeleteSupplier={
          model.canChangeExistingRecords
            ? (id) =>
                model.wrapAdminAction(() => deleteStatementSupplier(model, id), t("factory-suppliers.deleteSupplier"))
            : undefined
        }
        canRecordFxTransfer={model.canRecordFxTransfer}
        canChangeExistingRecords={model.canChangeExistingRecords}
      />
      <FactorySuppliersDialogBundle model={model} includeDeleteConfirm />
    </>
  );

  function appendOpeningCommissions() {
    for (const commission of openingCommissions) {
      allRows.push({
        key: `o-${commission.rawStockId}`,
        date: commission.date,
        type: "commission",
        ref: `OB: ${commission.containerNumber}`,
        amount: model.formatNum(commission.amount),
        amountVal: parseFloat(commission.amountUsd),
        rowCc: "USD",
        onEdit: !model.canChangeExistingRecords
          ? undefined
          : () =>
              model.setEditObComm({
                rawStockId: commission.rawStockId,
                amount: commission.amount,
                currencyCode: commission.currencyCode,
                personName: commission.personName,
                notes: "",
              }),
        onDelete: !model.canChangeExistingRecords
          ? undefined
          : () =>
              confirmDelete(
                () => model.deleteObCommissionMutation.mutate(commission.rawStockId),
                t("factory-suppliers.deleteObCommission")
              ),
      });
    }
  }

  function appendConvertedPayments() {
    for (const { payment, currency, usdAmount } of vouchers) {
      allRows.push({
        key: `vp-${payment.id}`,
        date: payment.voucherDate,
        type: "payment",
        ...paymentDisplay(payment.voucherNumber, currency, usdAmount, rates, formatters),
        detail: payment.description || undefined,
        amountVal: payment.optional ? 0 : (usdAmount ?? 0),
        rowCc: "USD",
        optional: !!payment.optional,
      });
    }
  }

  function appendPayments() {
    for (const payment of payments) {
      allRows.push({
        key: `p-${payment.id}`,
        date: payment.date,
        type: "payment",
        ...paymentDisplay(
          t("factory-suppliers.paymentNumber", { id: payment.id }),
          payment.currencyCode,
          Number(payment.amountUsd),
          rates,
          formatters
        ),
        detail: payment.notes || undefined,
        amountVal: parseFloat(payment.amountUsd),
        rowCc: "USD",
        onDelete: model.canChangeExistingRecords
          ? () =>
              confirmDelete(() => model.deletePaymentMutation.mutate(payment.id), t("factory-suppliers.deletePayment"))
          : undefined,
      });
    }
  }
}
