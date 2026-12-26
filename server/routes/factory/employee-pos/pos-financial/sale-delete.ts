/**
 * employeePosFinancialRoutes: PosSaleDelete endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour. The void itself is
 * services/factory/factoryPosSale/factoryPosSaleVoid.ts.
 */
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../../lib/httpHandlers";
import { logger } from "../../../../lib/logger";
import { requireAuth } from "../../../../auth";
import { validateRequest } from "../../../../lib/validateRequest";
import { voidFactoryPosSaleInput } from "./saleInputSchemas";
import { getActiveCompanyPermissionContext } from "../../../../services/security/activeCompanyPermissionContext";
import { authorizeFactoryPageAccess } from "../../../../lib/factoryAccessControl";
import { HttpError } from "../../../../lib/httpError";
import { FactoryPosSaleRefusalError } from "../../../../services/accounting/factoryPosReceipt";
import { FactoryPosAccessDeniedError } from "../../../../services/factory/factoryPosSale/factoryPosSaleCreate";
import { voidFactoryPosSale } from "../../../../services/factory/factoryPosSale/factoryPosSaleVoid";
import { resolveActiveCompanyId } from "../../../helpers/resolveActiveCompanyId";

export function registerPosSaleDeleteRoutes(app: Express) {
  // DELETE /api/factory/pos/sales/:id — void a factory POS sale
  app.delete(
    "/api/factory/pos/sales/:id",
    requireAuth,
    validateRequest(voidFactoryPosSaleInput),
    async (req: Request, res: Response) => {
      try {
        await voidFactoryPosSale({
          companyId: resolveActiveCompanyId(req) ?? undefined,
          saleId: parseInt(req.params.id),
          actor: { userId: req.session.userId, username: req.session.username },
          refSac: {
            authorize: () => authorizeFactoryPageAccess(req, "factory/pos"),
            permissionContext: () => getActiveCompanyPermissionContext(req),
          },
        });
        res.json({ ok: true });
      } catch (error: unknown) {
        if (error instanceof FactoryPosAccessDeniedError) return res.status(403).json(error.body);
        if (!(error instanceof FactoryPosSaleRefusalError)) {
          logger.error("Error voiding factory POS sale:", { error: error });
        }
        res.status(error instanceof HttpError ? error.statusCode : 400).json({ message: getErrorMessage(error) });
      }
    }
  );
}
