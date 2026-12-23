import { and, eq, like } from "drizzle-orm";
import { auditLog, voucherEntries } from "@shared/schema";
import type { db } from "../../db";
import type { VoucherReversalLoader } from "./voucherReversal";
import { readCompanyVoucherForUpdate } from "./shared/companyVoucherLock";
import { EXACT_VOUCHER_REVERSAL_SOURCE } from "./shared/exactVoucherReversalIdentity";

/** The concrete drizzle transaction handle, inferred from the shared client. */
type DrizzleTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

const POSTING_AUDIT_TABLE = "accounting_postings";

/**
 * PostgreSQL loader for exact voucher reversals. The voucher row is locked with
 * FOR UPDATE inside the caller-owned transaction so the reversal is derived
 * from one stable immutable accounting snapshot. Company scope is part of the
 * locking query rather than being checked after an unscoped read.
 */
export function createDatabaseVoucherReversalLoader(): VoucherReversalLoader<DrizzleTransaction> {
  return {
    async loadOriginalForUpdate({ tx, companyId, voucherId }) {
      const voucher = await readCompanyVoucherForUpdate(tx, companyId, voucherId);
      if (!voucher) return null;

      const entries = await tx
        .select()
        .from(voucherEntries)
        .where(eq(voucherEntries.voucherId, voucherId))
        .orderBy(voucherEntries.id);

      const [reversalAudit] = await tx
        .select({ id: auditLog.id })
        .from(auditLog)
        .where(
          and(
            eq(auditLog.companyId, companyId),
            eq(auditLog.tableName, POSTING_AUDIT_TABLE),
            eq(auditLog.recordId, voucherId),
            like(auditLog.recordIdentifier, `${EXACT_VOUCHER_REVERSAL_SOURCE}:%`)
          )
        )
        .limit(1);

      return {
        voucher,
        entries,
        isReversal: Boolean(reversalAudit),
      };
    },
  };
}
