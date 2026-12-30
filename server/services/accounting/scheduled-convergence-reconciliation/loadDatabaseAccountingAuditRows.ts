// Extracted from ./databaseAccountingAudit.ts
import { sql } from "drizzle-orm";
import type { db } from "../../../db";
import { resultRows } from "../../../lib/queryResult";
import { classifyVoucherLedgerExpectation } from "../accounting-audit/voucherLedgerExpectation";
import {
  Phase3AccountingAuditError,
  type PaymentAuditSnapshot,
  type SaleAuditSnapshot,
  type VoucherAuditSnapshot,
} from "../accounting-audit/accountingAudit";
import { requiredTextCheck } from "../../../lib/requiredValue";
import { toMoney } from "../../../lib/money";

export type DrizzleTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

type CompanyRow = { company_type: string | null };

type VoucherRow = {
  voucher_id: number;
  voucher_type: string;
  currency: string | null;
  total_amount: string;
  deleted_at: Date | string | null;
  base_debit: string;
  base_credit: string;
  tx_debit: string;
  tx_credit: string;
  cash_tx_debit: string;
  cash_tx_credit: string;
  cash_base_debit: string;
  cash_base_credit: string;
  cash_line_count: number;
  single_account: boolean;
};

type SaleRow = {
  voucher_id: number;
  total_amount: string;
  deleted_at: Date | string | null;
  revenue_credit: string;
  sold_quantity: string;
  cogs_value: string;
  movement_quantity: string;
  movement_value: string;
  movement_count: number;
};

export function asPositiveInteger(value: unknown, field: string): number {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new Phase3AccountingAuditError("PHASE3_DATABASE_ROW_INVALID", `${field} must be a positive integer`);
  }
  return parsed;
}

export const asDecimal = requiredTextCheck(
  (message) => new Phase3AccountingAuditError("PHASE3_DATABASE_ROW_INVALID", message)
);

const HALF_CENT = "0.005";

/**
 * The posting engine stores a foreign-currency voucher's header total in USD;
 * older vouchers store it in their own currency. The side the header agrees
 * with is the one to audit, and a header that agrees with neither is reported.
 */
function headerIsInUsd(row: VoucherRow, voucherId: number): boolean {
  if (row.voucher_type === "Sales") return true;
  const total = toMoney(asDecimal(row.total_amount, `voucher:${voucherId}.totalAmount`));
  return [row.base_debit, row.base_credit].every((side) => total.minus(toMoney(side)).abs().lt(HALF_CENT));
}

function readVoucherRow(row: VoucherRow): { voucher: VoucherAuditSnapshot; payment: PaymentAuditSnapshot | null } {
  const voucherId = asPositiveInteger(row.voucher_id, "voucher.voucherId");
  const voucherType = String(row.voucher_type ?? "").trim();
  const totalAmount = asDecimal(row.total_amount, `voucher:${voucherId}.totalAmount`);
  const ledgerDebit = asDecimal(row.base_debit, `voucher:${voucherId}.baseDebit`);
  const ledgerCredit = asDecimal(row.base_credit, `voucher:${voucherId}.baseCredit`);
  const txDebit = asDecimal(row.tx_debit, `voucher:${voucherId}.txDebit`);
  const txCredit = asDecimal(row.tx_credit, `voucher:${voucherId}.txCredit`);
  const inUsd = headerIsInUsd(row, voucherId);
  const shared = { voucherId, totalAmount, ledgerDebit, ledgerCredit, cancelled: row.deleted_at != null };
  const voucher: VoucherAuditSnapshot = {
    ...shared,
    voucherType,
    documentDebit: inUsd ? ledgerDebit : txDebit,
    documentCredit: inUsd ? ledgerCredit : txCredit,
    ledgerExpectation: classifyVoucherLedgerExpectation(voucherType),
  };
  if (voucherType !== "Payment" && voucherType !== "Receipt") return { voucher, payment: null };
  const cashDebit = inUsd ? row.cash_base_debit : row.cash_tx_debit;
  const cashCredit = inUsd ? row.cash_base_credit : row.cash_tx_credit;
  const payment: PaymentAuditSnapshot = {
    ...shared,
    voucherType,
    cashDebit: asDecimal(cashDebit, `payment:${voucherId}.cashDebit`),
    cashCredit: asDecimal(cashCredit, `payment:${voucherId}.cashCredit`),
    // Duties, rent and deposits are often settled through an agent's or partner's account.
    settledWithoutCash: Number(row.cash_line_count) === 0,
    singleAccount: row.single_account,
  };
  return { voucher, payment };
}

export async function loadDatabasePhase3AccountingAuditRows(input: { tx: DrizzleTransaction; companyId: number }) {
  const { tx, companyId } = input;
  asPositiveInteger(companyId, "companyId");

  const companyResult = await tx.execute(sql`
    SELECT company_type FROM companies WHERE id = ${companyId} LIMIT 1
  `);
  const company = resultRows<CompanyRow>(companyResult)[0];
  if (!company) {
    throw new Phase3AccountingAuditError("PHASE3_COMPANY_MISSING", `Company ${companyId} was not found`);
  }
  const isSupplierPartner = String(company.company_type ?? "").toLowerCase() === "supplier_partner";

  const voucherResult = await tx.execute(sql`
    SELECT
      v.id AS voucher_id,
      v.voucher_type,
      v.currency,
      v.total_amount,
      v.deleted_at,
      COALESCE(SUM(COALESCE(ve.base_debit_amount, ve.debit_amount, 0)), 0)::text AS base_debit,
      COALESCE(SUM(COALESCE(ve.base_credit_amount, ve.credit_amount, 0)), 0)::text AS base_credit,
      COALESCE(SUM(COALESCE(ve.transaction_debit_amount, ve.base_debit_amount, ve.debit_amount, 0)), 0)::text AS tx_debit,
      COALESCE(SUM(COALESCE(ve.transaction_credit_amount, ve.base_credit_amount, ve.credit_amount, 0)), 0)::text AS tx_credit,
      COALESCE(SUM(
        CASE
          WHEN ve.bank_account_id IS NOT NULL OR lower(COALESCE(la.account_type, '')) IN ('cash', 'bank')
          THEN COALESCE(ve.transaction_debit_amount, ve.base_debit_amount, ve.debit_amount, 0)
          ELSE 0
        END
      ), 0)::text AS cash_tx_debit,
      COALESCE(SUM(
        CASE
          WHEN ve.bank_account_id IS NOT NULL OR lower(COALESCE(la.account_type, '')) IN ('cash', 'bank')
          THEN COALESCE(ve.transaction_credit_amount, ve.base_credit_amount, ve.credit_amount, 0)
          ELSE 0
        END
      ), 0)::text AS cash_tx_credit,
      COALESCE(SUM(COALESCE(ve.base_debit_amount, ve.debit_amount, 0)) FILTER (
        WHERE ve.bank_account_id IS NOT NULL OR lower(COALESCE(la.account_type, '')) IN ('cash', 'bank')
      ), 0)::text AS cash_base_debit,
      COALESCE(SUM(COALESCE(ve.base_credit_amount, ve.credit_amount, 0)) FILTER (
        WHERE ve.bank_account_id IS NOT NULL OR lower(COALESCE(la.account_type, '')) IN ('cash', 'bank')
      ), 0)::text AS cash_base_credit,
      (COUNT(ve.id) FILTER (
        WHERE ve.bank_account_id IS NOT NULL OR lower(COALESCE(la.account_type, '')) IN ('cash', 'bank')
      ))::int AS cash_line_count,
      (COUNT(ve.id) > 1 AND COUNT(DISTINCT ROW(
        ve.ledger_account_id, ve.bank_account_id, ve.fixed_asset_id, ve.supplier_id,
        ve.employee_id, ve.customer_id, ve.factory_supplier_id
      )) = 1) AS single_account
    FROM vouchers v
    LEFT JOIN voucher_entries ve ON ve.voucher_id = v.id
    LEFT JOIN ledger_accounts la ON la.id = ve.ledger_account_id
    WHERE v.company_id = ${companyId}
    GROUP BY v.id, v.voucher_type, v.currency, v.total_amount, v.deleted_at
    ORDER BY v.id
  `);
  const voucherRows = resultRows<VoucherRow>(voucherResult);

  const vouchers: VoucherAuditSnapshot[] = [];
  const payments: PaymentAuditSnapshot[] = [];
  for (const row of voucherRows) {
    const { voucher, payment } = readVoucherRow(row);
    vouchers.push(voucher);
    if (payment) payments.push(payment);
  }

  const salesResult = await tx.execute(sql`
    WITH sale_items AS (
      SELECT
        si.voucher_id,
        COALESCE(SUM(si.quantity), 0) AS sold_quantity,
        COALESCE(SUM(si.total_cost), 0) AS cogs_value
      FROM sales_items si
      JOIN vouchers v ON v.id = si.voucher_id
      WHERE v.company_id = ${companyId}
      GROUP BY si.voucher_id
    ), movements AS (
      SELECT
        csm.source_id,
        COALESCE(SUM(csm.quantity_delta), 0) AS movement_quantity,
        COALESCE(SUM(csm.quantity_delta * csm.unit_cost), 0) AS movement_value,
        COUNT(*)::int AS movement_count
      FROM canonical_stock_movements csm
      WHERE csm.company_id = ${companyId}
        AND csm.source_type IN (
          'pos-sale', 'pos-import', 'credit-sales-import',
          -- A deleted sale's goods come back under the deletion's own source.
          'voucher_delete_pos_sale', 'bulk_voucher_delete_pos_sale', 'storage_voucher_delete_pos_sale'
        )
      GROUP BY csm.source_id
    ), revenue AS (
      SELECT
        ve.voucher_id,
        COALESCE(SUM(
          CASE
            WHEN lower(COALESCE(la.account_type, '')) = 'income'
              OR upper(COALESCE(la.code, '')) IN ('SALES', 'SALES_REV')
            THEN COALESCE(ve.base_credit_amount, ve.credit_amount, 0)
            ELSE 0
          END
        ), 0) AS revenue_credit
      FROM voucher_entries ve
      JOIN vouchers v ON v.id = ve.voucher_id
      LEFT JOIN ledger_accounts la ON la.id = ve.ledger_account_id
      WHERE v.company_id = ${companyId}
      GROUP BY ve.voucher_id
    )
    SELECT
      v.id AS voucher_id,
      v.total_amount::text AS total_amount,
      v.deleted_at,
      COALESCE(r.revenue_credit, 0)::text AS revenue_credit,
      COALESCE(si.sold_quantity, 0)::text AS sold_quantity,
      COALESCE(si.cogs_value, 0)::text AS cogs_value,
      m.movement_quantity::text AS movement_quantity,
      m.movement_value::text AS movement_value,
      m.movement_count
    FROM vouchers v
    JOIN movements m ON m.source_id = v.id::text
    LEFT JOIN sale_items si ON si.voucher_id = v.id
    LEFT JOIN revenue r ON r.voucher_id = v.id
    WHERE v.company_id = ${companyId} AND v.voucher_type = 'Sales'
    ORDER BY v.id
  `);
  const sales: SaleAuditSnapshot[] = resultRows<SaleRow>(salesResult).map((row) => {
    const voucherId = asPositiveInteger(row.voucher_id, "sale.voucherId");
    return {
      voucherId,
      totalAmount: asDecimal(row.total_amount, `sale:${voucherId}.totalAmount`),
      revenueCredit: asDecimal(row.revenue_credit, `sale:${voucherId}.revenueCredit`),
      revenueRequired: !isSupplierPartner,
      soldQuantity: asDecimal(row.sold_quantity, `sale:${voucherId}.soldQuantity`),
      recordedCogsValue: asDecimal(row.cogs_value, `sale:${voucherId}.cogsValue`),
      inventoryMovementQuantity: asDecimal(row.movement_quantity, `sale:${voucherId}.movementQuantity`),
      inventoryMovementValue: asDecimal(row.movement_value, `sale:${voucherId}.movementValue`),
      inventoryMovementCount: Number(row.movement_count ?? 0),
      cancelled: row.deleted_at != null,
    };
  });
  return { tx, companyId, vouchers, payments, sales };
}
