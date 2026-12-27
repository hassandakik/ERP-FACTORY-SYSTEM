import type { Express, NextFunction, Request, Response } from "express";
import { sql } from "drizzle-orm";
import { db } from "../../db";
import { requireAuth, requireNonPOS } from "../../auth";
import { getErrorMessage } from "../../lib/httpHandlers";
import { validateRequest } from "../../lib/validateRequest";
import { writeAuditEvent } from "../../services/audit/auditService";
import { permanentDeleteInput } from "../../services/admin/deleted-items/permanent-delete";
import { PERMANENT_DELETE_ROLES, rowIdentifier } from "../../services/admin/deleted-items/permanent-delete-helpers";
import { apiError } from "@shared/i18n/serverMessages";
import {
  ConsumedMixBatchError,
  logPermanentDeleteFailure,
} from "../../services/admin/dependentDeletedItemPermanentHelpers";
import {
  type Tx,
  type DeletionAudit,
  PERMANENT_DELETE_PATH,
  REMOVERS,
  PERMANENT_DELETE_LOCK_NAMESPACE,
} from "../../services/admin/dependentDeletedItemReferences";

/** Writes the row as it was, in the transaction that deletes it. */
function deletionAudit(tx: Tx, session: Request["session"], tableName: string, itemId: number): DeletionAudit {
  return (row, dependents = {}) =>
    writeAuditEvent(
      {
        userId: session.userId ?? "unknown",
        username: session.username || "unknown",
        companyId: session.currentCompanyId,
        action: "delete",
        tableName,
        recordId: itemId,
        recordIdentifier: rowIdentifier(row),
        changes: {
          permanentDelete: { new: true },
          row: { old: row },
          ...Object.fromEntries(Object.entries(dependents).map(([key, value]) => [key, { old: value }])),
        },
      },
      tx
    );
}

/** The record to delete, or the refusal: only Admin and Owner may, as for every other type (permanentDeleteStep). */
function deletionTarget(
  req: Request
): { itemId: number; companyId: number } | { status: number; body: { message: string } } {
  if (!PERMANENT_DELETE_ROLES.has(req.user?.role ?? "")) return { status: 403, body: apiError("ROLE_FORBIDDEN") };
  const itemId = Number.parseInt(req.params.id, 10);
  if (!Number.isSafeInteger(itemId) || itemId <= 0) return { status: 400, body: { message: "Invalid item ID" } };
  const companyId = req.session.currentCompanyId;
  if (!companyId) return { status: 400, body: { message: "No company selected" } };
  return { itemId, companyId };
}

/**
 * Handles permanent deletion for records whose dependent tables are not fully
 * represented by the older Deleted Items route. Register this route before
 * registerDeletedItemsRoutes; unhandled types skip to the legacy route.
 */
export function registerDependentDeletedItemPermanentRoutes(app: Express): void {
  app.delete(
    PERMANENT_DELETE_PATH,
    (req: Request, _res: Response, next: NextFunction) => {
      if (!Object.hasOwn(REMOVERS, req.params.type)) return next("route");
      return next();
    },
    requireAuth,
    requireNonPOS,
    validateRequest(permanentDeleteInput),
    async (req: Request, res: Response) => {
      const { type } = req.params;
      const target = deletionTarget(req);
      if ("status" in target) return res.status(target.status).json(target.body);
      const { itemId, companyId } = target;

      try {
        const deleted = await db.transaction(async (tx) => {
          // The Deleted Items screen sends bulk requests together. Serialize every
          // destructive cleanup for the same company on this transaction's existing
          // connection, avoiding cross-linked mix-batch deadlocks without consuming
          // a second pool connection per waiting request.
          await tx.execute(
            sql`SELECT pg_advisory_xact_lock(${PERMANENT_DELETE_LOCK_NAMESPACE}::integer, ${companyId}::integer)`
          );

          const { table, remove } = REMOVERS[type];
          return remove(tx, itemId, companyId, deletionAudit(tx, req.session, table, itemId));
        });

        if (!deleted) {
          return res.status(404).json({ message: `${type} not found in Deleted Items` });
        }

        return res.json({ message: `${type} permanently deleted` });
      } catch (error: unknown) {
        if (error instanceof ConsumedMixBatchError) {
          return res.status(409).json({ message: error.message, code: error.code, consumers: error.consumers });
        }
        const databaseError = logPermanentDeleteFailure(error, type, itemId, companyId);
        return res.status(500).json({
          message: databaseError.message || getErrorMessage(error),
          ...(databaseError.code ? { code: databaseError.code } : {}),
          ...(databaseError.constraint ? { constraint: databaseError.constraint } : {}),
        });
      }
    }
  );
}
