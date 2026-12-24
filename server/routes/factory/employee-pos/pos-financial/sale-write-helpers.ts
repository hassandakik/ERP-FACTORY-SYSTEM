// PUT /api/factory/pos/sales/:id: edit an existing factory POS sale
// (services/factory/factoryPosSale/factoryPosSaleUpdate.ts does the work).
import type { Express, Request, Response } from "express";
import { logger } from "../../../../lib/logger";
import { requireAuth } from "../../../../auth";
import { validateRequest } from "../../../../lib/validateRequest";
import { FactoryPosSaleRefusalError } from "../../../../services/accounting/factoryPosReceipt";
import { updateFactoryPosSale } from "../../../../services/factory/factoryPosSale/factoryPosSaleUpdate";
import { updateFactoryPosSaleInput } from "./saleInputSchemas";
import { sendSaleError } from "./sendSaleError";
import { resolveActiveCompanyId } from "../../../helpers/resolveActiveCompanyId";

export function registerPosSaleUpdateRoute(app: Express) {
  // PUT /api/factory/pos/sales/:id — edit an existing factory POS sale
  app.put(
    "/api/factory/pos/sales/:id",
    requireAuth,
    validateRequest(updateFactoryPosSaleInput),
    async (req: Request, res: Response) => {
      try {
        const sale = await updateFactoryPosSale({
          companyId: resolveActiveCompanyId(req) ?? undefined,
          saleId: parseInt(req.params.id),
          body: req.body,
          session: req.session,
        });
        res.json(sale);
      } catch (error: unknown) {
        if (!(error instanceof FactoryPosSaleRefusalError)) {
          logger.error("Error editing factory POS sale:", { error: error });
        }
        sendSaleError(res, error);
      }
    }
  );
}
