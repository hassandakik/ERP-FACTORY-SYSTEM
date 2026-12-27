import { db } from "../../db";
import { auditLog, vouchers } from "@shared/schema";
import { and, eq, desc, inArray } from "drizzle-orm";
import {
  RESET_AUDIT_TABLE,
  SOFT_RESET_IDENTIFIER,
  NO_RESET_TO_UNDO_MESSAGE,
  chunk,
  ID_CHUNK_SIZE,
  UNDO_RESET_IDENTIFIER,
  auditPages,
} from "./companyResetAudit";
import { softResetMarker } from "../../routes/admin/companyResetGuards";
import { HttpError } from "../../lib/httpHandlers";
import { writeAuditEvent } from "../audit";

interface UndoCompanyResetInput {
  companyId: number;
  auditActor: { userId: string; username: string };
}

export function undoCompanyReset({ companyId, auditActor }: UndoCompanyResetInput) {
  return db.transaction(async (tx) => {
    const [lastReset] = await tx
      .select({ id: auditLog.id, changes: auditLog.changes })
      .from(auditLog)
      .where(
        and(
          eq(auditLog.companyId, companyId),
          eq(auditLog.tableName, RESET_AUDIT_TABLE),
          eq(auditLog.action, "delete"),
          eq(auditLog.recordIdentifier, SOFT_RESET_IDENTIFIER)
        )
      )
      .orderBy(desc(auditLog.id))
      .limit(1);
    const marker = lastReset ? softResetMarker(lastReset.changes) : null;
    if (!lastReset || !marker) throw new HttpError(404, NO_RESET_TO_UNDO_MESSAGE);

    const [alreadyUndone] = await tx
      .select({ id: auditLog.id })
      .from(auditLog)
      .where(
        and(
          eq(auditLog.companyId, companyId),
          eq(auditLog.tableName, RESET_AUDIT_TABLE),
          eq(auditLog.action, "restore"),
          eq(auditLog.recordId, lastReset.id)
        )
      )
      .limit(1);
    if (alreadyUndone) throw new HttpError(404, NO_RESET_TO_UNDO_MESSAGE);

    const restored: number[] = [];
    const scopes = marker.voucherIds ? chunk(marker.voucherIds, ID_CHUNK_SIZE) : [null];
    for (const ids of scopes) {
      const rows = await tx
        .update(vouchers)
        .set({ deletedAt: null })
        .where(
          and(
            eq(vouchers.companyId, companyId),
            eq(vouchers.deletedAt, marker.resetAt),
            ...(ids ? [inArray(vouchers.id, ids)] : [])
          )
        )
        .returning({ id: vouchers.id });
      restored.push(...rows.map((row) => row.id));
    }

    await writeAuditEvent(
      {
        ...auditActor,
        companyId,
        action: "restore",
        tableName: RESET_AUDIT_TABLE,
        recordId: lastReset.id,
        recordIdentifier: UNDO_RESET_IDENTIFIER,
        changes: {
          vouchers: {
            old: { deletedAt: marker.resetAt.toISOString() },
            new: { deletedAt: null, vouchersRestored: restored.length, voucherIds: auditPages(restored) },
          },
        },
      },
      tx
    );
    return restored.length;
  });
}
