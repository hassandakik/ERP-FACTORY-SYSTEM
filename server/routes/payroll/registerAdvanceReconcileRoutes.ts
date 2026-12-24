// Extracted from ./registerAdvanceDeleteRoutes.ts
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import type { Express, Request, Response } from "express";
import { db } from "../../db";
import { requireAuth } from "../../auth";
import { eq } from "drizzle-orm";
import { factoryWorkerAdvances } from "@shared/schema";
import { loadFactoryAdvanceReconciliation } from "../../services/payroll/factoryAdvanceReconciliation";
import { getFactoryCompanyId } from "./advanceRouteHelpers";
import { emptyBody, emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

const reconcileInput = { query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

export function registerAdvanceReconcileRoutes(app: Express) {
  app.post(
    "/api/factory/advances/reconcile",
    requireAuth,
    validateRequest(reconcileInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getFactoryCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const updatedCount = await db.transaction(async (tx) => {
          const changes = await loadFactoryAdvanceReconciliation(tx, companyId, true);
          const updates = changes.filter((row) => row.changed);
          for (const row of updates) {
            await tx
              .update(factoryWorkerAdvances)
              .set({ remainingBalance: row.newBalance, fullyPaid: row.newFullyPaid })
              .where(eq(factoryWorkerAdvances.id, row.advanceId));
          }
          return updates.length;
        });

        res.json({ message: `Reconciliation complete — ${updatedCount} advance record(s) updated` });
      } catch (e: unknown) {
        logger.error("Advance reconcile error:", { error: e });
        sendHttpError(res, e);
      }
    }
  );
}
