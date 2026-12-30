// Extracted from ./accountingAudit.ts
import Decimal from "decimal.js";
import type { VoucherLedgerExpectation } from "./voucherLedgerExpectation";

export type Phase3AuditDomain = "payments" | "vouchers" | "sales" | "payroll" | "stock" | "invariants";

export interface Phase3AuditIssue {
  domain: Phase3AuditDomain;
  identity: string;
  code: string;
  expected: string;
  actual: string;
}

export interface PaymentAuditSnapshot {
  voucherId: number;
  voucherType: "Payment" | "Receipt";
  totalAmount: string;
  ledgerDebit: string;
  ledgerCredit: string;
  cashDebit: string;
  cashCredit: string;
  /** No line touches a cash or bank account, so there is no cash side to compare. */
  settledWithoutCash?: boolean;
  /** Every line is on the same account, so the voucher moves nothing. */
  singleAccount?: boolean;
  cancelled?: boolean;
}

export interface VoucherAuditSnapshot {
  voucherId: number;
  voucherType: string;
  totalAmount: string;
  ledgerDebit: string;
  ledgerCredit: string;
  documentDebit?: string;
  documentCredit?: string;
  ledgerExpectation: VoucherLedgerExpectation;
  cancelled?: boolean;
}

export interface SaleAuditSnapshot {
  voucherId: number;
  totalAmount: string;
  revenueCredit: string;
  revenueRequired?: boolean;
  soldQuantity: string;
  recordedCogsValue: string;
  inventoryMovementQuantity: string;
  inventoryMovementValue: string;
  inventoryMovementCount?: number;
  cancelled?: boolean;
}

export interface PayrollAuditSnapshot {
  payrollId: number;
  status: string;
  netSalary: string;
  cashAccountId: number | null;
  paymentVoucherCount: number;
  paymentVoucherTotal: string;
  paymentLedgerDebit: string;
  paymentLedgerCredit: string;
  paymentCashCredit: string;
  daybookCount: number;
  daybookAmount: string;
}

export interface StockAccountingAuditSnapshot {
  companyId: number;
  operationalInventoryValue: string;
  accountingInventoryValue: string;
  accountingInventoryAccountCount: number;
}

export interface DuplicateEntryGroup {
  voucherId: number;
  signature: string;
  occurrences: number;
}

export interface Phase3AccountingAuditInput {
  companyId: number;
  payments: PaymentAuditSnapshot[];
  vouchers: VoucherAuditSnapshot[];
  sales: SaleAuditSnapshot[];
  payrolls: PayrollAuditSnapshot[];
  stock: StockAccountingAuditSnapshot;
  duplicateEntries: DuplicateEntryGroup[];
}

export interface Phase3AccountingAuditReport {
  companyId: number;
  clean: boolean;
  issues: Phase3AuditIssue[];
  checked: {
    payments: number;
    vouchers: number;
    sales: number;
    payrolls: number;
    duplicateEntryGroups: number;
  };
}

export class Phase3AccountingAuditError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "Phase3AccountingAuditError";
    this.code = code;
  }
}

const MONEY_TOLERANCE = new Decimal("0.005");

export function decimal(value: unknown, field: string): Decimal {
  try {
    const parsed = new Decimal(String(value ?? ""));
    if (!parsed.isFinite()) throw new Error("not finite");
    return parsed;
  } catch {
    throw new Phase3AccountingAuditError("PHASE3_DECIMAL_INVALID", `${field} is not a finite decimal`);
  }
}

export function positiveInteger(value: unknown, field: string): number {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new Phase3AccountingAuditError("PHASE3_ID_INVALID", `${field} must be a positive integer`);
  }
  return parsed;
}

export function nonNegativeInteger(value: unknown, field: string): number {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new Phase3AccountingAuditError("PHASE3_COUNT_INVALID", `${field} must be a non-negative integer`);
  }
  return parsed;
}

export function addIssue(
  issues: Phase3AuditIssue[],
  domain: Phase3AuditDomain,
  identity: string,
  code: string,
  expected: Decimal | string,
  actual: Decimal | string
): void {
  issues.push({
    domain,
    identity,
    code,
    expected: expected instanceof Decimal ? expected.toFixed() : expected,
    actual: actual instanceof Decimal ? actual.toFixed() : actual,
  });
}

export function compareExact(
  issues: Phase3AuditIssue[],
  domain: Phase3AuditDomain,
  identity: string,
  code: string,
  expected: Decimal,
  actual: Decimal
): void {
  if (!expected.eq(actual)) addIssue(issues, domain, identity, code, expected, actual);
}

export function compareMoney(
  issues: Phase3AuditIssue[],
  domain: Phase3AuditDomain,
  identity: string,
  code: string,
  expected: Decimal,
  actual: Decimal
): void {
  if (expected.minus(actual).abs().gte(MONEY_TOLERANCE)) {
    addIssue(issues, domain, identity, code, expected, actual);
  }
}

export function assertUniqueIds<T>(rows: T[], field: keyof T, label: string): void {
  const seen = new Set<number>();
  for (const row of rows) {
    const id = positiveInteger(row[field], `${label}.${String(field)}`);
    if (seen.has(id)) {
      throw new Phase3AccountingAuditError("PHASE3_DUPLICATE_SNAPSHOT", `Duplicate ${label} snapshot ${id}`);
    }
    seen.add(id);
  }
}
