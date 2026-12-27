/**
 * baleScanningRoutes: OrderBaleScan endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { getErrorMessage, sendHttpError } from "../../../../lib/httpHandlers";
import { logger } from "../../../../lib/logger";
import { EXPECTED_CLIENT_RESPONSE_CODES, markExpectedClientResponse } from "../../../../lib/expectedClientResponse";
import { requireAuth } from "../../../../auth";
import { advanceSatisfiedPriorityScanConfigs } from "../../../../services/factory/customer-orders/priority-scan-queue/priorityScanQueue";
import { validateOrderBaleScanRequest } from "./validateOrderBaleScanRequest";
import { recordOrderBaleScan } from "./recordOrderBaleScan";
import { z } from "zod";
import { emptyQuery, idParams, validateRequest, type RequestSchemas } from "../../../../lib/validateRequest";
import { orderAnswer } from "../bookingInfo";

// The loading, invoice-create and Priority Scan screens send these. The
// handler String()s scanCode and parseInts locationId, and keeps its own
// required-field, location and Priority Scan bypass checks.
const scanBaleInput = {
  params: idParams,
  query: emptyQuery,
  body: z.strictObject({
    scanCode: z.union([z.string(), z.number()]).optional(),
    locationId: z.union([z.number(), z.string()]).nullable().optional(),
    priorityScan: z.boolean().optional(),
    allowBypassProforma: z.boolean().optional(),
    allowBypassOverload: z.boolean().optional(),
  }),
} satisfies RequestSchemas;

export function registerOrderBaleScanRoutes(app: Express) {
  registerOrderBaleScanRoute(app);
}

function registerOrderBaleScanRoute(app: Express) {
  app.post(
    "/api/factory/customer-orders/:id/bales",
    requireAuth,
    validateRequest(scanBaleInput),
    async (req: Request, res: Response) => {
      try {
        const orderBaleScanRequest = await validateOrderBaleScanRequest(req, res);
        if (orderBaleScanRequest.done) return orderBaleScanRequest.value;
        const {
          availableNameCondition,
          companyId,
          isPriorityScan,
          order,
          orderId,
          parsedLocationId,
          priorityScanBusinessDate,
          scanCode,
          scanLower,
          scannerName,
          uniqueIdentifierCondition,
        } = orderBaleScanRequest;
        const { result } = await recordOrderBaleScan(
          {
            availableNameCondition,
            companyId,
            isPriorityScan,
            order,
            orderId,
            parsedLocationId,
            priorityScanBusinessDate,
            scanCode,
            scanLower,
            scannerName,
            uniqueIdentifierCondition,
          },
          req
        );
        const orderBaleScan = await finishOrderBaleScan({ companyId, order, orderId, result }, req, res);
        if (orderBaleScan.done) return orderBaleScan.value;
      } catch (error: unknown) {
        logger.error("Error adding bale to order:", { error });
        sendHttpError(res, error);
      }
    }
  );
}

async function finishOrderBaleScan(
  {
    companyId,
    order,
    orderId,
    result,
  }: Pick<
    Extract<Awaited<ReturnType<typeof validateOrderBaleScanRequest>>, { done: false }> &
      Awaited<ReturnType<typeof recordOrderBaleScan>>,
    "companyId" | "order" | "orderId" | "result"
  >,
  req: Request,
  res: Response
) {
  if (!result.ok) {
    if (result.body?.confirmationType === "overload") {
      markExpectedClientResponse(res, EXPECTED_CLIENT_RESPONSE_CODES.BALE_SCAN_OVERLOAD);
    } else if (result.body?.confirmationType === "not_in_proforma") {
      markExpectedClientResponse(res, EXPECTED_CLIENT_RESPONSE_CODES.BALE_SCAN_NOT_IN_PROFORMA);
    }
    return { done: true as const, value: res.status(result.httpStatus).json(result.body) };
  }

  let priorityScanAdvance = null;
  if (req.body.priorityScan === true) {
    try {
      priorityScanAdvance = await advanceSatisfiedPriorityScanConfigs(companyId, orderId);
    } catch (advanceError) {
      // The bale allocation has already committed. Never turn a successful
      // physical scan into a retryable 500 just because queue advancement
      // failed; the next Priority Scan route resolution will reconcile it.
      logger.error("Priority Scan auto-advance failed after bale allocation", {
        orderId,
        error: getErrorMessage(advanceError),
      });
    }
  }

  return {
    done: true as const,
    value: res.json(
      orderAnswer(req.session, {
        compactBaleScan: true,
        orderId,
        order: {
          ...order,
          ...result.totals,
        },
        bale: result.bale,
        line: result.line,
        totals: result.totals,
        priorityScanAdvance,
      })
    ),
  };
}
