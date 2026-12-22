import { formatMoney, toIsoLocalDate } from "@/lib/format";
import { isVoucherPayment, paymentDisplay, voucherValue } from "./supplierPaymentDisplay";
import type { StatementDisplayRow } from "./factorySupplierTypes";
import type { useFactorySuppliersModel } from "./useFactorySuppliersModel";
import type { useSupplierSystemRates } from "./useSupplierSystemRates";

type SuppliersModel = ReturnType<typeof useFactorySuppliersModel>;
/** What the statement figures depend on; the rest of the page model only supplies row actions. */
export type SupplierStatementSource = Pick<
  SuppliersModel,
  | "statementData"
  | "today"
  | "statDateFilter"
  | "formatNum"
  | "canChangeExistingRecords"
  | "setMoveContainerDialog"
  | "setEditObComm"
  | "wrapAdminAction"
  | "deleteObCommissionMutation"
  | "deletePaymentMutation"
>;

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

/** The payments and vouchers that count as money paid to the supplier. */
export function supplierStatementPayments(statementData: SupplierStatementSource["statementData"]) {
  const payments = statementData?.payments || [];
  const vouchers = (statementData?.voucherPayments || []).filter(isVoucherPayment).map(voucherValue);
  return { payments, vouchers };
}

type Rates = ReturnType<typeof useSupplierSystemRates>;
type Payments = ReturnType<typeof supplierStatementPayments>;

function purchaseRows(model: SupplierStatementSource): StatementDisplayRow[] {
  return (model.statementData?.statement || []).map((row) => ({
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
  }));
}

function paymentRows(
  model: SupplierStatementSource,
  payments: Payments["payments"],
  rates: Rates
): StatementDisplayRow[] {
  const formatters = { format: model.formatNum, formatUsdRate };
  return payments.map((payment) => ({
    key: `p-${payment.id}`,
    date: payment.date,
    type: "payment",
    ...paymentDisplay(`Payment #${payment.id}`, payment.currencyCode, Number(payment.amountUsd), rates, formatters),
    detail: payment.notes || undefined,
    amountVal: parseFloat(payment.amountUsd),
    rowCc: "USD",
    onDelete: model.canChangeExistingRecords
      ? () => model.wrapAdminAction(() => model.deletePaymentMutation.mutate(payment.id), "Delete Payment")
      : undefined,
  }));
}

function voucherRows(
  model: SupplierStatementSource,
  vouchers: Payments["vouchers"],
  rates: Rates
): StatementDisplayRow[] {
  const formatters = { format: model.formatNum, formatUsdRate };
  return vouchers.map(({ payment, currency, usdAmount }) => ({
    key: `vp-${payment.id}`,
    date: payment.voucherDate,
    type: "payment",
    ...paymentDisplay(payment.voucherNumber, currency, usdAmount, rates, formatters),
    detail: payment.description || undefined,
    amountVal: payment.optional ? 0 : (usdAmount ?? 0),
    rowCc: "USD",
    optional: !!payment.optional,
  }));
}

function fxTransferRows(model: SupplierStatementSource): StatementDisplayRow[] {
  return (model.statementData?.fxTransfers || []).map((transfer) => ({
    key: `f-${transfer.id}`,
    date: transfer.date,
    type: "fx",
    ref: "FX Settlement",
    detail: transfer.notes || undefined,
    amount: model.formatNum(transfer.toAmountUsd),
    amountVal: parseFloat(transfer.toAmountUsd),
    rowCc: "USD",
  }));
}

function openingCommissionRows(model: SupplierStatementSource): StatementDisplayRow[] {
  return (model.statementData?.obCommissions || []).map((commission) => ({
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
          model.wrapAdminAction(
            () => model.deleteObCommissionMutation.mutate(commission.rawStockId),
            "Delete OB Commission"
          ),
  }));
}

/** The USD balance after each row, oldest first; purchases and commissions add to it, payments and FX reduce it. */
function runningBalances(rows: StatementDisplayRow[]) {
  const oldestFirst = [...rows].sort((left, right) => new Date(left.date).getTime() - new Date(right.date).getTime());
  let runningBalance = 0;
  const balanceByKey: Record<string, { bal: number; cc: string }> = {};
  for (const row of oldestFirst) {
    if (row.type === "purchase" || row.type === "commission") runningBalance += row.amountVal;
    else if (row.type === "payment" || row.type === "fx") runningBalance -= row.amountVal;
    balanceByKey[row.key] = { bal: runningBalance, cc: "USD" };
  }
  return { runningBalance, balanceByKey };
}

function inSelectedPeriod(row: StatementDisplayRow, { statDateFilter, today }: SupplierStatementSource) {
  if (statDateFilter === "all") return true;
  const date = row.date?.slice(0, 10) ?? "";
  if (statDateFilter === "today") return date === today;
  if (statDateFilter === "yesterday") return date === previousIsoDate(today);
  if (statDateFilter === "this_month") return date.slice(0, 7) === today.slice(0, 7);
  if (statDateFilter === "this_year") return date.slice(0, 4) === today.slice(0, 4);
  return true;
}

/** Statement rows, the running USD balance after each one, and the purchase and payment totals. */
export function buildSupplierStatement(model: SupplierStatementSource, rates: Rates) {
  const { payments, vouchers } = supplierStatementPayments(model.statementData);
  const allRows = [
    ...purchaseRows(model),
    ...paymentRows(model, payments, rates),
    ...voucherRows(model, vouchers, rates),
    ...fxTransferRows(model),
    ...openingCommissionRows(model),
  ];
  const purchases = allRows.filter((row) => row.type === "purchase");
  const totalPurchases = purchases.reduce((sum, row) => sum + row.amountVal, 0);
  const totalPayments = allRows.filter((row) => row.type === "payment").reduce((sum, row) => sum + row.amountVal, 0);
  const displayedRows = allRows
    .filter((row) => inSelectedPeriod(row, model))
    .sort((left, right) => new Date(right.date).getTime() - new Date(left.date).getTime());

  return { ...runningBalances(allRows), displayedRows, totalPurchases, totalPayments, purchaseCount: purchases.length };
}
