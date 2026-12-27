// Extracted from ./readMicrocache.ts
import type { NextFunction, Request, RequestHandler, Response } from "express";
import { checkPOSLocation, requireAuth } from "../../auth";
import { isRealtimeTelemetryWrite } from "../../../shared/realtimeInvalidation";
import type { ReadMicrocacheInvalidation } from "../../services/performance/readMicrocacheCoordinator";
import { POS_LOCATION_READ_PATH, isCacheableRead, isNonInvalidatingWrite } from "./readMicrocacheReadLocationIds";
import { buildWriteInvalidation } from "./buildReadMicrocacheKey";

export function handleReadMicrocacheWrite(
  req: Request,
  res: Response,
  next: NextFunction,
  method: string,
  publishInvalidation: (invalidation: ReadMicrocacheInvalidation) => void
): void {
  if (
    isNonInvalidatingWrite(req) ||
    isRealtimeTelemetryWrite(method, req.originalUrl || req.url) ||
    !req.session?.userId
  ) {
    return next();
  }

  const invalidation = buildWriteInvalidation(req);
  let finalized = false;
  res.once?.("finish", () => {
    if (finalized) return;
    finalized = true;
    if (res.statusCode >= 200 && res.statusCode < 300) publishInvalidation(invalidation);
  });
  res.once?.("close", () => {
    if (finalized) return;
    finalized = true;
    publishInvalidation(invalidation);
  });
  return next();
}

export function createReadMicrocacheAuthGate(controller: { middleware: RequestHandler }): RequestHandler {
  return (req, res, next) => {
    if (!isCacheableRead(req)) return controller.middleware(req, res, next);

    void requireAuth(req, res, () => {
      const locationMatch = POS_LOCATION_READ_PATH.exec(req.path);
      if (!locationMatch) {
        controller.middleware(req, res, next);
        return;
      }

      const originalParams = req.params;
      req.params = { ...originalParams, locationId: locationMatch[1] };
      void checkPOSLocation(req, res, () => {
        req.params = originalParams;
        controller.middleware(req, res, next);
      });
    });
  };
}
