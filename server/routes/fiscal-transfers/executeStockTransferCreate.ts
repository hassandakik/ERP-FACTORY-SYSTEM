// Extracted from ./create.ts
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Request } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { db } from "../../db";
import { storage } from "../../storage";
import { getClientDate } from "../../lib/dateUtils";
import { logger } from "../../lib/logger";
import { locations, companies } from "@shared/schema";
import { eq } from "drizzle-orm";
import { parseMoneyInput, toMoney } from "../../lib/money";
import { allStockItemsOwned, ownLocationIds } from "../helpers/companyOwnership";
import { sendTransferWhatsApp } from "../../helpers/sendTransferWhatsApp";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import { createStockTransferTx } from "../../services/inventory/createStockTransfer";
import { isPhase9LanPrimary } from "../../edge/posOutbox";
import { capturePhase9StockTransferTx } from "../../edge/stockOutbox";
import { stockTransferEvidence } from "./stockTransferOfflineEvidence";
import { resolveStockDocumentRequestId } from "../../services/inventory/stockDocumentIdempotency";
import type { Response } from "express";
import type { readStockTransferCreateBody } from "./readStockTransferCreateBody";
import { voidAsync } from "@shared/voidAsync";
import { HttpError } from "../../lib/httpError";
import {
  applyChargedTransferPostingTx,
  assertChargedTransferBalesTx,
  publicStockTransferCreateHeader,
} from "../../services/inventory/stock-transfer-charges/chargedTransferCreation";
import { readAuthorizedStockTransferCharges } from "./stockTransferChargeRequest";

export async function resolvePosTransferRecipientLocationId(req: Request): Promise<number | null> {
  const context = await getActiveCompanyPermissionContext(req);
  if (!hasRolePermission(context.role, "pos.terminal") || !context.assignedLocationId) {
    return null;
  }
  return context.assignedLocationId;
}

/** The 400 message for the first invalid new-transfer line, or null when every line is valid. */
function newTransferItemRefusal(
  items: Array<{ sourceLocationId?: unknown; stockItemId?: unknown; quantity?: unknown }>,
  sourceLocationId: unknown
): string | null {
  for (const item of items) {
    const itemSourceId = item.sourceLocationId || sourceLocationId;
    if (!itemSourceId || isNaN(Number(itemSourceId))) {
      return `Invalid sourceLocationId for item ${item.stockItemId}: ${itemSourceId}`;
    }
    if (!item.stockItemId || isNaN(Number(item.stockItemId))) return `Invalid stockItemId: ${item.stockItemId}`;
    const qty = parseMoneyInput(item.quantity);
    if (!qty || !qty.gt(0)) return `Invalid quantity for item ${item.stockItemId}: ${item.quantity}`;
  }
  return null;
}

/** The request's authorized charges, or null for an uncharged transfer. */
async function readRequestCharges(req: Request, companyId: number | undefined) {
  if (companyId) return readAuthorizedStockTransferCharges(req, companyId);
  if (req.body?.charges) throw new HttpError(400, "No company selected");
  return null;
}

/** Stock Transfer Orders need a company that allows manual orders and, when charged, the charge ledger. */
async function refuseStockTransferOrderCompany(res: Response, companyId: number | undefined, charged: boolean) {
  if (!companyId) return { done: true as const, value: res.status(400).json({ message: "No company selected" }) };
  const [company] = await db
    .select({ companyType: companies.companyType })
    .from(companies)
    .where(eq(companies.id, companyId))
    .limit(1);
  if (charged && (!company || company.companyType === "supplier_partner")) {
    throw new HttpError(400, "This company does not use the supported stock transfer charge ledger.");
  }
  if (company?.companyType !== "retail") return null;
  return {
    done: true as const,
    value: res.status(403).json({
      code: "RETAIL_MANUAL_VOUCHER_TYPE_BLOCKED",
      message: "Stock Transfer Orders cannot be created manually in Retail mode.",
    }),
  };
}

export async function executeStockTransferCreate(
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
  }: Pick<
    Extract<ReturnType<typeof readStockTransferCreateBody>, { done: false }>,
    | "clientRequestId"
    | "allowNegativeInventory"
    | "items"
    | "voucherId"
    | "sourceLocationId"
    | "destinationLocationId"
    | "voucherDate"
    | "notes"
    | "optional"
  >,
  req: Request,
  res: Response,
  _uid: string | undefined
) {
  const workflowOrigin = req.path === "/api/stock-transfer-orders" ? "stock_transfer_order" : undefined;
  const requestId = resolveStockDocumentRequestId(clientRequestId);

  // Log if user confirmed negative inventory override
  if (allowNegativeInventory) {
    logger.info(
      `[AUDIT] User ${req.session.userId} confirmed negative inventory override for stock transfer. Items: ${JSON.stringify(items.map((i: { stockItemId?: unknown; quantity?: unknown; sourceLocationId?: unknown }) => ({ stockItemId: i.stockItemId, quantity: i.quantity, sourceLocationId: i.sourceLocationId })))}`
    );
  }
  const companyId = req.session.currentCompanyId;
  const authorizedCharges = await readRequestCharges(req, companyId);
  if (workflowOrigin === "stock_transfer_order") {
    const refusal = await refuseStockTransferOrderCompany(res, companyId, authorizedCharges !== null);
    if (refusal) return refusal;
  }

  // Branch: Create new transfer from scratch (sourceLocationId provided, no voucherId)
  if (
    !voucherId &&
    (sourceLocationId ||
      (items && items.length > 0 && items.every((i: { sourceLocationId?: unknown }) => i.sourceLocationId)))
  ) {
    if (!companyId) {
      return { done: true as const, value: res.status(400).json({ message: "No company selected" }) };
    }
    if (!destinationLocationId) {
      return { done: true as const, value: res.status(400).json({ message: "Destination location is required" }) };
    }
    if (!items || !Array.isArray(items) || items.length === 0) {
      return { done: true as const, value: res.status(400).json({ message: "Items are required" }) };
    }
    // Input validation assertions for inventory safety
    const itemRefusal = newTransferItemRefusal(items, sourceLocationId);
    if (itemRefusal) return { done: true as const, value: res.status(400).json({ message: itemRefusal }) };
    if (isNaN(Number(destinationLocationId))) {
      return {
        done: true as const,
        value: res.status(400).json({ message: `Invalid destinationLocationId: ${destinationLocationId}` }),
      };
    }

    // Compute multi-source detection
    const uniqueSourceIds = new Set(items.map((i) => i.sourceLocationId || sourceLocationId).filter(Boolean));
    const resolvedHeaderSourceId = uniqueSourceIds.size === 1 ? Array.from(uniqueSourceIds)[0] : null;

    // Validate source/dest not the same (only for single-source mode)
    if (resolvedHeaderSourceId && resolvedHeaderSourceId === destinationLocationId) {
      return {
        done: true as const,
        value: res.status(400).json({ message: "Source and destination must be different" }),
      };
    }

    // Every location is a body id, outside the path-based company scope:
    // the destination and every source must be locations of this company.
    const ownedLocations = await ownLocationIds(companyId, [
      destinationLocationId,
      sourceLocationId,
      ...items.map((item: { sourceLocationId?: unknown }) => item?.sourceLocationId),
    ]);
    const destLocation = ownedLocations.has(Number(destinationLocationId))
      ? await storage.getLocationById(destinationLocationId)
      : undefined;
    if (!destLocation) {
      return { done: true as const, value: res.status(404).json({ message: "Destination location not found" }) };
    }
    if (
      items.some(
        (item: { sourceLocationId?: unknown }) =>
          !ownedLocations.has(Number(item?.sourceLocationId || sourceLocationId))
      )
    ) {
      return { done: true as const, value: res.status(404).json({ message: "Source location not found" }) };
    }
    if (
      !(await allStockItemsOwned(
        companyId,
        items.map((item: { stockItemId?: unknown }) => item?.stockItemId)
      ))
    ) {
      return { done: true as const, value: res.status(400).json({ message: "Stock item not found" }) };
    }

    // Validate each item has a valid source location
    for (const item of items) {
      const itemSourceId = item.sourceLocationId || sourceLocationId;
      if (!itemSourceId) {
        return {
          done: true as const,
          value: res.status(400).json({ message: "Each item must have a source location" }),
        };
      }
      if (itemSourceId === destinationLocationId) {
        return {
          done: true as const,
          value: res
            .status(400)
            .json({ message: `Item ${item.stockItemId}: Source and destination cannot be the same` }),
        };
      }
    }
    // Voucher, items and the journalled inventory movement are created atomically by createStockTransferTx.
    const effectiveDate = voucherDate || getClientDate(req);

    // A transfer moves stock the moment it commits, so a double click or a
    // retried request must not move it twice: createStockTransferTx keys it
    // on the caller's own request id (stockDocumentIdempotencyKey); a caller
    // that sends none is served exactly as before.
    const lanCapture = isPhase9LanPrimary();
    const txResult = await db.transaction(async (tx) => {
      if (authorizedCharges) await assertChargedTransferBalesTx(tx, companyId, authorizedCharges);

      const created = await createStockTransferTx(tx, {
        companyId,
        requestId,
        items,
        sourceLocationId,
        destinationLocationId,
        resolvedHeaderSourceId,
        effectiveDate,
        notes,
        optional,
        allowNegativeInventory: authorizedCharges ? false : allowNegativeInventory,
        requireNonnegativeDestination: !!authorizedCharges,
        actorUserId: _uid,
        workflowOrigin,
      });
      // Factory LAN server during an outage: record the transfer's inputs
      // on the "stock" stream, in this transaction.
      if (lanCapture && !created.replayed) {
        await capturePhase9StockTransferTx(
          tx,
          stockTransferEvidence(req, created, {
            companyId,
            requestId,
            items,
            sourceLocationId,
            destinationLocationId,
            effectiveDate,
            notes,
            optional,
            allowNegativeInventory,
          })
        );
      }
      return applyChargedTransferPostingTx(tx, created, authorizedCharges, effectiveDate, destinationLocationId);
    });

    res.status(201).json({
      transfer: publicStockTransferCreateHeader(txResult.transfer),
      items: txResult.transferItems,
      voucher: txResult.newVoucher,
      replayed: txResult.replayed,
    });

    // Fire-and-forget: POS notifications go to the group configured for
    // the POS user's assigned location, not the transfer destination. A
    // replay already sent it; sending again would notify the branch twice
    // about one delivery.
    if (hasRolePermission(req.user?.role, "pos.terminal") && !txResult.replayed)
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
            const waSourceId = txResult.transfer.sourceLocationId;
            let sourceName = "Multiple Sources";
            if (waSourceId) {
              const [srcLoc] = await db
                .select({ name: locations.name })
                .from(locations)
                .where(eq(locations.id, waSourceId));
              if (srcLoc?.name) sourceName = srcLoc.name;
            }
            await sendTransferWhatsApp({
              destinationLocationId,
              recipientLocationId,
              sourceLocationName: sourceName,
              destLocationName: destLocation.name,
              items: txResult.transferItems.map((i) => ({
                stockItemId: i.stockItemId,
                quantity: toMoney(i.quantity).toNumber(),
              })),
              voucherNumber: txResult.newVoucher.voucherNumber,
              voucherDate: txResult.newVoucher.voucherDate,
            });
          } catch (e: unknown) {
            logger.error("[TransferWA] Failed to send:", { error: getErrorMessage(e) });
          }
        })
      );
    return { done: true as const, value: undefined };
  }
  return { done: false as const, companyId };
}
