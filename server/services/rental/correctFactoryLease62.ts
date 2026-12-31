import { db, pool, type DbTransaction } from "../../db";
import { sql } from "drizzle-orm";
import { logger } from "../../lib/logger";
import { runAsSystemAuditActor, runWithAuditReason } from "../audit/auditActorContext";
import { createTenantDatabaseScope, runWithDatabaseScopeRuntimeContext } from "../security/databaseScopeRuntimeContext";
import { writeAuditEvent } from "../audit";
import { allocateRentalPaymentGroup } from "./allocateRentalPaymentGroup";
import { postAccrualPassTx } from "./shared/accrual-posting";
import { retireVouchersTx } from "../accounting/voucher-retirement/voucherRetirement";
import { removeFactoryDaybookMirrorTx } from "../accounting/factoryDaybookMirrorRemoval";

const actor = { userId: "system", username: "rental-start-november-correction" };
const oldVouchers = [24689,24690,24691,24692];
const oldGroup = "PG2-ca139e468b41d0a84c0d5bccf45f6242-3d3bcde5df1f5cb152b3";

/** One-time, owner-approved correction of the exact previously posted L9 payment. */
export async function correctFactoryLease62() {
  if (process.env.RENDER_SERVICE_ID !== "srv-d6kibgtactks739u7vl0") return;
  try {
    if ((await pool.query("SELECT current_database() AS name")).rows[0]?.name !== "erp_db_qscj_64lv_e7rz_8744_2lm3") return;
    await runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(12, [], "authorized-companies"), () =>
      runAsSystemAuditActor("factory-lease-62-november", () =>
        runWithAuditReason("Owner-approved L9 commencement and existing cash payment moved to November 15", () =>
          db.transaction(async tx => {
            await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('rental-contract:12:62'))`);
            const target = await tx.execute(sql`
              SELECT c.id FROM property_contracts c JOIN property_units u ON u.id=c.unit_id
              WHERE c.id=62 AND c.company_id=12 AND c.module='FACTORY' AND c.status='ACTIVE'
                AND u.company_id=12 AND u.id=88 AND u.unit_number='L9 GOVERNMENT' AND c.start_date='2026-10-15'
                AND c.billing_policy='ANNIVERSARY' AND c.rental_amount=3623.67 AND c.currency='USD'
                AND NOT EXISTS (SELECT 1 FROM audit_log WHERE company_id=12 AND table_name='property_contracts'
                  AND record_id=62 AND username=${actor.username})
              FOR UPDATE OF c
            `);
            if (!target.rows.length) return;
            await replacePayment(tx);
            logger.info("FACTORY_LEASE_62_NOVEMBER_RECONCILED");
          })
        )
      )
    );
  } catch (error) {
    logger.error("FACTORY_LEASE_62_NOVEMBER_REFUSED", {error: String(error)});
  }
}

async function replacePayment(tx: DbTransaction) {
  // Lock and confirm the complete prior allocation and the four posted vouchers.
  const months = await tx.execute(sql`
    SELECT ml.id FROM property_monthly_ledger ml JOIN property_payments p ON p.ledger_row_id=ml.id
    WHERE ml.contract_id=62 AND ml.company_id=12 AND ml.module='FACTORY' AND ml.unit_id=88
      AND ml.notes IS NULL AND ml.voucher_id IS NULL AND p.contract_id=62 AND p.company_id=12
      AND p.module='FACTORY' AND p.unit_id=88 AND p.payment_group_id=${oldGroup}
      AND p.payment_date='2026-10-15' AND p.posting_status='POSTED' AND p.cash_account_id=707
      AND p.voucher_id=24689 AND p.currency='USD' AND p.exchange_rate=1
      AND p.for_year=ml.year AND p.for_month=ml.month
      AND p.amount=ml.paid_amount AND p.amount=ml.expected_amount
      AND ((ml.id=1174118 AND ml.year=2026 AND ml.month=10 AND p.id=658 AND p.amount=2898.92 AND ml.accrual_voucher_id=24690)
        OR (ml.id=1174119 AND ml.year=2026 AND ml.month=11 AND p.id=659 AND p.amount=2898.94 AND ml.accrual_voucher_id=24691)
        OR (ml.id=1174120 AND ml.year=2026 AND ml.month=12 AND p.id=660 AND p.amount=2898.94 AND ml.accrual_voucher_id=24692)
        OR (ml.id=1174492 AND ml.year=2027 AND ml.month=1 AND p.id=661 AND p.amount=2898.94 AND ml.accrual_voucher_id IS NULL)
        OR (ml.id=1174493 AND ml.year=2027 AND ml.month=2 AND p.id=662 AND p.amount=2898.94 AND ml.accrual_voucher_id IS NULL))
    FOR UPDATE OF ml,p
  `);
  const checks = await tx.execute(sql`
    SELECT (SELECT count(*) FROM property_monthly_ledger WHERE contract_id=62)=5 AS months_ok,
      (SELECT count(*) FROM property_payments WHERE contract_id=62)=5 AS payments_ok,
      NOT EXISTS (SELECT 1 FROM property_payments WHERE voucher_id IN (24689,24690,24691,24692) AND contract_id<>62) AS payments_exclusive,
      NOT EXISTS (SELECT 1 FROM property_monthly_ledger WHERE (accrual_voucher_id IN (24689,24690,24691,24692)
        OR voucher_id IN (24689,24690,24691,24692)) AND contract_id<>62) AS months_exclusive,
      NOT EXISTS (SELECT 1 FROM inter_company_transfers WHERE source_payment_id BETWEEN 658 AND 662
        OR from_voucher_id IN (24689,24690,24691,24692) OR to_voucher_id IN (24689,24690,24691,24692)) AS transfers_ok,
      NOT EXISTS (SELECT 1 FROM accounting_rental_expense_links WHERE voucher_id IN (24689,24690,24691,24692) AND voided_at IS NULL) AS links_ok,
      EXISTS (SELECT 1 FROM ledger_accounts WHERE company_id=12 AND id=707 AND name='Cash' AND active AND deleted_at IS NULL) AS cash_ok
  `);
  if (months.rows.length!==5 || Object.values(checks.rows[0] ?? {}).length!==7 ||
      !Object.values(checks.rows[0] ?? {}).every(v=>v===true))
    throw new Error("L9 allocation changed since review");
  const old = await tx.execute(sql`
    SELECT id FROM vouchers WHERE company_id=12 AND deleted_at IS NULL AND NOT optional
      AND ((id=24689 AND voucher_type='Payment' AND voucher_date='2026-10-15' AND total_amount=14494.68)
        OR (id=24690 AND voucher_type='Journal' AND voucher_date='2026-10-15' AND total_amount=2898.92)
        OR (id=24691 AND voucher_type='Journal' AND voucher_date='2026-11-30' AND total_amount=2898.94)
        OR (id=24692 AND voucher_type='Journal' AND voucher_date='2026-12-31' AND total_amount=2898.94))
    FOR UPDATE
  `);
  const cash = await tx.execute(sql`
    SELECT id FROM voucher_entries WHERE company_id=12 AND voucher_id IN (24689,24690,24691,24692)
      AND ledger_account_id=707 FOR UPDATE
  `);
  const exactCash = await tx.execute(sql`
    SELECT id FROM voucher_entries WHERE company_id=12 AND voucher_id=24689 AND ledger_account_id=707
      AND credit_amount=14494.68 AND debit_amount=0
  `);
  if (old.rows.length!==4 || cash.rows.length!==1 || exactCash.rows.length!==1)
    throw new Error("L9 voucher history changed since review");

  // Retire the October cash voucher and associated recognition journals in the
  // same transaction as the replacement. The original remains in the audit history.
  await retireVouchersTx(tx,{companyId:12,voucherIds:oldVouchers,
    reason:"L9 November commencement and cash date correction",actor});
  for (const voucherId of oldVouchers)
    await removeFactoryDaybookMirrorTx({tx,companyId:12,voucherId});
  await tx.execute(sql`DELETE FROM property_payments WHERE contract_id=62 AND company_id=12 AND payment_group_id=${oldGroup}`);
  await tx.execute(sql`UPDATE property_monthly_ledger SET accrual_voucher_id=NULL,paid_amount=0,
    expected_amount=3623.67,used_prepaid_account=false,used_advance_account=false
    WHERE contract_id=62 AND company_id=12`);
  await tx.execute(sql`DELETE FROM property_monthly_ledger WHERE contract_id=62 AND company_id=12 AND year=2026 AND month=10`);
  await tx.execute(sql`UPDATE property_contracts SET start_date='2026-11-15' WHERE id=62 AND company_id=12`);

  const payment = await allocateRentalPaymentGroup({
    companyId:12,contractCompanyId:12,module:"FACTORY",cashAccountId:707,
    contract:{id:62,companyId:12,module:"FACTORY",unitId:88,startDate:"2026-11-15",billingPolicy:"ANNIVERSARY",
      currency:"USD",rentalAmount:"3623.67"},
    unit:{unitNumber:"L9 GOVERNMENT",locationGroup:"LEBANON, BEIRUT PORT",unitType:"SHOP"},
    paymentDate:"2026-11-15",clientDate:"2026-12-31",amount:"14494.68",currency:"USD",exchangeRate:"1",
    notes:"L9 November 15, 2026 through March 14, 2027",shopExpenseAccountName:"Rent Expense - Factory Shops",
    incomeAccountName:"Rental Income",audit:{actor,trigger:"manual"},clientRequestId:"factory-lease-62-20261115"
  },tx);
  if (!payment.postedNow) throw new Error("Rent posting incomplete");
  const paid = await tx.execute(sql`
    SELECT ml.id,ml.month,p.voucher_id FROM property_monthly_ledger ml JOIN property_payments p ON p.ledger_row_id=ml.id
    JOIN vouchers v ON v.id=p.voucher_id AND v.deleted_at IS NULL AND NOT v.optional AND v.company_id=12
    JOIN voucher_entries e ON e.voucher_id=v.id AND e.ledger_account_id=707 AND e.credit_amount=14494.68 AND e.debit_amount=0
    WHERE p.contract_id=62 AND ml.contract_id=62 AND p.payment_date='2026-11-15' AND p.posting_status='POSTED'
      AND v.voucher_date='2026-11-15' AND v.total_amount=14494.68 AND p.payment_group_id=${payment.paymentGroupId}
      AND ml.year*100+ml.month IN (202611,202612,202701,202702)
      AND p.amount=3623.67 AND ml.expected_amount=3623.67 AND ml.paid_amount=3623.67
  `);
  if (paid.rows.length!==4 || new Set(paid.rows.map(r=>r.month)).size!==4 ||
      new Set(paid.rows.map(r=>r.voucher_id)).size!==1) throw new Error("Incorrect cash or rent allocation");
  const dec = paid.rows.find(r=>Number(r.month)===12);
  if (!dec) throw new Error("December allocation missing");
  const narration = "Prepaid rent recognized - L9 GOVERNMENT - 12/2026";
  await postAccrualPassTx(tx,{companyId:12,module:"FACTORY",pass:"prepaid-recognition",
    voucherDate:"2026-12-31",description:narration,currency:"USD",
    lines:[{ledgerAccountId:868,debit:"3623.67",narration},{ledgerAccountId:2202,credit:"3623.67",narration}],
    ledgerRowIds:[Number(dec.id)],options:{actor,trigger:"manual"}});
  await writeAuditEvent({...actor,companyId:12,action:"update",tableName:"property_contracts",
    recordId:62,recordIdentifier:"Contract#62 Unit#88",
    changes:{startDate:{old:"2026-10-15",new:"2026-11-15"},
      paymentDate:{old:"2026-10-15",new:"2026-11-15"},
      paymentVoucher:{old:24689,new:Number(paid.rows[0].voucher_id)},
      allocation:{old:"Five partial months",new:"Four months at 3623.67"}
    }},tx);
}
