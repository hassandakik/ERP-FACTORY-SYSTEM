import { db } from "../../db";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { resultRows } from "../../lib/queryResult";
import { sql } from "drizzle-orm";

export function loadFiscalReviewAudit(companyId: number) {
  return db.transaction(async (tx) => {
    await assertTransactionCompanyScope(tx, companyId);
    return resultRows<Record<string, unknown>>(
      await tx.execute(sql`
     SELECT id,action,table_name,record_id,record_identifier,
      user_id,username,created_at::text AS recorded_at,changes
     FROM audit_log WHERE company_id=${companyId}
      AND table_name IN(
       'fiscal_period_closures','accounting_fiscal_review_signoffs',
       'accounting_fiscal_reviewed_closures','accounting_fiscal_review_policy')
     ORDER BY id DESC LIMIT 250
    `)
    );
  });
}
