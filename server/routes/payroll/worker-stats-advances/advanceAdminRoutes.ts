import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import type { Express, Request, Response } from "express";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { eq, and, inArray } from "drizzle-orm";
import { factoryWorkers, factoryWorkerAdvances } from "@shared/schema";
import { getFactoryCompanyId } from "./helpers";
import { loadFactoryAdvanceReconciliation } from "../../../services/payroll/factoryAdvanceReconciliation";
import { z } from "zod";
import {
  emptyQuery,
  idParams,
  validateRequest,
  validatedInput,
  type RequestSchemas,
} from "../../../lib/validateRequest";
import { registerWorkerAdvanceBulkRoutes, numeric, text } from "./registerWorkerAdvanceBulkRoutes";

const updateAdvanceInput = {
  params: idParams,
  query: emptyQuery,
  body: z.strictObject({
    // Read before the session company (no client sends it).
    companyId: numeric.optional(),
    notes: text,
    advanceDate: text,
  }),
} satisfies RequestSchemas;

export function registerWorkerAdvanceAdminRoutes(app: Express) {
  registerWorkerAdvanceBulkRoutes(app);

  // PATCH /api/factory/advances/:id - Edit advance (admin/owner only)
  app.patch(
    "/api/factory/advances/:id",
    requireAuth,
    validateRequest(updateAdvanceInput),
    async (req: Request, res: Response) => {
      try {
        const currentRole = req.session.currentRole;
        if (!hasRolePermission(currentRole, "company.privileged")) {
          return res.status(403).json({ message: "Only Admin or Owner can edit advances" });
        }
        const companyId = req.body.companyId || getFactoryCompanyId(req);
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const id = validatedInput(req, updateAdvanceInput).params.id;

        const updates: Partial<typeof factoryWorkerAdvances.$inferInsert> = {};
        if (req.body.notes !== undefined) updates.notes = req.body.notes;
        if (req.body.advanceDate) updates.advanceDate = req.body.advanceDate;

        // A body carrying none of the updatable fields reaches drizzle as
        // .set({}), which throws "No values to set" and surfaced as a 500.
        if (Object.keys(updates).length === 0) {
          return res.status(400).json({ message: "No fields to update" });
        }

        const [updated] = await db
          .update(factoryWorkerAdvances)
          .set(updates)
          .where(and(eq(factoryWorkerAdvances.id, id), eq(factoryWorkerAdvances.companyId, companyId)))
          .returning();

        if (!updated) return res.status(404).json({ message: "Advance not found" });
        res.json(updated);
      } catch (error: unknown) {
        logger.error("Error updating advance:", { error: error });
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

  // GET /api/factory/advances/reconcile/preview - Dry-run reconciliation, returns what would change
  app.get("/api/factory/advances/reconcile/preview", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = getFactoryCompanyId(req);
      if (!companyId) return res.status(400).json({ message: "No company selected" });

      const changes = await loadFactoryAdvanceReconciliation(db, companyId);
      changes.sort((left, right) => left.workerId - right.workerId);
      const workerIds = [...new Set(changes.map((row) => row.workerId))];
      let workerMap: Record<number, string> = {};
      if (workerIds.length > 0) {
        const wRows = await db
          .select({ id: factoryWorkers.id, fullName: factoryWorkers.fullName })
          .from(factoryWorkers)
          .where(inArray(factoryWorkers.id, workerIds));
        workerMap = Object.fromEntries(wRows.map((w) => [w.id, w.fullName]));
      }

      res.json({
        changes: changes.map((row) => ({ ...row, workerName: workerMap[row.workerId] || `Worker #${row.workerId}` })),
        totalAdvances: changes.length,
      });
    } catch (e: unknown) {
      logger.error("Advance reconcile preview error:", { error: e });
      res.status(500).json({ message: getErrorMessage(e) });
    }
  });

  // POST /api/factory/advances/reconcile - Recalculate all advance remaining balances from historical payrolls
}
