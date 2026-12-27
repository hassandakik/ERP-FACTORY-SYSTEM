import { getErrorDetails } from "@shared/errorUtils";
import type { Express, NextFunction, Request, Response } from "express";
import { requireAuth, requireNonPOS } from "../../auth";
import { sendHttpError, isUniqueViolation } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { requireExportAccess, requireSensitiveAccess } from "../../lib/permissionMiddleware";
import {
  deliverLocationStockWhatsApp,
  recoverStaleLocationStockDeliveries,
} from "../../services/location-stock-whats-app-delivery/locationStockWhatsAppDelivery";
import { storage } from "../../storage";
import { logAudit } from "../helpers/_helpers";
// pg returns DATE columns as local-midnight Dates; this formats them as YYYY-MM-DD without a timezone shift.
import { statementDateKey } from "../../lib/accountStatementExportSafety";
import { validateRequest } from "../../lib/validateRequest";
import { retryLocationStockDeliveryInput } from "./locationWriteSchemas";
import {
  deliveryHistoryLimit,
  deliveryHistoryView,
  deliverySummaryView,
  loadDeliveryHistory,
  loadDeliverySummary,
} from "../../services/location/locationWhatsappDeliveryHistory";
import { retryIdempotencyKey, loadRetryDelivery } from "./locationWhatsappDeliveryRoutesHelpers";
import {
  LOCATION_WHATSAPP_PERMISSION,
  type RetryDeliveryRow,
} from "../../services/location/locationWhatsappDeliveryHelpers";
import { apiError } from "@shared/i18n/serverMessages";
import { getSessionUserId } from "../../lib/requestContext";
import { defined } from "@shared/defined";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

const requireCostPriceAccess = requireSensitiveAccess("fld_cost_price");
const requireTotalValueAccess = requireSensitiveAccess("fld_total_value");

declare global {
  namespace Express {
    interface Request {
      _locationStockRetryDelivery?: RetryDeliveryRow & { id: number };
    }
  }
}

function requireRetryCostAccess(req: Request, res: Response, next: NextFunction): void {
  if (!req._locationStockRetryDelivery?.include_cost) {
    next();
    return;
  }
  void requireCostPriceAccess(req, res, (error?: unknown) => {
    if (error) {
      next(error);
      return;
    }
    void requireTotalValueAccess(req, res, next);
  });
}

type RetryDelivery = RetryDeliveryRow & { id: number };
type RetryResult = Awaited<ReturnType<typeof deliverLocationStockWhatsApp>>;

// The retry reuses the original filters: an unassigned group stays
// unassigned (null), no group means every group (undefined).
function retryStockGroupId(original: RetryDelivery): number | null | undefined {
  return original.stock_group_unassigned ? null : original.stock_group_id == null ? undefined : original.stock_group_id;
}

// Status and body for a retry that did not send, or null when it was sent.
function unsentRetryResponse(result: RetryResult): { status: number; body: Record<string, unknown> } | null {
  if (result.status === "running")
    return { status: 202, body: { message: "This retry is already in progress", ...result } };
  if (result.status === "skipped_empty")
    return {
      status: 400,
      body: { message: "The retry found no stock matching the original report filters", ...result },
    };
  if (result.status === "failed")
    return { status: 502, body: { message: result.error || "WhatsApp retry failed", ...result } };
  return null;
}

async function auditRetry(req: Request, original: RetryDelivery, locationName: string, result: RetryResult) {
  try {
    await logAudit({
      userId: getSessionUserId(req),
      username: req.session.username || "unknown",
      companyId: original.company_id,
      action: "retry_location_stock_whatsapp",
      tableName: "location_whatsapp_stock_deliveries",
      recordId: result.deliveryId,
      recordIdentifier: locationName,
      changes: {
        retryOfId: { old: null, new: original.id },
        includeCost: { old: null, new: original.include_cost },
        status: { old: original.status, new: result.status },
        itemCount: { old: null, new: result.itemCount },
        whatsappGroupName: { old: null, new: result.destinationGroupName },
      },
    });
  } catch {
    /* retry already completed externally */
  }
}

export function registerLocationWhatsappDeliveryRoutes(app: Express) {
  app.get(
    "/api/locations/:locationId/whatsapp-deliveries",
    requireAuth,
    requireNonPOS,
    requireExportAccess(LOCATION_WHATSAPP_PERMISSION),
    async (req, res) => {
      try {
        await recoverStaleLocationStockDeliveries();
        const locationId = Number.parseInt(req.params.locationId, 10);
        if (!Number.isFinite(locationId)) return res.status(400).json(apiError("INVALID_LOCATION_ID"));
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);

        const location = await storage.getLocationById(locationId);
        if (!location) return res.status(404).json({ message: "Location not found" });
        if (location.companyId !== companyId) return res.status(403).json({ message: "Access denied" });

        const limit = deliveryHistoryLimit(req.query.limit);
        const rows = await loadDeliveryHistory(locationId, companyId, limit);
        const summary = await loadDeliverySummary(locationId, companyId);

        const deliveries = deliveryHistoryView(rows);
        res.json({
          locationId,
          deliveries,
          summary: deliverySummaryView(summary),
        });
      } catch (error) {
        if (getErrorDetails(error).code === "42P01") {
          return res.json({
            locationId: Number.parseInt(req.params.locationId, 10),
            deliveries: [],
            summary: {
              latestStatus: null,
              latestError: null,
              latestAt: null,
              lastSentAt: null,
              lastSentSource: null,
              lastSentIncludeCost: null,
            },
          });
        }
        logger.error("[LocationStockDelivery] History failed", { error });
        sendHttpError(res, error);
      }
    }
  );

  app.post(
    "/api/locations/:locationId/whatsapp-deliveries/:deliveryId/retry",
    requireAuth,
    requireNonPOS,
    requireExportAccess(LOCATION_WHATSAPP_PERMISSION),
    loadRetryDelivery,
    requireRetryCostAccess,
    validateRequest(retryLocationStockDeliveryInput),
    async (req, res) => {
      const original = defined(req._locationStockRetryDelivery, "retry delivery loaded by middleware");
      try {
        const location = await storage.getLocationById(original.location_id);
        if (!location) return res.status(404).json({ message: "Location not found" });

        const stockGroupId = retryStockGroupId(original);
        const scheduledFor = statementDateKey(original.scheduled_for);
        const result = await deliverLocationStockWhatsApp({
          companyId: original.company_id,
          locationId: original.location_id,
          includeCost: original.include_cost,
          includeZeroStock: original.include_zero_stock,
          includeNegativeStock: original.include_negative_stock,
          stockGroupId,
          categoryId: original.category_id,
          source: "retry",
          initiatedByUserId: getSessionUserId(req),
          scheduledFor,
          retryOfId: original.id,
          idempotencyKey: retryIdempotencyKey(req, original.company_id, original.location_id, original.id),
        });

        const unsent = unsentRetryResponse(result);
        if (unsent) return res.status(unsent.status).json(unsent.body);

        await auditRetry(req, original, location.name, result);

        res.json({ message: "Stock report retry sent successfully", ...result });
      } catch (error: unknown) {
        if (isUniqueViolation(error)) {
          return res
            .status(409)
            .json({ message: "A retry for this delivery is already in progress or has already succeeded" });
        }
        logger.error("[LocationStockDelivery] Retry failed", { error });
        sendHttpError(res, error);
      } finally {
        delete req._locationStockRetryDelivery;
      }
    }
  );
}
