import { GC_LSHI_MOVEMENT_START } from "@shared/gcLshiMovement";
import type { LubumbashiBasis } from "@shared/erpNetPositionReconciliation";
import { sql } from "drizzle-orm";
import { db } from "../../db";
import { signedMasterOpening, type OpeningSideKind } from "../../services/accounting/balances/openingSide";
import { customerLinksCte } from "../../services/accounting/balances/ledgerBalanceEngineLiveVouchersOf";
import { roundCents, toMoney } from "../../lib/money";

// Snapshot of source amounts only. GC after the cutoff stays in Intercompany.
// Preserve historical entries with no matching company ledger as a separate exception.
async function readSourceTotals(companyId: number, asOf: string) {
  const result = await db.execute<{
    openings: { kind: OpeningSideKind; account_type: string | null; amount: string; side: string | null }[];
    stock: string;
    landed: string;
    controls: string;
    imbalance: string;
    income: string;
    capital: string;
    transfers: string;
    excludedGc: string;
    missingLedger: string;
    unassigned: string;
    worker: string;
    rent: string;
  }>(sql`
  WITH ${customerLinksCte(companyId)}, posted AS (
    SELECT id,effective_date,voucher_date, voucher_type FROM vouchers WHERE company_id = ${companyId}
      AND NOT optional AND deleted_at IS NULL AND COALESCE(effective_date, voucher_date) <= ${asOf}::date
  ), entries AS (
    SELECT l.id IS NULL AND e.ledger_account_id IS NOT NULL AS missing,
      COALESCE(e.ledger_account_id,e.customer_id,e.supplier_id,e.employee_id,e.bank_account_id,e.fixed_asset_id,e.factory_supplier_id) IS NULL AS unassigned,
      em.employee_type='Worker' AS worker, l.code, l.account_type,l.sub_type, coalesce(v.effective_date,v.voucher_date) booked, COALESCE(e.base_debit_amount,e.debit_amount,0)
      - COALESCE(e.base_credit_amount,e.credit_amount,0) AS net
    FROM posted v JOIN voucher_entries e ON e.voucher_id=v.id AND e.company_id=${companyId}
    LEFT JOIN employees em ON em.id=e.employee_id AND em.company_id=e.company_id
    LEFT JOIN ledger_accounts l ON l.id=e.ledger_account_id AND l.company_id=e.company_id
  ), openings AS (
    SELECT 'ledger' AS kind, l.account_type, l.opening_balance, l.opening_balance_side
    FROM ledger_accounts l
    WHERE l.company_id=${companyId} AND l.deleted_at IS NULL AND coalesce(l.sub_type,'')<>'account_migration_clearing' AND l.account_type IN ('Cash','Bank','Asset','Liability','Loans')
      AND NOT EXISTS (SELECT 1 FROM customer_links cl WHERE cl.ledger_account_id=l.id)
    UNION ALL SELECT 'customer', NULL, opening_balance, opening_balance_side FROM customers WHERE company_id=${companyId} AND deleted_at IS NULL
    UNION ALL SELECT 'supplier', NULL, opening_balance, opening_balance_side FROM suppliers WHERE company_id=${companyId} AND deleted_at IS NULL
    UNION ALL SELECT 'employee', NULL, opening_balance, opening_balance_side FROM employees WHERE company_id=${companyId} AND deleted_at IS NULL
    UNION ALL SELECT 'bank', NULL, opening_balance, opening_balance_side FROM bank_accounts WHERE company_id=${companyId} AND deleted_at IS NULL
  ), grouped AS (
    SELECT kind, account_type, opening_balance_side AS side, SUM(opening_balance)::text AS amount
    FROM openings WHERE opening_balance <> 0 GROUP BY kind, account_type, opening_balance_side
  )
  SELECT COALESCE((SELECT SUM(opening_value) FROM stock_items WHERE company_id=${companyId} AND deleted_at IS NULL),0) AS stock,
    COALESCE((SELECT jsonb_agg(g) FROM grouped g),'[]'::jsonb) AS openings,
    COALESCE(SUM(net) FILTER (WHERE account_type='Direct Expense' OR sub_type='Direct Expense' OR code IN ('SUP-CUTOVER-13','PCT-GIT-13')),0) AS landed,
    COALESCE(SUM(net) FILTER (WHERE code IN ('INVENTORY','PRODUCTION_ADJUSTMENT','CONSUMPTION_EXPENSE','STOCK_ADJUSTMENT')),0) AS controls,
    coalesce(sum(-net) filter(where account_type='Income'),0) as income,
    coalesce(sum(-net) filter(where account_type ilike 'equity'),0) as capital,
    coalesce(sum(-net) filter(where sub_type='account_migration_clearing' or code like 'AM-%'),0) as transfers,
    coalesce(sum(-net) filter(where sub_type='hadi_sp_intercompany' and booked<${GC_LSHI_MOVEMENT_START}::date),0) as "excludedGc",
    COALESCE(SUM(-net) FILTER (WHERE missing),0) AS "missingLedger",
    COALESCE(SUM(-net) FILTER (WHERE unassigned),0) AS unassigned,
    COALESCE(SUM(net) FILTER (WHERE worker),0) AS worker,
    COALESCE(SUM(net) FILTER (WHERE code LIKE 'PREP-RENT-%'),0) AS rent,
    COALESCE(SUM(net),0) AS imbalance
  FROM entries
  `);
  const row = result.rows[0];
  if (!row) throw new Error("Missing Lubumbashi balance sources");
  return row;
}

export async function readLubumbashiBasis(companyId: number, asOf: string): Promise<LubumbashiBasis> {
  const row = await readSourceTotals(companyId, asOf);
  return {
    stock: roundCents(row.stock),
    landed: roundCents(row.landed),
    controls: roundCents(row.controls),
    imbalance: roundCents(row.imbalance),
    income: roundCents(row.income),
    capital: roundCents(row.capital),
    transfers: roundCents(row.transfers),
    excludedGc: roundCents(row.excludedGc),
    missingLedger: roundCents(row.missingLedger),
    unassigned: roundCents(row.unassigned),
    worker: roundCents(row.worker),
    rent: roundCents(row.rent),
    accounts: roundCents(
      row.openings.reduce(
        (total, group) => total.plus(signedMasterOpening(group.kind, group.account_type, group.amount, group.side)),
        toMoney(0)
      )
    ),
  };
}
