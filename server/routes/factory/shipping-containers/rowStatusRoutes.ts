/**
 * factoryShippingContainerRoutes: mark-done, restore and delete for a
 * shipping container row. Extracted from ./rows.ts, which registers these
 * last, in their original order.
 */
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { factoryShippingContainerRows } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { getCompanyId } from "./_helpers";
import { validateRequest, validatedInput } from "../../../lib/validateRequest";
import * as schemas from "./shippingContainerRouteSchemas";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { deleteShippingContainerRow } from "../../../services/factory/shipping-containers/deleteShippingContainerRow";

export function registerShippingContainerRowStatusRoutes(app: Express) {
  // ── POST mark as done ─────────────────────────────────────────────────────────
  app.post(
    "/api/factory/shipping-container-rows/:id/done",
    requireAuth,
    validateRequest(schemas.markShippingRowDoneInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const { id } = validatedInput(req, schemas.markShippingRowDoneInput).params;

        const [existing] = await db
          .select({ id: factoryShippingContainerRows.id })
          .from(factoryShippingContainerRows)
          .where(and(eq(factoryShippingContainerRows.id, id), eq(factoryShippingContainerRows.companyId, companyId)));
        if (!existing) return res.status(404).json({ message: "Row not found" });

        const username: string = req.session.username || req.session.email || req.session.name || "Unknown";
        const now = new Date();

        const patch: Partial<typeof factoryShippingContainerRows.$inferInsert> = {
          isDone: true,
          doneAt: now,
          doneBy: username,
          updatedAt: now,
        };
        if (req.body.markWhatsappSent) patch.whatsappSentAt = now;

        const [updated] = await db
          .update(factoryShippingContainerRows)
          .set(patch)
          .where(eq(factoryShippingContainerRows.id, id))
          .returning();

        res.json(updated);
      } catch (error: unknown) {
        logger.error("Error marking row as done:", { error: error });
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );

  // ── POST restore ──────────────────────────────────────────────────────────────
  app.post(
    "/api/factory/shipping-container-rows/:id/restore",
    requireAuth,
    validateRequest(schemas.shippingRowNoBodyInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const { id } = validatedInput(req, schemas.shippingRowNoBodyInput).params;

        const [existing] = await db
          .select({ id: factoryShippingContainerRows.id })
          .from(factoryShippingContainerRows)
          .where(and(eq(factoryShippingContainerRows.id, id), eq(factoryShippingContainerRows.companyId, companyId)));
        if (!existing) return res.status(404).json({ message: "Row not found" });

        const [updated] = await db
          .update(factoryShippingContainerRows)
          .set({ isDone: false, doneAt: null, doneBy: null, whatsappSentAt: null, updatedAt: new Date() })
          .where(eq(factoryShippingContainerRows.id, id))
          .returning();

        res.json(updated);
      } catch (error: unknown) {
        logger.error("Error restoring row:", { error: error });
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );

  // ── DELETE a row (hard delete — also removes its documents) ──────────────────
  app.delete(
    "/api/factory/shipping-container-rows/:id",
    requireAuth,
    validateRequest(schemas.shippingRowNoBodyInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const { id } = validatedInput(req, schemas.shippingRowNoBodyInput).params;

        await deleteShippingContainerRow({ id, companyId });

        res.json({ ok: true });
      } catch (error: unknown) {
        logger.error("Error deleting shipping container row:", { error: error });
        res.status(getErrorMessage(error) === "Row not found" ? 404 : 400).json({ message: getErrorMessage(error) });
      }
    }
  );
}
