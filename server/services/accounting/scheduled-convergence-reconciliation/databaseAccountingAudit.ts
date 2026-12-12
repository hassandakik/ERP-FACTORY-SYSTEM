import { sql } from "drizzle-orm";
import { resultRows } from "../../../lib/queryResult";
import {
  Phase3AccountingAuditError,
  type DuplicateEntryGroup,
  type Phase3AccountingAuditInput,
  type PayrollAuditSnapshot,
  type StockAccountingAuditSnapshot,
} from "../accounting-audit/accountingAudit";
import {
  loadDatabasePhase3AccountingAuditRows,
  asPositiveInteger,
  asDecimal,
  type DrizzleTransaction,
} from "./loadDatabaseAccountingAuditRows";

type PayrollRow = {
  payroll_id: number;
  status: string;
  net_salary: string;
  cash_account_id: number | null;
  payment_voucher_count: number;
  payment_voucher_total: string;
  payment_debit: string;
  payment_credit: string;
  payment_cash_credit: string;
  daybook_count: number;
  daybook_amount: string;
};
type StockRow = {
  operational_value: string;
  accounting_value: string;
  inventory_account_count: number;
};
type DuplicateRow = {
  voucher_id: number;
  signature: string;
  occurrences: number;
};

function asNonNegativeInteger(value: unknown, field: string): number {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new Phase3AccountingAuditError("PHASE3_DATABASE_ROW_INVALID", `${field} must be a non-negative integer`);
  }
  return parsed;
}

/** Load every Phase 3 surface from one company-scoped repeatable-read snapshot. */
export async function loadDatabasePhase3AccountingAudit(input: {
  tx: DrizzleTransaction;
  companyId: number;
}): Promise<Phase3AccountingAuditInput> {
  const databasePhase3AccountingAuditRows = await loadDatabasePhase3AccountingAuditRows(input);
  const { tx, companyId, vouchers, payments, sales } = databasePhase3AccountingAuditRows;

  const payrollResult = await tx.execute(sql`
    WITH payment_vouchers AS (
      SELECT
        pv.id AS voucher_id,
        substring(pv.voucher_number from '^PAYMENT-PAY-([0-9]+)-')::bigint AS payroll_id,
        pv.total_amount
      FROM vouchers pv
      WHERE pv.company_id = ${companyId}
        AND pv.deleted_at IS NULL
        AND pv.voucher_type = 'Payment'
        AND pv.voucher_number ~ '^PAYMENT-PAY-[0-9]+-'
    ), payment_voucher_agg AS (
      SELECT
        payroll_id,
        COUNT(*)::int AS payment_voucher_count,
        COALESCE(SUM(total_amount), 0) AS payment_voucher_total
      FROM payment_vouchers
      GROUP BY payroll_id
    ), payment_entry_agg AS (
      SELECT
        pv.payroll_id,
        COALESCE(SUM(COALESCE(ve.base_debit_amount, ve.debit_amount, 0)), 0) AS payment_debit,
        COALESCE(SUM(COALESCE(ve.base_credit_amount, ve.credit_amount, 0)), 0) AS payment_credit
      FROM payment_vouchers pv
      LEFT JOIN voucher_entries ve ON ve.voucher_id = pv.voucher_id
      GROUP BY pv.payroll_id
    ), payment_cash_agg AS (
      SELECT
        pv.payroll_id,
        ve.ledger_account_id,
        COALESCE(SUM(COALESCE(ve.base_credit_amount, ve.credit_amount, 0)), 0) AS payment_cash_credit
      FROM payment_vouchers pv
      JOIN voucher_entries ve ON ve.voucher_id = pv.voucher_id
      WHERE ve.ledger_account_id IS NOT NULL
      GROUP BY pv.payroll_id, ve.ledger_account_id
    ), daybook_agg AS (
      SELECT
        d.reference_id AS payroll_id,
        COUNT(*)::int AS daybook_count,
        COALESCE(SUM(d.amount_usd), 0) AS daybook_amount
      FROM factory_daybook_entries d
      WHERE d.company_id = ${companyId}
        AND d.reference_table = 'factory_payrolls'
        AND d.tx_type = 'PAYROLL_PAYMENT'
      GROUP BY d.reference_id
    )
    SELECT
      p.id AS payroll_id,
      p.status,
      p.net_salary::text AS net_salary,
      p.cash_account_id,
      COALESCE(pva.payment_voucher_count, 0)::int AS payment_voucher_count,
      COALESCE(pva.payment_voucher_total, 0)::text AS payment_voucher_total,
      COALESCE(pea.payment_debit, 0)::text AS payment_debit,
      COALESCE(pea.payment_credit, 0)::text AS payment_credit,
      COALESCE(pca.payment_cash_credit, 0)::text AS payment_cash_credit,
      COALESCE(da.daybook_count, 0)::int AS daybook_count,
      COALESCE(da.daybook_amount, 0)::text AS daybook_amount
    FROM factory_payrolls p
    LEFT JOIN payment_voucher_agg pva ON pva.payroll_id = p.id
    LEFT JOIN payment_entry_agg pea ON pea.payroll_id = p.id
    LEFT JOIN payment_cash_agg pca
      ON pca.payroll_id = p.id
     AND pca.ledger_account_id = p.cash_account_id
    LEFT JOIN daybook_agg da ON da.payroll_id = p.id
    WHERE p.company_id = ${companyId}
      AND (
        upper(COALESCE(p.status, '')) = 'PAID'
        OR COALESCE(pva.payment_voucher_count, 0) > 0
        OR COALESCE(da.daybook_count, 0) > 0
      )
    ORDER BY p.id
  `);
  const payrolls: PayrollAuditSnapshot[] = resultRows<PayrollRow>(payrollResult).map((row) => {
    const payrollId = asPositiveInteger(row.payroll_id, "payroll.payrollId");
    return {
      payrollId,
      status: String(row.status ?? ""),
      netSalary: asDecimal(row.net_salary, `payroll:${payrollId}.netSalary`),
      cashAccountId:
        row.cash_account_id == null
          ? null
          : asPositiveInteger(row.cash_account_id, `payroll:${payrollId}.cashAccountId`),
      paymentVoucherCount: asNonNegativeInteger(row.payment_voucher_count, `payroll:${payrollId}.paymentVoucherCount`),
      paymentVoucherTotal: asDecimal(row.payment_voucher_total, `payroll:${payrollId}.paymentVoucherTotal`),
      paymentLedgerDebit: asDecimal(row.payment_debit, `payroll:${payrollId}.paymentDebit`),
      paymentLedgerCredit: asDecimal(row.payment_credit, `payroll:${payrollId}.paymentCredit`),
      paymentCashCredit: asDecimal(row.payment_cash_credit, `payroll:${payrollId}.paymentCashCredit`),
      daybookCount: asNonNegativeInteger(row.daybook_count, `payroll:${payrollId}.daybookCount`),
      daybookAmount: asDecimal(row.daybook_amount, `payroll:${payrollId}.daybookAmount`),
    };
  });

  const stockResult = await tx.execute(sql`
    WITH inventory_accounts AS (
      SELECT id, opening_balance, opening_balance_side
      FROM ledger_accounts
      WHERE company_id = ${companyId}
        AND deleted_at IS NULL
        AND lower(COALESCE(account_type, '')) = 'asset'
        AND (
          lower(COALESCE(code, '')) IN ('inventory', 'stock', 'stock_in_hand', 'stock-on-hand')
          OR lower(COALESCE(name, '')) LIKE '%inventory%'
          OR lower(COALESCE(name, '')) LIKE '%stock in hand%'
          OR lower(COALESCE(name, '')) LIKE '%stock on hand%'
          OR lower(COALESCE(name, '')) LIKE '%stock on floor%'
          OR lower(COALESCE(sub_type, '')) LIKE '%inventory%'
        )
    ), account_opening AS (
      SELECT COALESCE(SUM(
        CASE
          WHEN lower(COALESCE(opening_balance_side, 'dr')) = 'cr' THEN -COALESCE(opening_balance, 0)
          ELSE COALESCE(opening_balance, 0)
        END
      ), 0) AS opening_value
      FROM inventory_accounts
    ), account_flow AS (
      SELECT COALESCE(SUM(
        COALESCE(ve.base_debit_amount, ve.debit_amount, 0)
        - COALESCE(ve.base_credit_amount, ve.credit_amount, 0)
      ), 0) AS movement_value
      FROM voucher_entries ve
      JOIN vouchers v ON v.id = ve.voucher_id
      WHERE v.company_id = ${companyId}
        AND v.deleted_at IS NULL
        AND ve.ledger_account_id IN (SELECT id FROM inventory_accounts)
    )
    SELECT
      COALESCE((
        SELECT SUM(i.total_value)
        FROM inventory i
        JOIN locations l ON l.id = i.location_id
        WHERE i.company_id = ${companyId} AND l.deleted_at IS NULL
      ), 0)::text AS operational_value,
      (COALESCE((SELECT opening_value FROM account_opening), 0)
        + COALESCE((SELECT movement_value FROM account_flow), 0))::text AS accounting_value,
      (SELECT COUNT(*)::int FROM inventory_accounts) AS inventory_account_count
  `);
  const stockRow = resultRows<StockRow>(stockResult)[0];
  if (!stockRow) {
    throw new Phase3AccountingAuditError(
      "PHASE3_DATABASE_ROW_INVALID",
      `Company ${companyId} stock snapshot is missing`
    );
  }
  const stock: StockAccountingAuditSnapshot = {
    companyId,
    operationalInventoryValue: asDecimal(stockRow.operational_value, "stock.operationalInventoryValue"),
    accountingInventoryValue: asDecimal(stockRow.accounting_value, "stock.accountingInventoryValue"),
    accountingInventoryAccountCount: asNonNegativeInteger(
      stockRow.inventory_account_count,
      "stock.inventoryAccountCount"
    ),
  };

  // Repeated lines can be legitimate. Surface duplicate signatures only when
  // the parent voucher is already over-posted/unbalanced, which is the durable
  // retry-corruption signature rather than a mere same-amount coincidence.
  const duplicateResult = await tx.execute(sql`
    WITH voucher_totals AS (
      SELECT
        v.id, v.currency, v.total_amount,
        COALESCE(SUM(COALESCE(ve.base_debit_amount, ve.debit_amount, 0)), 0) AS debit,
        COALESCE(SUM(COALESCE(ve.base_credit_amount, ve.credit_amount, 0)), 0) AS credit
      FROM vouchers v
      LEFT JOIN voucher_entries ve ON ve.voucher_id = v.id
      WHERE v.company_id = ${companyId} AND v.deleted_at IS NULL
      GROUP BY v.id, v.currency, v.total_amount
    ), duplicate_groups AS (
      SELECT
        ve.voucher_id,
        concat_ws('|',
          'ledger=' || COALESCE(ve.ledger_account_id::text, ''),
          'bank=' || COALESCE(ve.bank_account_id::text, ''),
          'dr=' || COALESCE(ve.base_debit_amount, ve.debit_amount, 0)::text,
          'cr=' || COALESCE(ve.base_credit_amount, ve.credit_amount, 0)::text,
          'narration=' || COALESCE(ve.narration, '')
        ) AS signature,
        COUNT(*)::int AS occurrences
      FROM voucher_entries ve
      JOIN vouchers v ON v.id = ve.voucher_id
      WHERE v.company_id = ${companyId} AND v.deleted_at IS NULL
      GROUP BY ve.voucher_id, ve.ledger_account_id, ve.bank_account_id,
        COALESCE(ve.base_debit_amount, ve.debit_amount, 0),
        COALESCE(ve.base_credit_amount, ve.credit_amount, 0),
        COALESCE(ve.narration, '')
      HAVING COUNT(*) > 1
    )
    SELECT d.voucher_id, d.signature, d.occurrences
    FROM duplicate_groups d
    JOIN voucher_totals vt ON vt.id = d.voucher_id
    WHERE vt.debit <> vt.credit
       OR (
         upper(COALESCE(vt.currency, 'USD')) = 'USD'
         AND (abs(vt.debit - vt.total_amount) >= 0.01 OR abs(vt.credit - vt.total_amount) >= 0.01)
       )
    ORDER BY d.voucher_id, d.signature
  `);
  const duplicateEntries: DuplicateEntryGroup[] = resultRows<DuplicateRow>(duplicateResult).map((row) => ({
    voucherId: asPositiveInteger(row.voucher_id, "duplicateEntry.voucherId"),
    signature: String(row.signature ?? ""),
    occurrences: asNonNegativeInteger(row.occurrences, "duplicateEntry.occurrences"),
  }));

  return { companyId, payments, vouchers, sales, payrolls, stock, duplicateEntries };
}
