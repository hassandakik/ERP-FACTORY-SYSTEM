import { db, pool } from "../../db";
import { sql } from "drizzle-orm";
import { logger } from "../../lib/logger";
import { runAsSystemAuditActor, runWithAuditReason } from "../audit/auditActorContext";
import { createTenantDatabaseScope, runWithDatabaseScopeRuntimeContext } from "../security/databaseScopeRuntimeContext";
import { reconcileRentalStart } from "./reconcileRentalStart";
import { writeAuditEvent } from "../audit";

const actor = { userId: "system", username: "rental-start-correction" };
export async function correctFactoryLease62() {
  if (process.env.RENDER_SERVICE_ID !== "srv-d6kibgtactks739u7vl0") return;
  try {
    if ((await pool.query("SELECT current_database() AS name")).rows[0]?.name !== "erp_db_qscj_64lv_e7rz_8744_2lm3") return;
    await runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(12, [], "authorized-companies"), () =>
      runAsSystemAuditActor("factory-lease-62", () =>
        runWithAuditReason("Correct Factory L9 lease commencement to October 15", () =>
          db.transaction(async tx => {
            await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('rental-contract:12:62'))`);
            const target = await tx.execute(sql`
              SELECT c.id FROM property_contracts c JOIN property_units u ON u.id=c.unit_id
              WHERE c.id=62 AND c.company_id=12 AND c.module='FACTORY' AND c.status='ACTIVE'
                AND u.company_id=12 AND u.id=88 AND u.unit_number='l9' AND c.start_date='2026-09-15'
                AND c.billing_policy='ANNIVERSARY' AND c.rental_amount=3623.67 AND c.currency='USD'
                AND c.created_at::date='2026-12-31'
                AND EXISTS (SELECT 1 FROM property_monthly_ledger WHERE contract_id=62 AND year=2026
                  AND month=9 AND accrual_voucher_id=24679 AND expected_amount=3623.67)
                AND NOT EXISTS (SELECT 1 FROM property_payments WHERE contract_id=62)
                AND NOT EXISTS (SELECT 1 FROM audit_log WHERE company_id=12 AND table_name='property_contracts'
                  AND record_id=62 AND username='rental-start-correction')
              FOR UPDATE OF c
            `);
            if (!target.rows.length) return;
            await reconcileRentalStart(tx, 12, 62, "2026-10-15", actor);
            await tx.execute(sql`UPDATE property_contracts SET start_date='2026-10-15' WHERE id=62 AND company_id=12`);
            await settle(tx);
            await writeAuditEvent({ ...actor, companyId:12, action:"update", tableName:"property_contracts",
              recordId:62, recordIdentifier:"Contract#62 Unit#88",
              changes:{startDate:{old:"2026-09-15",new:"2026-10-15"}} },tx);
          })
        )
      )
    );
  } catch (error) {
    logger.error("FACTORY_LEASE_62_REFUSED", {error: String(error)});
  }
}

import { allocateRentalPaymentGroup } from "./allocateRentalPaymentGroup";
import { postAccrualPassTx } from "./shared/accrual-posting";
import { retireVouchersTx } from "../accounting/voucher-retirement/voucherRetirement";
import type { DbTransaction } from "../../db";

async function settle(tx: DbTransaction) {
  const verified = await tx.execute(sql`
    SELECT ml.id FROM property_monthly_ledger ml JOIN vouchers v ON v.id=ml.accrual_voucher_id
    WHERE ml.contract_id=62 AND ml.company_id=12 AND ml.year=2026 AND ml.month BETWEEN 10 AND 12
      AND ml.unit_id=88 AND ml.module='FACTORY' AND ml.expected_amount=3623.67 AND ml.paid_amount=0
      AND ml.voucher_id IS NULL AND ml.notes IS NULL AND NOT ml.used_prepaid_account AND NOT ml.used_advance_account
      AND v.id=24670+ml.month AND v.company_id=12 AND v.deleted_at IS NULL AND NOT v.optional
      AND v.total_amount=3623.67 AND v.description='Rent accrual - 12 - '||ml.month||'/2026'
      AND NOT EXISTS (SELECT 1 FROM property_monthly_ledger other WHERE other.id<>ml.id
        AND (other.accrual_voucher_id=v.id OR other.voucher_id=v.id))
      AND NOT EXISTS (SELECT 1 FROM vouchers x WHERE x.company_id=12 AND x.deleted_at IS NULL
        AND x.total_amount=14494.68 AND x.voucher_type='Payment')
      AND EXISTS (SELECT 1 FROM ledger_accounts WHERE company_id=12 AND id=707 AND name='Cash' AND active AND deleted_at IS NULL)
      AND NOT EXISTS (SELECT 1 FROM property_payments WHERE contract_id=62)
    FOR UPDATE OF ml,v
  `);
  if (verified.rows.length!==3) throw new Error("Lease accruals or cash state changed");
  await retireVouchersTx(tx,{companyId:12,voucherIds:[24680,24681,24682],reason:"Replace rent with agreed five-month allocation",actor});
  await tx.execute(sql`UPDATE property_monthly_ledger SET accrual_voucher_id=NULL,
    expected_amount=CASE WHEN month=10 THEN 2898.92 ELSE 2898.94 END
    WHERE contract_id=62 AND year=2026 AND month BETWEEN 10 AND 12`);
  // Only this payment has the negotiated rate. The contract resumes its normal rate March 15.
  const payment = await allocateRentalPaymentGroup({
    companyId:12,contractCompanyId:12,module:"FACTORY",cashAccountId:707,
    contract:{id:62,companyId:12,module:"FACTORY",unitId:88,startDate:"2026-10-15",billingPolicy:"ANNIVERSARY",
      currency:"USD",rentalAmount:"2898.94"},
    unit:{unitNumber:"l9",locationGroup:"LEBANON, BEIRUT PORT",unitType:"SHOP"},
    paymentDate:"2026-10-15",clientDate:"2026-12-31",amount:"14494.68",currency:"USD",exchangeRate:"1",
    notes:"L9 October 15, 2026 through March 14, 2027",shopExpenseAccountName:"Rent Expense - Factory Shops",
    incomeAccountName:"Rental Income",audit:{actor,trigger:"manual"},clientRequestId:"factory-lease-62-20261015"
  },tx);
  if (!payment.postedNow) throw new Error("Rent posting incomplete");
  await tx.execute(sql`UPDATE property_monthly_ledger SET expected_amount=2898.94
    WHERE contract_id=62 AND year=2027 AND month IN (1,2) AND expected_amount=0`);
  const paid = await tx.execute(sql`
    SELECT ml.id,ml.month FROM property_monthly_ledger ml JOIN property_payments p ON p.ledger_row_id=ml.id
    JOIN vouchers v ON v.id=p.voucher_id AND v.deleted_at IS NULL AND NOT v.optional AND v.company_id=12
    JOIN voucher_entries e ON e.voucher_id=v.id AND e.ledger_account_id=707 AND e.credit_amount=14494.68
    WHERE p.contract_id=62 AND ml.contract_id=62 AND p.payment_date='2026-10-15' AND p.posting_status='POSTED'
      AND v.voucher_date='2026-10-15' AND v.total_amount=14494.68 AND p.payment_group_id=${payment.paymentGroupId}
      AND ml.year*100+ml.month IN (202610,202611,202612,202701,202702)
      AND p.amount=ml.expected_amount AND p.amount=CASE WHEN ml.month=10 THEN 2898.92 ELSE 2898.94 END
  `);
  if (new Set(paid.rows.map(r=>r.month)).size!==5) throw new Error("Incorrect cash or lease split");
  for (const r of paid.rows) {
    if (r.month!==11 && r.month!==12) continue;
    const narration = "Prepaid rent recognized - l9 - "+r.month+"/2026";
    await postAccrualPassTx(tx,{companyId:12,module:"FACTORY",pass:"prepaid-recognition",
      voucherDate:r.month===11?"2026-11-30":"2026-12-31",description:narration,currency:"USD",
      lines:[{ledgerAccountId:868,debit:"2898.94",narration},{ledgerAccountId:2202,credit:"2898.94",narration}],
      ledgerRowIds:[Number(r.id)],options:{actor,trigger:"manual"}});
  }
}
