import { and, eq, inArray } from "drizzle-orm";
import { vouchers, voucherEntries } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { auditDigest } from "./cutoverAuditCore";
import type { CutoverBaseline } from "./supplierTransferPlan";

/** Ledger totals alone cannot detect offsetting edits to original documents.
 * Compare complete original headers and every entry before and after rehearsal.
 * Bound the IN lists; check company ownership explicitly on every read.
 */
export async function assertOriginalVoucherEvidence(
  tx: DbTransaction, baseline: CutoverBaseline, companyIds: readonly number[]
) {
  const documents = baseline.data.documents;
  const allowed = new Set(companyIds);
  const entriesByVoucher = new Map<number, typeof documents.entries>();
  for (const entry of documents.entries) {
    const entries = entriesByVoucher.get(entry.voucherId) ?? [];
    entries.push(entry);
    entriesByVoucher.set(entry.voucherId, entries);
  }
  for (const companyId of [...allowed].sort((a,b)=>a-b)) {
    const originals = documents.voucherRows.filter(row=>row.companyId===companyId).sort((a,b)=>a.id-b.id);
    if (!originals.length) continue;
    await assertTransactionCompanyScope(tx, companyId);
    for (let start=0;start<originals.length;start+=1000) {
      const expected = originals.slice(start,start+1000);
      const ids = expected.map(row=>row.id);
      const actual = await tx.select().from(vouchers)
        .where(and(eq(vouchers.companyId,companyId),inArray(vouchers.id,ids))).orderBy(vouchers.id).for("update");
      const expectedEntries = ids.flatMap(id=>entriesByVoucher.get(id)??[]).sort((a,b)=>a.id-b.id);
      const actualEntries = await tx.select().from(voucherEntries)
        .where(and(eq(voucherEntries.companyId,companyId),inArray(voucherEntries.voucherId,ids)))
        .orderBy(voucherEntries.id).for("update");
      if (auditDigest(expected)!==auditDigest(actual)||auditDigest(expectedEntries)!==auditDigest(actualEntries))
        throw new Error("Original voucher headers or entries changed in company #"+companyId);
    }
  }
}
