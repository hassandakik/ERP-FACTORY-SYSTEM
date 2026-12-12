import type { Express } from "express";
import { z } from "zod";
import { requireAuth, requireNonPOS, requireRole } from "../../auth";
import { db } from "../../db";
import { HttpError } from "../../lib/httpError";
import { errorStatus, getErrorMessage } from "../../lib/httpHandlers";
import { emptyBody, emptyQuery, idParams, validateRequest, validatedInput, type RequestSchemas } from "../../lib/validateRequest";
import { currentUserId, requireRetailCompany } from "../pos/retailPosContext";
import { retailAllowedLocationIds } from "../pos/retailLocationAccess";
import { deleteRetailTransferDocumentTx, editRetailTransferDocumentTx, readRetailTransferDocumentTx } from "../../services/retail/retail-transfer-documents/retailTransferDocuments";

const readInput = { params: idParams, query: emptyQuery, body: emptyBody } satisfies RequestSchemas;
const editInput = {
  params: idParams, query: emptyQuery,
  body: z.strictObject({
    expectedRevision: z.number().int().nonnegative(),
    notes: z.string().trim().max(2000),
    items: z.array(z.strictObject({
      variantId: z.number().int().positive(), quantity: z.number().finite().positive().max(100000),
    })).min(1).max(250),
  }),
} satisfies RequestSchemas;

const deleteInput = {
  params: idParams, query: emptyQuery,
  body: z.strictObject({ expectedRevision: z.number().int().nonnegative() }),
} satisfies RequestSchemas;

export function registerRetailTransferDaybookRoutes(app: Express) {
  app.get("/api/daybook/retail-transfers/:id", requireAuth, requireNonPOS, validateRequest(readInput), async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      const allowed = await retailAllowedLocationIds(req, companyId);
      const { params } = validatedInput(req, readInput);
      const result = await db.transaction(tx => readRetailTransferDocumentTx(tx, companyId, params.id));
      if (allowed && !allowed.has(result.fromLocationId) && !allowed.has(result.toLocationId)) {
        throw new HttpError(403, "You are not assigned to either transfer location");
      }
      return res.json(result);
    } catch (error) {
      return res.status(errorStatus(error, 400)).json({ message: getErrorMessage(error) });
    }
  });
  app.patch("/api/daybook/retail-transfers/:id", requireAuth, requireRole("Admin", "Owner"), validateRequest(editInput), async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      const allowed = await retailAllowedLocationIds(req, companyId);
      const { params, body } = validatedInput(req, editInput);
      const result = await db.transaction(tx => editRetailTransferDocumentTx(tx, companyId, params.id, body,
        { userId: currentUserId(req), username: req.user?.username ?? null },
        ids => {
          if (allowed && !ids.every(id => allowed.has(id))) throw new HttpError(403, "Both transfer locations must be assigned");
        }));
      return res.json(result);
    } catch (error) {
      return res.status(errorStatus(error, 400)).json({ message: getErrorMessage(error) });
    }
  });
  app.delete("/api/daybook/retail-transfers/:id", requireAuth, requireRole("Admin", "Owner"), validateRequest(deleteInput), async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      const allowed = await retailAllowedLocationIds(req, companyId);
      const { params, body } = validatedInput(req, deleteInput);
      const result = await db.transaction(tx => deleteRetailTransferDocumentTx(tx, companyId, params.id, body.expectedRevision,
        { userId: currentUserId(req), username: req.user?.username ?? null },
        ids => {
          if (allowed && !ids.every(id => allowed.has(id))) throw new HttpError(403, "Both transfer locations must be assigned");
        }));
      return res.json(result);
    } catch (error) {
      return res.status(errorStatus(error, 400)).json({ message: getErrorMessage(error) });
    }
  });
}
