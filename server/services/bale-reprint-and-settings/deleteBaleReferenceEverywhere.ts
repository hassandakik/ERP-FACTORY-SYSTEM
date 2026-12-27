import { db } from "../../db";
import { sql } from "drizzle-orm";
import { PRIORITY_SCAN_LOCK_NAMESPACE } from "../factory/customer-orders/priority-scan-queue/priorityScanQueue";
import { deletePhysicalFactoryBalesTx } from "../../routes/factory/stock/physicalBaleDeletion";
import { writeAuditEvent } from "../audit/auditService";

interface DeleteBaleReferenceEverywhereInput {
  companyId: number;
  baleId: number;
  referenceNumber: string;
  bale: { status: string };
  sessionUserId: string | undefined;
  sessionUsername: string | undefined;
}

export function deleteBaleReferenceEverywhere({
  companyId,
  baleId,
  referenceNumber,
  bale,
  sessionUserId,
  sessionUsername,
}: DeleteBaleReferenceEverywhereInput) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${PRIORITY_SCAN_LOCK_NAMESPACE}, ${companyId})`);
    await deletePhysicalFactoryBalesTx(tx, {
      companyId,
      baleIds: [baleId],
      actorId: sessionUserId == null ? null : String(sessionUserId),
      actorName: String(sessionUsername || sessionUserId || "unknown"),
      reason: "Bale deleted everywhere from Barcode Lookup",
    });
    // Audit in the deletion's transaction ("Deleted by" on the barcode lookup).
    await writeAuditEvent(
      {
        userId: String(sessionUserId ?? "unknown"),
        username: sessionUsername || "unknown",
        companyId,
        action: "delete",
        tableName: "factory_bales",
        recordId: baleId,
        recordIdentifier: referenceNumber,
        changes: { status: { old: bale.status, new: "DELETED" } },
      },
      tx
    );
  });
}
