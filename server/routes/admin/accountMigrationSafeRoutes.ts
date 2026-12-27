import type { Express } from "express";
import { and, desc, eq } from "drizzle-orm";
import { db } from "../../db";
import { requireAuth, requireRole } from "../../auth";
import { auditLog } from "@shared/schema";

import {
  EXECUTE_ACTION,
  UNDO_ACTION,
  idArray,
  positiveInt,
  registerAccountMigrationPendingRoutes,
  resolveAccountMigrationDatabaseScope,
  respondWithError,
  sameIds,
  savedMigration,
} from "./registerAccountMigrationPendingRoutes";
import { registerAccountMigrationExecuteRoutes } from "./registerAccountMigrationExecuteRoutes";
import { registerStatementHandoverRoutes } from "./registerStatementHandoverRoutes";
import { registerLegacyFreightAdjustmentRoutes } from "./registerLegacyFreightAdjustmentRoutes";

import { validateRequest } from "../../lib/validateRequest";
import { undoAccountMigrationInput } from "./accountMigrationWriteSchemas";

import { undoAccountMigration } from "../../services/admin/undoAccountMigration";

export function registerAccountMigrationSafeRoutes(app: Express) {
  registerAccountMigrationPendingRoutes(app);
  registerAccountMigrationExecuteRoutes(app);
  registerStatementHandoverRoutes(app);
  registerLegacyFreightAdjustmentRoutes(app);
  registerAccountMigrationUndoRoutes(app);
}

function registerAccountMigrationUndoRoutes(app: Express) {
  app.post(
    "/api/admin/account-migration/undo",
    requireAuth,
    requireRole("Admin", "Developer"),
    validateRequest(undoAccountMigrationInput),
    async (req, res, next) => {
      const accountIds = idArray(
        Array.isArray(req.body?.accounts)
          ? req.body.accounts.map((account: { accountId?: unknown } | null | undefined) => account?.accountId)
          : null
      );
      const movedVoucherIds = idArray(req.body?.movedVoucherIds, true);
      const srcCompanyId = positiveInt(req.body?.srcCompanyId);
      const destCompanyId = positiveInt(req.body?.destCompanyId);
      if (!accountIds || !movedVoucherIds || !srcCompanyId || !destCompanyId) {
        return res.status(400).json({ message: "Invalid migration undo payload." });
      }

      try {
        const databaseScope = await resolveAccountMigrationDatabaseScope(req, srcCompanyId, destCompanyId);
        const recentLogs = await db
          .select()
          .from(auditLog)
          .where(and(eq(auditLog.action, EXECUTE_ACTION), eq(auditLog.companyId, srcCompanyId)))
          .orderBy(desc(auditLog.createdAt))
          .limit(100);
        const audit = recentLogs.find((row) => {
          const saved = savedMigration(row.changes);
          return (
            saved !== null &&
            saved.destCompanyId === destCompanyId &&
            sameIds(saved.accountIds, accountIds) &&
            sameIds(saved.movedVoucherIds, movedVoucherIds)
          );
        });
        if (!audit) return next();
        const saved = savedMigration(audit.changes);
        if (!saved) return next();

        const [alreadyUndone] = await db
          .select({ id: auditLog.id })
          .from(auditLog)
          .where(and(eq(auditLog.action, UNDO_ACTION), eq(auditLog.recordIdentifier, saved.migrationId)))
          .limit(1);
        if (alreadyUndone) {
          return res.status(409).json({ message: "This migration has already been undone." });
        }

        await undoAccountMigration({
          databaseScope,
          srcCompanyId,
          destCompanyId,
          accountIds,
          saved,
          sessionUserId: req.session?.userId,
          sessionUsername: req.session?.username,
        });

        return res.json({ success: true, restoredAccountCount: accountIds.length });
      } catch (error: unknown) {
        return respondWithError(res, error);
      }
    }
  );
}
