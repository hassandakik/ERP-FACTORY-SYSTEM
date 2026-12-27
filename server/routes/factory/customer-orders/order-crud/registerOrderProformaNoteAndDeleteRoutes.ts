// Extracted from ./registerOrderAgentDateAndContainerRoutes.ts
import { logAudit } from "../../../../services/helpers/auditHelpers";
import { orderAuditIdentifier } from "./orderAuditIdentifier";
import { sendHttpError } from "../../../../lib/httpHandlers";
import { logger } from "../../../../lib/logger";
import type { Express, Request, Response } from "express";
import { db } from "../../../../db";
import { requireAuth } from "../../../../auth";
import { customerOrders } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import {
  linkOrderProformaAtomically,
  LinkOrderProformaError,
} from "../../../../services/factory/customer-orders/order-crud/linkProformaAtomic";
import { z } from "zod";
import {
  emptyBody,
  emptyQuery,
  idParams,
  validateRequest,
  validatedInput,
  type RequestSchemas,
} from "../../../../lib/validateRequest";
import { CustomDeleteWindowRefusal } from "../../../../services/security/customBusinessActionGate";
import { getSessionUserId } from "../../../../lib/requestContext";
import { orderAnswer } from "../bookingInfo";
import { sendNoCompanySelected } from "../../../../lib/noCompanySelected";
import { resolveActiveCompanyId } from "../../../helpers/resolveActiveCompanyId";
import { deleteCustomerOrder } from "../../../../services/factory/customer-orders/order-crud/deleteCustomerOrder";

// proformaId null/0/"0" unlinks; a string id is parseInt-ed by the handler.
const linkProformaInput = {
  params: idParams,
  query: emptyQuery,
  body: z.strictObject({ proformaId: z.union([z.number(), z.string()]).nullable().optional() }),
} satisfies RequestSchemas;

const loadingNoteInput = {
  params: idParams,
  query: emptyQuery,
  body: z.strictObject({ note: z.string().nullable().optional() }),
} satisfies RequestSchemas;

const deleteOrderInput = { params: idParams, query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

export function registerOrderProformaNoteAndDeleteRoutes(app: Express) {
  app.patch(
    "/api/factory/customer-orders/:id/link-proforma",
    requireAuth,
    validateRequest(linkProformaInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const orderId = validatedInput(req, linkProformaInput).params.id;

        const { proformaId } = req.body;
        // proformaId may be null/0 to unlink
        const isUnlink = proformaId == null || proformaId === 0 || proformaId === "0";
        const proformaIdInt = isUnlink ? null : parseInt(proformaId);
        if (!isUnlink && (proformaIdInt === null || isNaN(proformaIdInt)))
          return res.status(400).json({ message: "Invalid proformaId" });

        // One transaction (see linkProformaAtomic.ts): a link made during loading is reference-only,
        // and re-linking the same proforma keeps the order's expected plan.
        const linked = await linkOrderProformaAtomically({ companyId, orderId, proformaId: proformaIdInt });
        res.json(orderAnswer(req.session, linked));
      } catch (error: unknown) {
        if (error instanceof LinkOrderProformaError) {
          return res.status(error.status).json(error.details ?? { message: error.message });
        }
        logger.error("Error linking proforma to loading:", { error: error });
        sendHttpError(res, error);
      }
    }
  );

  // PATCH /api/factory/customer-orders/:id/loading-note — update the free-text
  // note on a loading order (works on any non-cancelled status so floor staff
  // can add or edit notes at any point during the loading lifecycle).
  app.patch(
    "/api/factory/customer-orders/:id/loading-note",
    requireAuth,
    validateRequest(loadingNoteInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const orderId = validatedInput(req, loadingNoteInput).params.id;
        const { note } = req.body;

        const [order] = await db
          .select()
          .from(customerOrders)
          .where(and(eq(customerOrders.id, orderId), eq(customerOrders.companyId, companyId)));
        if (!order) return res.status(404).json({ message: "Loading not found" });

        // Phase 21 (B): the write and its audit commit together.
        const updated = await db.transaction(async (tx) => {
          const [written] = await tx
            .update(customerOrders)
            .set({ containerNotes: note?.trim() || null, updatedAt: new Date() })
            .where(eq(customerOrders.id, orderId))
            .returning();

          await logAudit(
            {
              userId: getSessionUserId(req),
              username: req.session.username || getSessionUserId(req),
              companyId,
              action: "update",
              tableName: "factory_customer_orders",
              recordId: orderId,
              recordIdentifier: orderAuditIdentifier(order, orderId),
              changes: { loadingNote: { old: order.containerNotes ?? null, new: note?.trim() || null } },
            },
            tx
          );
          return written;
        });
        res.json(orderAnswer(req.session, { success: true, order: updated }));
      } catch (error: unknown) {
        logger.error("Error updating loading note:", { error: error });
        sendHttpError(res, error);
      }
    }
  );

  app.delete(
    "/api/factory/customer-orders/:id",
    requireAuth,
    validateRequest(deleteOrderInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const orderId = validatedInput(req, deleteOrderInput).params.id;

        await deleteCustomerOrder({
          orderId,
          companyId,
          verifiedDelete: req.customVerifiedDelete,
          userId: getSessionUserId(req),
          sessionUsername: req.session.username,
        });

        res.json({ success: true, message: "Order moved to Deleted Items; eligible bales returned to stock" });
      } catch (error: unknown) {
        if (error instanceof CustomDeleteWindowRefusal) {
          return res.status(403).json({ code: error.code, message: error.message });
        }
        logger.error("Error deleting customer order:", { error: error });
        sendHttpError(res, error);
      }
    }
  );
}
