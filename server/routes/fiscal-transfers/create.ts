/**
 * fiscalTransferRoutes: StockTransferCreate endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { offlineEdgeText } from "../../i18n/offlineEdgeMessages";
import type { Express, Response } from "express";
import { errorBody, getErrorMessage, getErrorStack } from "../../lib/httpHandlers";
import { db } from "../../db";
import { storage } from "../../storage";
import { requireAuth } from "../../auth";
import { logger } from "../../lib/logger";
import { inventory, locations } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { parseMoneyInput, toMoney } from "../../lib/money";
import { sendTransferWhatsApp } from "../../helpers/sendTransferWhatsApp";
import { DuplicateStockTransferError, StockTransferPolicyError } from "../../storage/stock-ops/transfers-create";
import { isPhase9LanPrimary } from "../../edge/posOutbox";
import { sendBaleMirrorMovementRefusal } from "../../services/accounting/perpetualInventory/cutoverRefusal";
import { StockDocumentIdempotencyError } from "../../services/inventory/stockDocumentIdempotency";
import { readStockTransferCreateBody } from "./readStockTransferCreateBody";
import { validateRequest } from "../../lib/validateRequest";
import { createStockTransferInput } from "./createSchemas";
import { executeStockTransferCreate, resolvePosTransferRecipientLocationId } from "./executeStockTransferCreate";
import { voidAsync } from "@shared/voidAsync";
import { handleChargeLifecycleRequest } from "./stockTransferChargeLifecycleRoute";
import { closedPeriodErrorResponse } from "../../lib/closedPeriodError";
import { HttpError } from "../../lib/httpError";
import { PostingValidationError } from "../../services/accounting/postingValidationError";
import { ActiveCompanyPermissionContextError } from "../../services/security/activeCompanyPermissionContext";

// Built once; mounted after requireAuth on both create paths.
const validateCreate = validateRequest(createStockTransferInput);

/** The 400 message for an invalid transfer line, or null when its fields are acceptable. */
function transferItemRefusal(
  item: { sourceLocationId?: unknown; stockItemId?: unknown; quantity?: unknown; rate?: unknown },
  destinationLocationId: unknown
): string | null {
  if (!item.sourceLocationId) return "Source location is required for all items";
  if (!item.stockItemId) return "Stock item ID is required for all items";
  if (!item.quantity || !(parseMoneyInput(item.quantity)?.gt(0) ?? false)) {
    return "Quantity must be positive for all items";
  }
  if (!item.rate || (parseMoneyInput(item.rate)?.lt(0) ?? true)) return "Rate must be non-negative for all items";
  // Validate that source and destination are different for each item
  if (item.sourceLocationId === destinationLocationId) {
    return "Source and destination locations must be different for each item";
  }
  return null;
}

/** Answer the closed-period, authority and posting refusals a charged transfer can raise. */
function sendStockTransferChargeError(res: Response, error: unknown): boolean {
  const closedPeriod = closedPeriodErrorResponse(error);
  if (closedPeriod) {
    res.status(closedPeriod.status).json(closedPeriod.body);
  } else if (error instanceof HttpError) {
    res.status(error.statusCode).json({ message: error.message, code: error.code });
  } else if (error instanceof ActiveCompanyPermissionContextError) {
    res.status(error.status).json({ message: error.message, code: error.code });
  } else if (error instanceof PostingValidationError) {
    res.status(409).json({ message: error.message, code: error.code });
  } else {
    return false;
  }
  return true;
}

/** Map a create-route failure to its HTTP answer; anything unrecognised is a logged 500. */
function sendStockTransferCreateError(
  res: Response,
  error: unknown,
  { userId, companyId, startedAt }: { userId: string | undefined; companyId: number | undefined; startedAt: number }
) {
  if (error instanceof HttpError) return res.status(error.statusCode).json(errorBody(error));
  if (sendStockTransferChargeError(res, error) || sendBaleMirrorMovementRefusal(res, error)) return;
  if (error instanceof StockTransferPolicyError) {
    logger.warn("stock transfer create rejected by inventory policy", {
      module: "stockTransfer",
      action: "create",
      userId,
      companyId,
      code: error.code,
    });
    const status = error.code === "STOCK_TRANSFER_NEGATIVE_STOCK_DISABLED" ? 409 : 400;
    return res.status(status).json({ code: error.code, message: error.message });
  }
  if (error instanceof DuplicateStockTransferError) {
    // The voucher already carries a transfer. Building a second one would
    // move the same stock twice under one document number.
    logger.warn("stock transfer create refused a duplicate document", {
      module: "stockTransfer",
      action: "create",
      userId,
      companyId,
    });
    return res.status(409).json({ code: error.code, message: error.message });
  }
  if (error instanceof StockDocumentIdempotencyError) {
    // A malformed request id is the caller's to fix; a corrupt marker is
    // evidence nobody should paper over by creating a second transfer.
    logger.warn("stock transfer create rejected the request id", {
      module: "stockTransfer",
      action: "create",
      userId,
      companyId,
      code: error.code,
    });
    const status = error.code === "STOCK_DOCUMENT_REQUEST_ID_INVALID" ? 400 : 409;
    return res.status(status).json({ code: error.code, message: error.message });
  }
  logger.error("stock transfer create failed", {
    module: "stockTransfer",
    action: "create",
    userId,
    companyId,
    durationMs: Date.now() - startedAt,
    error,
  });
  logger.error("[Stock Transfer] Error creating transfer:", {
    error: getErrorMessage(error),
    stack: getErrorStack(error),
  });
  res.status(500).json({ message: getErrorMessage(error) });
}

export function registerStockTransferCreateRoutes(app: Express) {
  // Stock Transfers - POST endpoint (supports both creating new and using existing voucher)
  app.post(["/api/stock-transfers", "/api/stock-transfer-orders"], requireAuth, validateCreate, async (req, res) => {
    const _t = Date.now();
    const _uid = req.session.userId;
    const _cid = req.session.currentCompanyId;
    try {
      if (await handleChargeLifecycleRequest(req, res, _cid)) return;
      const stockTransferCreateBodyResult = readStockTransferCreateBody(_uid, _cid, req, res);
      if (stockTransferCreateBodyResult.done) return stockTransferCreateBodyResult.value;
      const {
        voucherId,
        sourceLocationId,
        destinationLocationId,
        notes,
        items,
        allowNegativeInventory,
        voucherDate,
        optional,
        clientRequestId,
      } = stockTransferCreateBodyResult;
      const stockTransferCreateResult = await executeStockTransferCreate(
        {
          clientRequestId,
          allowNegativeInventory,
          items,
          voucherId,
          sourceLocationId,
          destinationLocationId,
          voucherDate,
          notes,
          optional,
        },
        req,
        res,
        _uid
      );
      if (stockTransferCreateResult.done) return stockTransferCreateResult.value;
      const { companyId } = stockTransferCreateResult;

      // Original flow: Use existing voucher (voucherId required). The factory
      // LAN server records new transfers only; this form stays cloud-only.
      if (isPhase9LanPrimary()) {
        return res.status(409).json({
          code: "EDGE_PHASE9_STOCK_TRANSFER_FORM_CLOUD_ONLY",
          message: offlineEdgeText("stockTransferFormCloudOnly", req.headers["accept-language"]),
        });
      }
      if (!companyId) {
        return res.status(400).json({ message: "No company selected" });
      }
      if (!voucherId) {
        return res.status(400).json({ message: "Either voucherId or sourceLocationId is required" });
      }
      if (!destinationLocationId) {
        return res.status(400).json({ message: "Destination location is required" });
      }
      if (!items || !Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ message: "Items are required" });
      }

      // Validate that destination location exists
      const destLocation = await storage.getLocationById(destinationLocationId);
      if (!destLocation) {
        return res.status(404).json({ message: "Destination location not found" });
      }

      // Validate that voucher exists
      const voucher = await storage.getVoucherById(voucherId);
      if (!voucher) {
        return res.status(404).json({ message: "Voucher not found" });
      }

      // Validate items and their source locations
      for (const item of items) {
        const itemRefusal = transferItemRefusal(item, destinationLocationId);
        if (itemRefusal) return res.status(400).json({ message: itemRefusal });

        // Validate that source location exists
        const sourceLocation = await storage.getLocationById(item.sourceLocationId);
        if (!sourceLocation) {
          return res.status(404).json({
            message: `Source location with ID ${item.sourceLocationId} not found`,
          });
        }
      }

      logger.info("[Stock Transfer] Creating transfer:", {
        voucherId,
        destinationLocationId,
        itemCount: items.length,
      });

      // Auto-fill rate from inventory for items with no rate (e.g. POS users who don't see cost)
      const itemsWithRate = await Promise.all(
        items.map(async (item) => {
          if (!item.rate || (parseMoneyInput(item.rate)?.isZero() ?? false)) {
            const [invRow] = await db
              .select({ averageRate: inventory.averageRate })
              .from(inventory)
              .where(and(eq(inventory.locationId, item.sourceLocationId), eq(inventory.stockItemId, item.stockItemId)))
              .limit(1);
            return { ...item, rate: String(invRow?.averageRate ?? "0") };
          }
          return { ...item, rate: String(item.rate) };
        })
      );

      const transfer = await storage.createStockTransfer(voucherId, destinationLocationId, notes || "", itemsWithRate, {
        allowNegativeInventory: allowNegativeInventory !== false,
        activeCompanyId: companyId,
      });

      logger.info("[Stock Transfer] Transfer created successfully:", {
        transferId: transfer.transfer.id,
        itemsCount: transfer.items.length,
      });
      logger.info("stock transfer create succeeded", {
        module: "stockTransfer",
        action: "create",
        userId: _uid,
        companyId: _cid,
        durationMs: Date.now() - _t,
      });
      res.status(201).json(transfer);

      // Fire-and-forget: POS notifications go to the group configured for the
      // POS user's assigned location, not the transfer destination.
      if (hasRolePermission(req.user?.role, "pos.terminal"))
        setImmediate(
          voidAsync(async () => {
            try {
              const recipientLocationId = await resolvePosTransferRecipientLocationId(req);
              if (!recipientLocationId) {
                logger.warn("[TransferWA] POS user has no active assigned location; skipping notification", {
                  userId: req.session.userId,
                  companyId: req.session.currentCompanyId,
                });
                return;
              }
              const uniqueSrcIds = [...new Set(itemsWithRate.map((i) => Number(i.sourceLocationId)).filter(Boolean))];
              let sourceName = "Multiple Sources";
              if (uniqueSrcIds.length === 1) {
                const [srcLoc] = await db
                  .select({ name: locations.name })
                  .from(locations)
                  .where(eq(locations.id, uniqueSrcIds[0]));
                if (srcLoc?.name) sourceName = srcLoc.name;
              }
              await sendTransferWhatsApp({
                destinationLocationId,
                recipientLocationId,
                sourceLocationName: sourceName,
                destLocationName: destLocation.name,
                items: transfer.items.map((i) => ({
                  stockItemId: i.stockItemId,
                  quantity: toMoney(i.quantity).toNumber(),
                })),
                voucherNumber: voucher.voucherNumber,
                voucherDate: voucher.voucherDate,
              });
            } catch (e: unknown) {
              logger.error("[TransferWA] Failed to send (original-flow):", { error: getErrorMessage(e) });
            }
          })
        );
    } catch (error: unknown) {
      sendStockTransferCreateError(res, error, { userId: _uid, companyId: _cid, startedAt: _t });
    }
  });
}
