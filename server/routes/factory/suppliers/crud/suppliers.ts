/**
 * supplierCrudRoutes: FactorySupplierCrud endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { resolveActiveCompanyId } from "../../../helpers/resolveActiveCompanyId";
import type { Express, Request, Response } from "express";
import { parseId } from "../../../../lib/parseId";
import { errorStatus, getErrorMessage, sendHttpError } from "../../../../lib/httpHandlers";
import { z } from "zod";
import { emptyQuery, stringIdParams, validateRequest, type RequestSchemas } from "../../../../lib/validateRequest";
import { logger } from "../../../../lib/logger";
import { db } from "../../../../db";
import { requireAuth, requireRole } from "../../../../auth";
import { logAudit } from "../../../helpers/_helpers";
import { toMoney } from "../../../../lib/money";
import { factorySuppliers, factorySupplierScoreSnapshots } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import {
  FACTORY_SUPPLIER_HAS_HISTORY_CODE,
  FACTORY_SUPPLIER_HAS_HISTORY_MESSAGE,
  factorySupplierHistoryCountsTx,
} from "../../../../services/factory/suppliers/crud/suppliersHelpers";
import { registerSupplierRecordRoutes, supplierActionInput } from "./registerSupplierRecordRoutes";
import { getSessionUserId } from "../../../../lib/requestContext";
import { sendNoCompanySelected } from "../../../../lib/noCompanySelected";

const setBrokerInput = {
  params: stringIdParams,
  query: emptyQuery,
  body: z.strictObject({ isBroker: z.boolean() }),
} satisfies RequestSchemas;

export {
  FACTORY_SUPPLIER_HAS_HISTORY_CODE,
  FACTORY_SUPPLIER_HAS_HISTORY_MESSAGE,
  factorySupplierHistoryCountsTx,
} from "../../../../services/factory/suppliers/crud/suppliersHelpers";

export function registerFactorySupplierCrudRoutes(app: Express) {
  registerSupplierRecordRoutes(app);

  // Mark / unmark a supplier as broker (explicit flag, independent of whether children exist)
  app.patch(
    "/api/factory/suppliers/:id/set-broker",
    requireAuth,
    validateRequest(setBrokerInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        const id = parseId(req.params.id);
        if (id === null) return res.status(400).json({ message: "Invalid id" });
        const { isBroker } = req.body;
        if (typeof isBroker !== "boolean") return res.status(400).json({ message: "isBroker must be boolean" });
        // A broker cannot itself have a parent (it IS the parent)
        if (isBroker) {
          const [sup] = await db
            .select({ parentId: factorySuppliers.parentId })
            .from(factorySuppliers)
            .where(and(eq(factorySuppliers.id, id), eq(factorySuppliers.companyId, companyId)))
            .limit(1);
          if (sup?.parentId) {
            return res.status(400).json({
              message: "A linked supplier (child) cannot be set as broker directly. Remove the parent link first.",
            });
          }
        }
        const [updated] = await db
          .update(factorySuppliers)
          .set({ isBroker, updatedAt: new Date() })
          .where(and(eq(factorySuppliers.id, id), eq(factorySuppliers.companyId, companyId)))
          .returning();
        if (!updated) return res.status(404).json({ message: "Supplier not found" });
        res.json(updated);
      } catch (error: unknown) {
        logger.error("Error setting broker flag:", { error: error });
        sendHttpError(res, error);
      }
    }
  );

  // Permanent delete of a factory supplier. Phase 19 (B), PE6: Admin or Owner;
  // refused (409 FACTORY_SUPPLIER_HAS_HISTORY) while anything records its
  // history — containers (and through them commissions, offload charges, FX
  // allocations), raw stock, raw-material adjustments, mix sources, waste,
  // payments, FX transfers, voucher lines (live or retired voucher), linked
  // child suppliers, or a non-zero opening. An empty supplier is removed in one
  // transaction with its derived score snapshots and one audit row (the row as
  // it was). With every voucher line refused there is no journal left to
  // orphan. Before: sign-in only, it cascaded through containers, raw stock,
  // commissions and payments with no transaction or audit, leaving their
  // journals orphaned.
  app.delete(
    "/api/factory/suppliers/:id/permanent",
    requireAuth,
    requireRole("Admin", "Owner"),
    validateRequest(supplierActionInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        const id = parseId(req.params.id);
        if (id === null) return res.status(400).json({ message: "Invalid id" });

        const outcome = await db.transaction(async (tx) => {
          const [supplier] = await tx
            .select()
            .from(factorySuppliers)
            .where(and(eq(factorySuppliers.id, id), eq(factorySuppliers.companyId, companyId)))
            .for("update");
          if (!supplier) return { status: 404 as const, body: { message: "Supplier not found" } };

          const history = await factorySupplierHistoryCountsTx(tx, companyId, id);
          const opening = toMoney(supplier.openingBalance);
          const blockers = Object.entries(history).filter(([, count]) => count > 0);
          if (blockers.length > 0 || !opening.isZero()) {
            return {
              status: 409 as const,
              body: {
                message: FACTORY_SUPPLIER_HAS_HISTORY_MESSAGE,
                code: FACTORY_SUPPLIER_HAS_HISTORY_CODE,
                history: {
                  ...Object.fromEntries(blockers),
                  ...(opening.isZero() ? {} : { opening: opening.toFixed() }),
                },
              },
            };
          }

          const snapshots = await tx
            .delete(factorySupplierScoreSnapshots)
            .where(
              and(
                eq(factorySupplierScoreSnapshots.companyId, companyId),
                eq(factorySupplierScoreSnapshots.supplierId, id)
              )
            )
            .returning({ id: factorySupplierScoreSnapshots.id });
          await tx
            .delete(factorySuppliers)
            .where(and(eq(factorySuppliers.id, id), eq(factorySuppliers.companyId, companyId)));
          await logAudit(
            {
              userId: getSessionUserId(req),
              username: req.session.username || "unknown",
              companyId,
              action: "delete",
              tableName: "factory_suppliers",
              recordId: supplier.id,
              recordIdentifier: supplier.name,
              changes: {
                supplier: { old: supplier },
                scoreSnapshotsRemoved: { new: snapshots.length },
                reason: { new: "permanent delete (no history)" },
              },
            },
            tx
          );
          return { status: 200 as const, body: { message: "Supplier permanently deleted" } };
        });
        res.status(outcome.status).json(outcome.body);
      } catch (error: unknown) {
        logger.error("Error permanently deleting factory supplier:", { error: error });
        res.status(errorStatus(error, 500)).json({ message: getErrorMessage(error) });
      }
    }
  );

  // ───────────────────────────────────────────────
  // 1b. Factory Supplier Categories
  // ───────────────────────────────────────────────
}
