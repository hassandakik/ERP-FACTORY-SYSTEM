import {
  containsUnownedSource,
  transferHeaderSource,
  startsNewTransfer,
  validateTransferItems,
  checkTransferSources,
  checkOrderCompany,
} from "./newTransferValidation";
// Extracted from ./create.ts
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Request } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { db } from "../../db";
import { storage } from "../../storage";
import { getClientDate } from "../../lib/dateUtils";
import { logger } from "../../lib/logger";
import { locations } from "@shared/schema";
import { eq } from "drizzle-orm";
import { toMoney } from "../../lib/money";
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

/** The request's authorized charges, or null for an uncharged transfer. */
async function readRequestCharges(req: Request, companyId: number | undefined) {
  if (companyId) return readAuthorizedStockTransferCharges(req, companyId);
  if (req.body?.charges) throw new HttpError(400, "No company selected");
  return null;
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
    const rejection = await checkOrderCompany(companyId, res, authorizedCharges !== null);
    if (rejection) return rejection;
  }

  // Branch: Create new transfer from scratch (sourceLocationId provided, no voucherId)
  if (startsNewTransfer(voucherId, sourceLocationId, items)) {
    const checkCompany = async () => {
      if (!companyId) {
        return { done: true as const, value: res.status(400).json({ message: "No company selected" }) };
      }

      if (!destinationLocationId) {
        return { done: true as const, value: res.status(400).json({ message: "Destination location is required" }) };
      }
      if (!Array.isArray(items) || items.length === 0) {
        return { done: true as const, value: res.status(400).json({ message: "Items are required" }) };
      }
      const invalid = validateTransferItems(items, sourceLocationId, destinationLocationId, res);
      if (invalid) return invalid;

      const header = transferHeaderSource(items, sourceLocationId, destinationLocationId, res);
      if (header.done) return header;
      const { resolvedHeaderSourceId } = header;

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
      if (containsUnownedSource(items, sourceLocationId, ownedLocations)) {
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

      const sourceError = checkTransferSources(items, sourceLocationId, destinationLocationId, res);
      if (sourceError) return sourceError;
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
    };
    return await checkCompany();
  }
  return { done: false as const, companyId };
}
