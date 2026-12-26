// Extracted from ./rentalAccrualConfigRoutes.ts
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { getCompanyId } from "./shared";
import { db } from "../../db";
import { requireAuth } from "../../auth";
import { eq, and } from "drizzle-orm";
import { rentalAutoTransferConfigs } from "@shared/schema";
import { validateRequest, validatedInput } from "../../lib/validateRequest";
import { deleteAutoTransferConfigInput } from "./rentalWriteRouteSchemas";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

export function registerAutoTransferRuleDeleteRoutes(app: Express, urlPrefix: string) {
  // DELETE — remove a specific auto-transfer rule by ID
  app.delete(
    `${urlPrefix}/auto-transfer-config/:id`,
    requireAuth,
    validateRequest(deleteAutoTransferConfigInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        const { id } = validatedInput(req, deleteAutoTransferConfigInput).params;
        await db
          .delete(rentalAutoTransferConfigs)
          .where(and(eq(rentalAutoTransferConfigs.id, id), eq(rentalAutoTransferConfigs.companyId, companyId)));
        res.json({ ok: true });
      } catch (e: unknown) {
        sendHttpError(res, e);
      }
    }
  );
  return {};
}
