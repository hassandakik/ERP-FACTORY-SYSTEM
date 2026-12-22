import {
  checkInventoryValue,
  checkPaymentCount,
  checkPayments,
  checkExpectedPosting,
  checkPostedAmounts,
  readDocumentTotals,
} from "./accountingPostingChecks";
import Decimal from "decimal.js";
import {
  Phase3AccountingAuditError,
  decimal,
  positiveInteger,
  nonNegativeInteger,
  addIssue,
  compareExact,
  compareMoney,
  assertUniqueIds,
  type Phase3AuditIssue,
  type Phase3AccountingAuditInput,
  type Phase3AccountingAuditReport,
} from "./accountingAuditHelpers";
export {
  Phase3AccountingAuditError,
  type Phase3AuditDomain,
  type Phase3AuditIssue,
  type PaymentAuditSnapshot,
  type VoucherAuditSnapshot,
  type SaleAuditSnapshot,
  type PayrollAuditSnapshot,
  type StockAccountingAuditSnapshot,
  type DuplicateEntryGroup,
  type Phase3AccountingAuditInput,
  type Phase3AccountingAuditReport,
} from "./accountingAuditHelpers";

/** Pure, deterministic Phase 3 accounting reconciliation. */
export function auditPhase3Accounting(input: Phase3AccountingAuditInput): Phase3AccountingAuditReport {
  const companyId = positiveInteger(input.companyId, "companyId");
  if (positiveInteger(input.stock.companyId, "stock.companyId") !== companyId) {
    throw new Phase3AccountingAuditError("PHASE3_COMPANY_MISMATCH", "Stock snapshot crossed the company boundary");
  }

  assertUniqueIds(input.payments, "voucherId", "payment");
  assertUniqueIds(input.vouchers, "voucherId", "voucher");
  assertUniqueIds(input.sales, "voucherId", "sale");
  assertUniqueIds(input.payrolls, "payrollId", "payroll");

  const issues: Phase3AuditIssue[] = [];
  let balancedDebits = new Decimal(0);
  let balancedCredits = new Decimal(0);

  for (const voucher of input.vouchers) {
    const voucherId = positiveInteger(voucher.voucherId, "voucher.voucherId");
    const identity = `voucher:${voucherId}`;
    if (voucher.cancelled) continue;

    const total = decimal(voucher.totalAmount, `${identity}.totalAmount`);
    const baseDebit = decimal(voucher.ledgerDebit, `${identity}.ledgerDebit`);
    const baseCredit = decimal(voucher.ledgerCredit, `${identity}.ledgerCredit`);
    const { documentDebit, documentCredit } = readDocumentTotals(voucher, identity);
    const expectation = voucher.ledgerExpectation;

    if (expectation === "unclassified") {
      addIssue(
        issues,
        "vouchers",
        identity,
        "VOUCHER_TYPE_UNCLASSIFIED",
        "classified voucher type",
        voucher.voucherType
      );
      continue;
    }

    if (expectation === "balanced" || expectation === "balanced-only") {
      balancedDebits = balancedDebits.plus(baseDebit);
      balancedCredits = balancedCredits.plus(baseCredit);
      const applyExpectationBalanced = () => {
        if (expectation === "balanced") {
          compareMoney(issues, "vouchers", identity, "VOUCHER_DEBIT_TOTAL_MISMATCH", total, documentDebit);
          compareMoney(issues, "vouchers", identity, "VOUCHER_CREDIT_TOTAL_MISMATCH", total, documentCredit);
        }
      };
      applyExpectationBalanced();
      const applyBaseDebitEqCredit = () => {
        if (!baseDebit.eq(baseCredit)) {
          addIssue(
            issues,
            "vouchers",
            identity,
            voucher.voucherType === "Journal" ? "UNBALANCED_JOURNAL" : "UNBALANCED_VOUCHER",
            baseDebit,
            baseCredit
          );
        }
      };
      applyBaseDebitEqCredit();
      continue;
    }

    if (expectation === "single-sided") {
      // Under perpetual inventory the voucher carries its inventory line too,
      // so both sides posted is valid when they are equal.
      checkPostedAmounts(baseDebit, baseCredit, issues, identity);
      continue;
    }
    if (expectation === "inventory-sided") {
      const applyBaseDebitZeroCredit = () => {
        if (baseDebit.isZero() && baseCredit.isZero()) {
          addIssue(
            issues,
            "vouchers",
            identity,
            "INVENTORY_SIDED_VOUCHER_EMPTY",
            "at least one GL side",
            "no ledger side"
          );
        }
      };
      applyBaseDebitZeroCredit();
      continue;
    }

    checkExpectedPosting(expectation, baseDebit, baseCredit, issues, identity);
  }

  compareExact(
    issues,
    "invariants",
    `company:${companyId}`,
    "TOTAL_DEBITS_CREDITS_MISMATCH",
    balancedDebits,
    balancedCredits
  );

  checkPayments(input, issues);
  const processInputpayrolls = () => {
    for (const payroll of input.payrolls) {
    const payrollId = positiveInteger(payroll.payrollId, "payroll.payrollId");
    const identity = `payroll:${payrollId}`;
    const netSalary = decimal(payroll.netSalary, `${identity}.netSalary`).abs();
    const paymentVoucherCount = nonNegativeInteger(payroll.paymentVoucherCount, `${identity}.paymentVoucherCount`);
    const daybookCount = nonNegativeInteger(payroll.daybookCount, `${identity}.daybookCount`);
    const isPaid = String(payroll.status).toUpperCase() === "PAID";

    if (!isPaid) {
      checkPaymentCount(paymentVoucherCount, issues, identity, daybookCount);
      continue;
    }

    if (netSalary.isZero()) continue;
    if (!payroll.cashAccountId) {
      addIssue(issues, "payroll", identity, "PAID_PAYROLL_CASH_ACCOUNT_MISSING", "cash/bank account", "missing");
    }
    if (paymentVoucherCount !== 1) {
      addIssue(issues, "payroll", identity, "PAYROLL_PAYMENT_VOUCHER_COUNT_MISMATCH", "1", String(paymentVoucherCount));
    }

    compareMoney(
      issues,
      "payroll",
      identity,
      "PAYROLL_PAYMENT_TOTAL_MISMATCH",
      netSalary,
      decimal(payroll.paymentVoucherTotal, `${identity}.paymentVoucherTotal`)
    );
    const paymentDebit = decimal(payroll.paymentLedgerDebit, `${identity}.paymentLedgerDebit`);
    const paymentCredit = decimal(payroll.paymentLedgerCredit, `${identity}.paymentLedgerCredit`);
    compareMoney(issues, "payroll", identity, "PAYROLL_PAYMENT_DEBIT_MISMATCH", netSalary, paymentDebit);
    compareMoney(issues, "payroll", identity, "PAYROLL_PAYMENT_CREDIT_MISMATCH", netSalary, paymentCredit);
    compareMoney(
      issues,
      "payroll",
      identity,
      "PAYROLL_CASH_CREDIT_MISMATCH",
      netSalary,
      decimal(payroll.paymentCashCredit, `${identity}.paymentCashCredit`)
    );

    if (daybookCount !== 1) {
      addIssue(issues, "payroll", identity, "PAYROLL_DAYBOOK_COUNT_MISMATCH", "1", String(daybookCount));
    }
    compareMoney(
      issues,
      "payroll",
      identity,
      "PAYROLL_DAYBOOK_AMOUNT_MISMATCH",
      netSalary,
      decimal(payroll.daybookAmount, `${identity}.daybookAmount`)
    );
  }
  };
  processInputpayrolls();

  checkInventoryValue(input, issues, companyId);

  return {
    companyId,
    clean: issues.length === 0,
    issues,
    checked: {
      payments: input.payments.length,
      vouchers: input.vouchers.length,
      sales: input.sales.length,
      payrolls: input.payrolls.length,
      duplicateEntryGroups: input.duplicateEntries.length,
    },
  };
}
