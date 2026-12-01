// Extracted from ./sale-write.ts to keep that module under the source-size cap.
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
import { sendSaleError } from "./sale-write-amounts";
import { nextFactoryPosSaleNumber, preparePosSaleCreate } from "./posSaleCreatePrepare";
import { createFactoryPosSaleTx } from "./posSaleCreateWrite";

export function registerPosSaleCreateRoute(app: Express) {
  // POST /api/factory/pos/sale — create a factory POS sale
  app.post(
    "/api/factory/pos/sale",
    requireAuth,
    validateRequest(createFactoryPosSaleInput),
    async (req: Request, res: Response) => {
      try {
        const sale = await preparePosSaleCreate(req, res);
        if (!sale) return;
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
          (tx) => createFactoryPosSaleTx(tx, req, sale, saleNumber)
        );

        res.json(operation.value);
      } catch (error: unknown) {
        logger.error("Error creating factory POS sale:", { error: error });
        sendSaleError(res, error);
      }
    }
  );
}
