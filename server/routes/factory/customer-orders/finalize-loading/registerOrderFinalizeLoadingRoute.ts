// Extracted from ./loading.ts to keep that module under the source-size cap.
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../../lib/httpHandlers";
import { logger } from "../../../../lib/logger";
import { dispatchNotification } from "../../../../lib/notificationService";
import { requireAuth } from "../../../../auth";
import { parseFinalizeLoadingRequest } from "./parseFinalizeLoadingRequest";
import { finalizeOrderLoading } from "./finalizeOrderLoading";
import { z } from "zod";
import { emptyQuery, idParams, validateRequest, type RequestSchemas } from "../../../../lib/validateRequest";
import { orderAnswer } from "../bookingInfo";

// createContinuation is the legacy name of createCarryoverProforma that an
// older bundle or the offline queue may still send. Step 1 keeps its date and
// flag-combination checks.
const finalizeLoadingInput = {
  params: idParams,
  query: emptyQuery,
  body: z.strictObject({
    txDate: z.string().optional(),
    overrideLoadingDate: z.boolean().optional(),
    createCarryoverProforma: z.boolean().optional(),
    createContinuation: z.boolean().optional(),
    createNextLoading: z.boolean().optional(),
  }),
} satisfies RequestSchemas;
export function registerOrderFinalizeLoadingRoute(app: Express) {
  app.post(
    "/api/factory/customer-orders/:id/finalize-loading",
    requireAuth,
    validateRequest(finalizeLoadingInput),
    async (req: Request, res: Response) => {
      try {
        const finalizeLoadingRequest = parseFinalizeLoadingRequest(req, res);
        if (finalizeLoadingRequest.done) return finalizeLoadingRequest.value;
        const {
          companyId,
          createCarryoverProforma,
          createNextLoading,
          effectiveFinalizedAt,
          orderId,
          overrideLoadingDate,
          txDate,
        } = finalizeLoadingRequest;
        const { finalized } = await finalizeOrderLoading(
          {
            companyId,
            createCarryoverProforma,
            createNextLoading,
            effectiveFinalizedAt,
            orderId,
            overrideLoadingDate,
            txDate,
          },
          req
        );
        sendFinalizedLoadingResponse({ companyId, finalized, orderId }, req, res);
      } catch (error: unknown) {
        const message = getErrorMessage(error);
        if (message.startsWith("DISPATCH_CONSOLIDATION_REQUIRED:")) {
          return res.status(409).json({ code: "DISPATCH_CONSOLIDATION_REQUIRED", message });
        }
        logger.error("Error finalizing loading:", { error });
        res.status(400).json({ message });
      }
    }
  );
}

function sendFinalizedLoadingResponse(
  {
    companyId,
    finalized,
    orderId,
  }: Pick<
    Extract<Awaited<ReturnType<typeof parseFinalizeLoadingRequest>>, { done: false }> &
      Awaited<ReturnType<typeof finalizeOrderLoading>>,
    "companyId" | "finalized" | "orderId"
  >,
  req: Request,
  res: Response
) {
  const lsMsg = `${finalized.baleCount} bale${finalized.baleCount !== 1 ? "s" : ""} verified for ${finalized.customerName}`;
  dispatchNotification({
    eventType: "LOADING_FINALIZED",
    title: "Loading Finalized",
    message: lsMsg,
    entityType: "customer_order",
    entityId: orderId,
    triggeredByUserId: req.session?.userId ?? null,
    companyId,
  }).catch(() => {
    // Notifications are best-effort; the loading is already finalized.
  });

  if (finalized.nextLoading) {
    dispatchNotification({
      eventType: "LOADING_STARTED",
      title: "Loading Started",
      message: `Continuation loading #${finalized.nextLoading.id} started for ${finalized.customerName}`,
      entityType: "customer_order",
      entityId: finalized.nextLoading.id,
      triggeredByUserId: req.session?.userId ?? null,
      companyId,
    }).catch(() => {
      // Notifications are best-effort; the continuation loading already exists.
    });
  }

  res.json(
    orderAnswer(req.session, {
      ...finalized.updated,
      ...(finalized.carriedOverProforma ? { carriedOverProforma: finalized.carriedOverProforma } : {}),
      ...(finalized.nextLoading ? { nextLoading: finalized.nextLoading } : {}),
    })
  );
  return {};
}
