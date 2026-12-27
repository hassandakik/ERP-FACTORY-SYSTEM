// Extracted from ./balesCrudRoutes.ts to keep that module under the source-size cap.
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import type { Express, Request, Response } from "express";
import { parseId } from "../../../lib/parseId";
import { db } from "../../../db";
import { requireAuth, requireRole } from "../../../auth";
import { writeAuditEvent } from "../../../services/audit/auditService";
import {
  BaleStatusChangeRefusal,
  FACTORY_BALE_STATUS_CHANGES_VALUE_MESSAGE,
  isValueNeutralBaleStatusChange,
} from "../../../services/factory/baleStatusPolicy";
import { factoryBales } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import { baleWriteErrorResponse, deletePreStockBalesTx } from "./baleStatusWriteGuards";
import {
  ALLOWED,
  assertNoLiveLoadingLinkOutsideLoadingStatusTx,
  assertNotOnFinalizedOrderTx,
  lockPriorityScanQueueTx,
} from "../../../services/factory/bales/baleStatusWriteGuards";
import { restoreLegacyDeletedBaleTx } from "../../../services/factory/bales/restoreLegacyDeletedBaleTx";
import { z } from "zod";
import { emptyQuery, stringIdParams, validateRequest, type RequestSchemas } from "../../../lib/validateRequest";

// parseId and the handler's own status checks stay; this pins the shape sent by
// the Bales History and barcode lookup screens ({ status }).
const statusInput = {
  params: stringIdParams,
  query: emptyQuery,
  body: z.strictObject({ status: z.string().optional() }),
} satisfies RequestSchemas;

export function registerBaleStatusRoute(app: Express) {
  // Phase 19 C (F3): Admin/Owner; only a value-neutral change (baleStatusPolicy),
  // otherwise 409 pointing to the sale, removal and pressing flows. The change
  // and its audit row commit together. DELETED deletes a pre-stock bale through
  // the physical-deletion service (main #2134), as DELETE does.
  app.patch(
    "/api/factory/bales/:id/status",
    requireAuth,
    requireRole("Admin", "Owner"),
    validateRequest(statusInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const id = parseId(req.params.id);
        if (id === null) return res.status(400).json({ message: "Invalid id" });

        const { status } = req.body;
        if (!status || typeof status !== "string") return res.status(400).json({ message: "status is required" });
        if (!(ALLOWED as readonly string[]).includes(status))
          return res.status(400).json({ message: `Invalid status. Allowed: ${ALLOWED.join(", ")}` });

        const updated = await db.transaction(async (tx) => {
          await lockPriorityScanQueueTx(tx, companyId);
          if (status === "DELETED") {
            await deletePreStockBalesTx(tx, req, companyId, [id], "Physical bale deleted via status change");
            return { id, status: "DELETED" };
          }
          const [bale] = await tx
            .select({
              id: factoryBales.id,
              status: factoryBales.status,
              deletedAt: factoryBales.deletedAt,
              referenceNumber: factoryBales.referenceNumber,
              totalCost: factoryBales.totalCost,
              erpLocationId: factoryBales.erpLocationId,
            })
            .from(factoryBales)
            .where(and(eq(factoryBales.id, id), eq(factoryBales.companyId, companyId)))
            .for("update");
          if (!bale) return null;
          // Legacy status-only deletions never posted an ERP stock debit. Restore
          // those bales without a SECOND receipt. This is intentionally not an
          // exception to the generic value-neutral status policy: the branch
          // verifies that no controlled physical removal took place, and keeps
          // its own stock-value reversal and audit inside the same transaction.
          if (status === "IN_STOCK" && bale.status === "DELETED") {
            return restoreLegacyDeletedBaleTx(
              tx,
              companyId,
              bale,
              String(req.session.userId ?? "unknown"),
              req.session.username || String(req.session.userId ?? "unknown")
            );
          }
          if (!isValueNeutralBaleStatusChange(bale.status, status, bale.deletedAt)) {
            throw new BaleStatusChangeRefusal(FACTORY_BALE_STATUS_CHANGES_VALUE_MESSAGE, [
              { id, from: bale.status, to: status },
            ]);
          }
          await assertNotOnFinalizedOrderTx(tx, companyId, status, [id]);
          await assertNoLiveLoadingLinkOutsideLoadingStatusTx(tx, companyId, [id], status);
          if (bale.status === status) return { id, status };
          const [row] = await tx
            .update(factoryBales)
            .set({ status, updatedAt: new Date() })
            .where(and(eq(factoryBales.id, id), eq(factoryBales.companyId, companyId)))
            .returning({ id: factoryBales.id, status: factoryBales.status });
          await writeAuditEvent(
            {
              userId: String(req.session.userId ?? "unknown"),
              username: req.session.username || String(req.session.userId ?? "unknown"),
              companyId,
              action: "update",
              tableName: "factory_bales",
              recordId: id,
              recordIdentifier: bale.referenceNumber || `Bale #${id}`,
              changes: { status: { old: bale.status, new: status } },
            },
            tx
          );
          return row;
        });

        if (!updated) return res.status(404).json({ message: "Bale not found" });
        res.json(updated);
      } catch (error: unknown) {
        baleWriteErrorResponse(res, error);
      }
    }
  );
}
