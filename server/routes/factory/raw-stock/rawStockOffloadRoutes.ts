import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import type { Express, Request, Response } from "express";

import { requireAuth } from "../../../auth";
import { closedPeriodErrorResponse } from "../../../lib/closedPeriodError";
import { getClientDate } from "../../../lib/dateUtils";
import { notifyFactoryCommitted } from "../../../lib/factoryLifecycleNotifications";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { sendRequestRefusal } from "../../../lib/requestRefusal";
import { validateRequest } from "../../../lib/validateRequest";
import { sessionRetirementActor } from "../../../services/accounting/voucher-retirement/voucherRetirement";
import { planContainerOffload } from "../../../services/factory/rawStockOffload/offloadPlan";
import type { OffloadActor, OffloadRequestBody } from "../../../services/factory/rawStockOffload/offloadTypes";
import { offloadContainer } from "../../../services/factory/rawStockOffload/rawStockOffloadService";
import { registerRawStockReverseOffloadRoute } from "./rawStockReverseOffloadRoute";
import { offloadInput } from "./rawStockWriteRouteSchemas";
import { getSessionUserId } from "../../../lib/requestContext";

function offloadActor(req: Request): OffloadActor {
  return {
    userId: getSessionUserId(req),
    username: req.session.username || getSessionUserId(req),
    retirement: sessionRetirementActor(req),
  };
}

export function registerRawStockOffloadRoutes(app: Express) {
  app.post(
    "/api/factory/raw-stock/offload",
    requireAuth,
    validateRequest(offloadInput),
    async (req: Request, res: Response) => {
      try {
        const plan = await planContainerOffload({
          companyId: resolveActiveCompanyId(req),
          body: req.body as OffloadRequestBody,
          clientDate: getClientDate(req),
        });
        const offload = await offloadContainer(plan, offloadActor(req));
        const { companyId, containerId, container } = plan.request;
        if (!offload.replayed && offload.receiptId !== undefined) {
          notifyFactoryCommitted({
            eventType: "FACTORY_CONTAINER_OFFLOADED",
            companyId,
            entityType: "factory_container",
            entityId: containerId,
            userId: req.session.userId,
            reference: String(container.containerNumber),
            title: "Factory container offloaded",
            revision: offload.receiptId,
          });
        }
        res.json({ rawStock: offload.rawStock, commission: offload.commission });
      } catch (error: unknown) {
        // A planned refusal answers with its exact status and body, unlogged, as the old step did.
        if (sendRequestRefusal(res, error)) return;
        logger.error("Error offloading container:", { error: error });
        const closed = closedPeriodErrorResponse(error);
        if (closed) return res.status(closed.status).json(closed.body);
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );

  // ── Reverse Offload ──────────────────────────────────────────────────────────
  registerRawStockReverseOffloadRoute(app);
}
