import type { VoucherAuditSnapshot } from "./accountingAuditHelpers";
import Decimal from "decimal.js";
import {
  decimal,
  positiveInteger,
  nonNegativeInteger,
  addIssue,
  compareExact,
  compareMoney,
  type Phase3AuditIssue,
  type Phase3AccountingAuditInput,
} from "./accountingAuditHelpers";

export function checkInventoryValue(input: Phase3AccountingAuditInput, issues: Phase3AuditIssue[], companyId: number) {
  const operationalInventoryValue = decimal(input.stock.operationalInventoryValue, "stock.operationalInventoryValue");
  const accountingInventoryValue = decimal(input.stock.accountingInventoryValue, "stock.accountingInventoryValue");
  const inventoryAccountCount = nonNegativeInteger(
    input.stock.accountingInventoryAccountCount,
    "stock.accountingInventoryAccountCount"
  );
  if (inventoryAccountCount === 0 && !operationalInventoryValue.isZero()) {
    addIssue(
      issues,
      "stock",
      `company:${companyId}`,
      "STOCK_ACCOUNTING_MAPPING_MISSING",
      "at least one inventory ledger account",
      "0"
    );
  } else if (inventoryAccountCount > 0) {
    compareMoney(
      issues,
      "stock",
      `company:${companyId}`,
      "STOCK_ACCOUNTING_VALUE_MISMATCH",
      operationalInventoryValue,
      accountingInventoryValue
    );
  }

  for (const duplicate of input.duplicateEntries) {
    const voucherId = positiveInteger(duplicate.voucherId, "duplicateEntry.voucherId");
    const occurrences = nonNegativeInteger(duplicate.occurrences, "duplicateEntry.occurrences");
    if (occurrences <= 1) continue;
    addIssue(
      issues,
      "invariants",
      `voucher:${voucherId}`,
      "DUPLICATE_ACCOUNTING_ENTRY",
      "1",
      `${occurrences} × ${duplicate.signature}`
    );
  }
}

export function checkPaymentCount(
  paymentVoucherCount: number,
  issues: Phase3AuditIssue[],
  identity: string,
  daybookCount: number
) {
  if (paymentVoucherCount !== 0) {
    addIssue(issues, "payroll", identity, "UNPAID_PAYROLL_HAS_PAYMENT_VOUCHER", "0", String(paymentVoucherCount));
  }
  if (daybookCount !== 0) {
    addIssue(issues, "payroll", identity, "UNPAID_PAYROLL_HAS_DAYBOOK_PAYMENT", "0", String(daybookCount));
  }
}

export function checkPayments(input: Phase3AccountingAuditInput, issues: Phase3AuditIssue[]) {
  for (const payment of input.payments) {
    const voucherId = positiveInteger(payment.voucherId, "payment.voucherId");
    if (payment.cancelled) continue;
    const identity = `payment:${voucherId}`;
    const total = decimal(payment.totalAmount, `${identity}.totalAmount`);
    const debit = decimal(payment.ledgerDebit, `${identity}.ledgerDebit`);
    const credit = decimal(payment.ledgerCredit, `${identity}.ledgerCredit`);
    const cashDebit = decimal(payment.cashDebit, `${identity}.cashDebit`);
    const cashCredit = decimal(payment.cashCredit, `${identity}.cashCredit`);

    compareExact(issues, "payments", identity, "PAYMENT_LEDGER_NOT_BALANCED", debit, credit);
    if (payment.voucherType === "Payment") {
      compareMoney(issues, "payments", identity, "PAYMENT_CASH_CREDIT_MISMATCH", total, cashCredit);
    } else {
      compareMoney(issues, "payments", identity, "RECEIPT_CASH_DEBIT_MISMATCH", total, cashDebit);
    }
  }

  for (const sale of input.sales) {
    const voucherId = positiveInteger(sale.voucherId, "sale.voucherId");
    const identity = `sale:${voucherId}`;
    const movementQty = decimal(sale.inventoryMovementQuantity, `${identity}.inventoryMovementQuantity`);
    const movementValue = decimal(sale.inventoryMovementValue, `${identity}.inventoryMovementValue`);

    if (sale.cancelled) {
      compareExact(issues, "sales", identity, "CANCELLED_SALE_INVENTORY_NOT_REVERSED", new Decimal(0), movementQty);
      compareMoney(issues, "sales", identity, "CANCELLED_SALE_VALUE_NOT_REVERSED", new Decimal(0), movementValue);
      continue;
    }

    const total = decimal(sale.totalAmount, `${identity}.totalAmount`);
    const revenue = decimal(sale.revenueCredit, `${identity}.revenueCredit`);
    const soldQty = decimal(sale.soldQuantity, `${identity}.soldQuantity`).abs();
    const cogs = decimal(sale.recordedCogsValue, `${identity}.recordedCogsValue`).abs();

    if (sale.revenueRequired !== false) {
      compareMoney(issues, "sales", identity, "SALE_REVENUE_MISMATCH", total, revenue);
    }
    compareExact(issues, "sales", identity, "SALE_INVENTORY_QUANTITY_MISMATCH", soldQty, movementQty.abs());
    compareMoney(issues, "sales", identity, "SALE_COGS_INVENTORY_VALUE_MISMATCH", cogs, movementValue.abs());
  }
}

export function checkExpectedPosting(
  expectation: string,
  baseDebit: Decimal,
  baseCredit: Decimal,
  issues: Phase3AuditIssue[],
  identity: string
) {
  if (expectation === "none" && (!baseDebit.isZero() || !baseCredit.isZero())) {
    addIssue(
      issues,
      "vouchers",
      identity,
      "NO_LEDGER_VOUCHER_HAS_ENTRIES",
      "0 debit / 0 credit",
      `${baseDebit.toFixed()} / ${baseCredit.toFixed()}`
    );
  }
}

export function checkPostedAmounts(
  baseDebit: Decimal,
  baseCredit: Decimal,
  issues: Phase3AuditIssue[],
  identity: string
) {
  const debitPosted = !baseDebit.isZero();
  const creditPosted = !baseCredit.isZero();
  const perpetualBalanced = debitPosted && creditPosted && baseDebit.eq(baseCredit);
  if (debitPosted === creditPosted && !perpetualBalanced) {
    addIssue(
      issues,
      "vouchers",
      identity,
      "SINGLE_SIDED_VOUCHER_INVALID",
      "exactly one ledger side, or both equal",
      debitPosted ? "both ledger sides, unequal" : "no ledger side"
    );
  }
}

export function readDocumentTotals(voucher: VoucherAuditSnapshot, identity: string) {
  const documentDebit = decimal(voucher.documentDebit ?? voucher.ledgerDebit, `${identity}.documentDebit`);
  const documentCredit = decimal(voucher.documentCredit ?? voucher.ledgerCredit, `${identity}.documentCredit`);
  return { documentDebit, documentCredit };
}
