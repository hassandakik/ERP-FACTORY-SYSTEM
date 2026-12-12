import type { Express, Request, Response } from "express";
import { requireAuth, requireRole } from "../../../auth";
import { db } from "../../../db";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { respondToSpInventoryIntegrityError } from "../../../services/sp/spInventoryIntegrity";
import { normalizeSpLifecycleReason, respondToSpLifecycleError } from "../../../services/sp/spLifecyclePolicy";
import { requireSpCompany } from "../spHelpers";
import { z } from "zod";
import { idParams, validateRequest, validatedInput, type RequestSchemas } from "../../../lib/validateRequest";
import { spWriteFields } from "../request-schemas/spRequestSchemas";
import { registerSpContainerCancelRoutes, lifecycleDate } from "./registerSpContainerCancelRoutes";
import { reverseSpSaleTx } from "./spSaleReversal";

const reverseSaleInput = {
  params: idParams,
  body: z.strictObject({ ...spWriteFields, reversalDate: z.string().nullable().optional() }),
} satisfies RequestSchemas;

export function registerSpLifecycleRoutes(app: Express) {
  app.post(
    "/api/sp/sales/:id/reverse",
    requireAuth,
    requireRole("Admin"),
    validateRequest(reverseSaleInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = await requireSpCompany(req, res);
        if (!companyId) return;

        const saleId = validatedInput(req, reverseSaleInput).params.id;

        const reason = normalizeSpLifecycleReason(req.body?.reason, "reverse this Supplier Partner sale");
        const reversalDate = lifecycleDate(req.body?.reversalDate);

        const result = await db.transaction(async (tx) =>
          reverseSpSaleTx(tx, { req, companyId, saleId, reason, reversalDate })
        );

        res.json(result);
      } catch (error: unknown) {
        if (respondToSpLifecycleError(res, error)) return;
        if (respondToSpInventoryIntegrityError(res, error)) return;
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

  return registerSpContainerCancelRoutes(app);
}
