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
};

export function asPositiveInteger(value: unknown, field: string): number {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new Phase3AccountingAuditError("PHASE3_DATABASE_ROW_INVALID", `${field} must be a positive integer`);
  }
  return parsed;
}

export function asDecimal(value: unknown, field: string): string {
  const normalized = String(value ?? "").trim();
  if (!normalized) {
    throw new Phase3AccountingAuditError("PHASE3_DATABASE_ROW_INVALID", `${field} is required`);
  }
  return normalized;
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
      ), 0)::text AS cash_tx_credit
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
    const voucherId = asPositiveInteger(row.voucher_id, "voucher.voucherId");
    const voucherType = String(row.voucher_type ?? "").trim();
    const totalAmount = asDecimal(row.total_amount, `voucher:${voucherId}.totalAmount`);
    const baseDebit = asDecimal(row.base_debit, `voucher:${voucherId}.baseDebit`);
    const baseCredit = asDecimal(row.base_credit, `voucher:${voucherId}.baseCredit`);
    const txDebit = asDecimal(row.tx_debit, `voucher:${voucherId}.txDebit`);
    const txCredit = asDecimal(row.tx_credit, `voucher:${voucherId}.txCredit`);
    const isErpPosSale = voucherType === "Sales";

    vouchers.push({
      voucherId,
      voucherType,
      totalAmount,
      ledgerDebit: baseDebit,
      ledgerCredit: baseCredit,
      // Generic ERP POS headers are USD even when their display currency is CFA/EUR.
      documentDebit: isErpPosSale ? baseDebit : txDebit,
      documentCredit: isErpPosSale ? baseCredit : txCredit,
      ledgerExpectation: classifyVoucherLedgerExpectation(voucherType),
      cancelled: row.deleted_at != null,
    });

    if (voucherType === "Payment" || voucherType === "Receipt") {
      payments.push({
        voucherId,
        voucherType,
        totalAmount,
        ledgerDebit: baseDebit,
        ledgerCredit: baseCredit,
        cashDebit: asDecimal(row.cash_tx_debit, `payment:${voucherId}.cashDebit`),
        cashCredit: asDecimal(row.cash_tx_credit, `payment:${voucherId}.cashCredit`),
        cancelled: row.deleted_at != null,
      });
    }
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
        COALESCE(SUM(csm.quantity_delta * csm.unit_cost), 0) AS movement_value
      FROM canonical_stock_movements csm
      WHERE csm.company_id = ${companyId}
        AND csm.source_type IN ('pos-sale', 'pos-import')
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
      m.movement_value::text AS movement_value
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
      cancelled: row.deleted_at != null,
    };
  });
  return { tx, companyId, vouchers, payments, sales };
}
