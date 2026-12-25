import { containers, ledgerAccounts, voucherEntries } from "@shared/schema";
import { and, eq, sql, inArray } from "drizzle-orm";
import type { DbTransaction } from "../../db";
import { logger } from "../../lib/logger";

/** What a company reset keeps: containers still on the water and vouchers touching inter-company credit accounts. */
export async function findPreservedVoucherScopeTx(tx: DbTransaction, companyId: number) {
  // 1. Get OTW container numbers to preserve their Purchase vouchers
  const otwContainers = await tx
    .select({ containerNumber: containers.containerNumber })
    .from(containers)
    .where(and(eq(containers.companyId, companyId), eq(containers.status, "OTW")));

  const otwContainerNumbers = otwContainers.map((c) => c.containerNumber);
  logger.info("OTW containers to preserve:", { otwContainerNumbers: otwContainerNumbers });

  // 2. Get inter-company credit account IDs (accounts with "Credit" in name - e.g., "KINSHASA Credit")
  const interCompanyAccounts = await tx
    .select({ id: ledgerAccounts.id, name: ledgerAccounts.name })
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.companyId, companyId),
        sql`("ledger_accounts"."name" ILIKE '%Credit%'
              OR "ledger_accounts"."code" ~* '^(PO-IC-(AR|AP)-|PCT-(AR|AP)-|IC-(AR|AP|TO|FROM)-|SUP-CUTOVER-)'
              OR right(upper("ledger_accounts"."code"), 7) = '_CREDIT'
              OR "ledger_accounts"."account_type" = 'Intercompany'
              OR EXISTS (SELECT 1 FROM audit_log a WHERE a.company_id = ${companyId}
                 AND a.record_id = ${ledgerAccounts.id} AND a.table_name = 'ledger_accounts'
                 AND a.action = 'update' AND a.changes->'name'->>'old' ILIKE '%Credit%'))`
      )
    );
  const interCompanyAccountIds = new Set(interCompanyAccounts.map((a) => a.id));
  logger.info("Inter-company credit accounts to preserve", {
    accounts: interCompanyAccounts.map((a) => a.name),
  });

  // 3. Get voucher IDs that have entries involving inter-company credit accounts
  const interCompanyAccountIdArray = [...interCompanyAccountIds];
  const interCompanyVoucherEntries =
    interCompanyAccountIdArray.length > 0
      ? await tx
          .select({ voucherId: voucherEntries.voucherId })
          .from(voucherEntries)
          .where(inArray(voucherEntries.ledgerAccountId, interCompanyAccountIdArray))
      : [];
  const interCompanyVoucherIds = new Set(interCompanyVoucherEntries.map((e) => e.voucherId));
  return { interCompanyVoucherIds, otwContainerNumbers };
}
