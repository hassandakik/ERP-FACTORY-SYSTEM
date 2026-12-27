// Extracted from ./registerRetailFashionRoutes.ts
import type { Express } from "express";
import { requireAuth, requireNonPOS } from "../auth";
import { db } from "../db";
import { getErrorMessage } from "../lib/httpHandlers";
import { validateRequest } from "../lib/validateRequest";
import { retailQuickAddInput } from "./retailFashionRouteSchemas";
import { currentUserId, ensureCompanyLocation, requireRetailCompany } from "./pos/retailPosContext";
import {
  RetailQuickAddConflictError,
  retailQuickAddSchema,
  validateQuickAddVariants,
} from "../services/retail/validateQuickAddVariants";
import {
  quickAddLabelVariants,
  runRetailQuickAdd,
  type RetailQuickAddContext,
} from "../services/retail/retailQuickAddIntake";

export function registerRetailQuickAddRoutes(app: Express) {
  /**
   * Camera-first intake: one style (brand + name) with one or more exact color/size
   * variants received into one location. An existing style with the same brand and
   * name is extended instead of duplicated.
   */
  app.post(
    "/api/retail/quick-add",
    requireAuth,
    requireNonPOS,
    validateRequest(retailQuickAddInput),
    async (req, res) => {
      try {
        const companyId = await requireRetailCompany(req, res);
        if (!companyId) return;
        const userId = currentUserId(req);
        const input = retailQuickAddSchema.parse(req.body);
        validateQuickAddVariants(input);
        await ensureCompanyLocation(companyId, input.locationId);

        const context: RetailQuickAddContext = { companyId, userId, username: req.user?.username ?? null, input };
        const result = await db.transaction(async (tx) => runRetailQuickAdd(tx, context));

        const variants = await quickAddLabelVariants(companyId, result, input);
        res.status(result.replayed ? 200 : 201).json({
          ...result,
          variants,
        });
      } catch (error) {
        if (error instanceof RetailQuickAddConflictError) {
          return res.status(409).json({ message: error.message, ...error.details });
        }
        const message = getErrorMessage(error);
        res.status(/duplicate key|unique/i.test(message) ? 409 : 400).json({ message });
      }
    }
  );
}
