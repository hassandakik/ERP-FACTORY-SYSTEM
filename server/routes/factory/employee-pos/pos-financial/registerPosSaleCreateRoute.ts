// POST /api/factory/pos/sale: create a factory POS sale
// (services/factory/factoryPosSale does the checks and the writes).
import type { Express, Request, Response } from "express";
import { logger } from "../../../../lib/logger";
import { requireAuth } from "../../../../auth";
import { validateRequest } from "../../../../lib/validateRequest";
import { createFactoryPosSaleInput } from "./saleInputSchemas";
import {
  financialOperationFingerprint,
  withDurableFinancialOperation,
} from "../../../../services/accounting/durableFinancialOperation";
import {
  financialOperationRequestPayload,
  resolveFinancialOperationKey,
} from "../../../../services/accounting/financialOperationRequest";
import { getClientDate } from "../../../../lib/dateUtils";
import { authorizeFactoryPageAccess } from "../../../../lib/factoryAccessControl";
import { getActiveCompanyPermissionContext } from "../../../../services/security/activeCompanyPermissionContext";
import { FactoryPosSaleRefusalError } from "../../../../services/accounting/factoryPosReceipt";
import {
  nextFactoryPosSaleNumber,
  prepareFactoryPosSale,
} from "../../../../services/factory/factoryPosSale/factoryPosSaleCreate";
import { createFactoryPosSaleTx } from "../../../../services/factory/factoryPosSale/factoryPosSaleCreateTx";
import { sendSaleError } from "./sendSaleError";
import { resolveActiveCompanyId } from "../../../helpers/resolveActiveCompanyId";

export function registerPosSaleCreateRoute(app: Express) {
  // POST /api/factory/pos/sale — create a factory POS sale
  app.post(
    "/api/factory/pos/sale",
    requireAuth,
    validateRequest(createFactoryPosSaleInput),
    async (req: Request, res: Response) => {
      try {
        const rawUserId = req.session.userId;
        const sale = await prepareFactoryPosSale({
          companyId: resolveActiveCompanyId(req) ?? undefined,
          userId: rawUserId && !isNaN(Number(rawUserId)) ? Number(rawUserId) : null,
          body: req.body,
          session: req.session,
          clientDate: getClientDate(req),
          refSac: {
            authorize: () => authorizeFactoryPageAccess(req, "factory/pos"),
            permissionContext: () => getActiveCompanyPermissionContext(req),
          },
        });
        const { companyId } = sale;
        const saleNumber = await nextFactoryPosSaleNumber(companyId);

        const operationKey = resolveFinancialOperationKey(req);
        const operation = await withDurableFinancialOperation(
          {
            companyId: Number(companyId),
            operationName: "factory.pos-sale.create",
            idempotencyKey: operationKey,
            requestFingerprint: financialOperationFingerprint({
              method: req.method,
              path: req.path,
              companyId: Number(companyId),
              body: financialOperationRequestPayload(req.body),
            }),
          },
          (tx) => createFactoryPosSaleTx(tx, req.session.username, sale, saleNumber)
        );

        res.json(operation.value);
      } catch (error: unknown) {
        if (!(error instanceof FactoryPosSaleRefusalError)) {
          logger.error("Error creating factory POS sale:", { error: error });
        }
        sendSaleError(res, error);
      }
    }
  );
}
