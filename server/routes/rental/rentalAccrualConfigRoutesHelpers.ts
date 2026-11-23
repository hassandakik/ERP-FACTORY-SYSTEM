// Extracted from ./rentalAccrualConfigRoutes.ts
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { getCompanyId } from "./shared";
import { db } from "../../db";
import { requireAuth } from "../../auth";
import { eq, and } from "drizzle-orm";
import { rentalAutoTransferConfigs } from "@shared/schema";
import { validateRequest, validatedInput } from "../../lib/validateRequest";
import { deleteAutoTransferConfigInput } from "./rentalWriteRouteSchemas";

export function registerRentalAccrualConfigRoutesStep4(app: Express, urlPrefix: string) {
  // DELETE — remove a specific auto-transfer rule by ID
  app.delete(
    `${urlPrefix}/auto-transfer-config/:id`,
    requireAuth,
    validateRequest(deleteAutoTransferConfigInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getCompanyId(req);
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const { id } = validatedInput(req, deleteAutoTransferConfigInput).params;
        await db
          .delete(rentalAutoTransferConfigs)
          .where(and(eq(rentalAutoTransferConfigs.id, id), eq(rentalAutoTransferConfigs.companyId, companyId)));
        res.json({ ok: true });
      } catch (e: unknown) {
        res.status(500).json({ message: getErrorMessage(e) });
      }
    }
  );
  return {};
}
