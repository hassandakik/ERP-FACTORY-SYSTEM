// Extracted from ./loadingDispatchLifecycleRoutes.ts
import type { Express } from "express";
import { sql } from "drizzle-orm";
import { db } from "../../../../db";
import { requireAuth } from "../../../../auth";
import { requireFactoryTabAccess } from "../../../../lib/factoryAccessControl";
import { loadFactoryLoadingDispatchComparisonSnapshot } from "../../../../services/factory/customer-orders/loadingDispatchComparisonData";
import { evaluate, getScope, refusal, sendFailure } from "./loadingDispatchLifecycleHelpers";

export const access = requireFactoryTabAccess("factory/invoicing", "hide_invoicing_loadings_tab");

export function registerLoadingDispatchClosePreviewRoute(app: Express) {
  const base = "/api/factory/customer-orders/:id/loading-dispatches/:dispatchId";

  app.get(base + "/close-preview", requireAuth, access, async (req, res) => {
    try {
      const scope = await getScope(req);
      const data = await db.transaction(async (tx) => {
        await tx.execute(sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`);
        const snapshot = await loadFactoryLoadingDispatchComparisonSnapshot(
          tx,
          scope.companyId,
          scope.orderId,
          scope.dispatchId
        );
        if (!snapshot) refusal(404, "LOADING_NOT_FOUND", "Loading not found");
        if ("notFoundTrip" in snapshot) refusal(404, "DISPATCH_NOT_FOUND", "Dispatch not found");
        return evaluate(snapshot, scope.dispatchId);
      });
      res.set("Cache-Control", "private, no-store");
      return res.json({
        dispatchId: data.dispatchId,
        dispatchNumber: data.dispatchNumber,
        status: data.status,
        fingerprint: data.fingerprint,
        issues: data.issues,
        needsApproval: data.needsApproval,
        canCloseClean: data.canCloseClean,
        hasAnyScans: data.hasAnyScans,
        summary: data.summary,
      });
    } catch (error) {
      return sendFailure(res, error, "Error preparing dispatch close preview");
    }
  });
  return { base };
}
