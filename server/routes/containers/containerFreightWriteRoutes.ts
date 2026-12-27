import { refreshPurchaseOrderContainerTx } from "../../services/containers/refreshPurchaseOrderContainerTx";
import { syncFreightParentTx } from "../../services/containers/syncFreightParentTx";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import type { Express } from "express";
import { notifyErpCommitted } from "../../lib/erpLifecycleNotifications";
import { db } from "../../db";
import { requireAuth } from "../../auth";
import { validateRequest } from "../../lib/validateRequest";
import { updatePurchaseOrderInput } from "./purchaseOrderRouteSchemas";
import { logAudit } from "../helpers/_helpers";
import { differsByMoreThanTolerance as differs } from "../../services/containers/updateIntercoParentVoucherAmount";
import { sendVoucherCorrectionRefusal } from "../../services/factory/factoryVoucherCorrection";

import { syncContainerCharges } from "../../services/containers/containerChargeSync";
import { registerPurchaseOrderDeleteRoute } from "./purchaseOrderDeleteRoute";
import { registerPoImportBackfillRoute } from "./poImportBackfillRoute";
import { syncPurchaseOrderGitTx } from "../../services/accounting/perpetualInventory/stockReceipts";
import { runWithVerifiedPoParentScope } from "../../services/security/parentCompanyPostingScope";
import { containerFreightWriteRoutesStep } from "./containerFreightWriteRoutesStep";
import { updateLockedPurchaseOrder } from "./updateLockedPurchaseOrder";
import { resyncPurchaseOrderVoucher } from "./containerFreightWriteRoutesVoucherResync";
import { getSessionUserId } from "../../lib/requestContext";

export function registerContainerFreightWriteRoutes(app: Express) {
  app.patch("/api/purchase-orders/:id", requireAuth, validateRequest(updatePurchaseOrderInput), async (req, res) => {
    try {
      const cfw1 = await containerFreightWriteRoutesStep({ req, res });
      if (cfw1.done) return cfw1.value;
      const {
        existingPO,
        newLocalVoucherTotal,
        oldLocalVoucherTotal,
        freightPaidByChanged,
        freightOwnAccountChanged,
        freightParentVoucherNeedsUpdate,
        newHasParentFreight,
        newFreightParentAccountId,
        newFreight,
        newGrandTotal,
        supplierTotal,
        newHasOwnFreight,
        newFreightOwnAccountId,
        id,
        chargesWereEdited,
        poChargeRows,
      } = cfw1;

      // Wave 7: the PO row, its voucher and lines, the freight voucher, the
      // container totals and charges, goods in transit, the inter-company
      // counterpart and the audit row commit together or not at all (they used
      // to be separate autocommit writes, so a failure part-way left the PO and
      // its ledger disagreeing).
      const updatedPO = await runWithVerifiedPoParentScope(existingPO.companyId, (linkedParentCompanyId) =>
        db.transaction(async (tx) => {
          const lockedPurchaseOrderResult = await updateLockedPurchaseOrder({ cfw1, tx, req, linkedParentCompanyId });
          const { voucherTotalMismatch, _pfParentId, _isSameCompanyOrNoInterco, _freightNarration, updated } =
            lockedPurchaseOrderResult;

          // Update voucher entries when local voucher total, freight payer, or own-account changes,
          // OR when the actual DB voucher total doesn't match the expected total.
          if (requiresVoucherResync(cfw1, voucherTotalMismatch)) {
            {
              await resyncPurchaseOrderVoucher({
                existingPO,
                voucherTotalMismatch,
                newLocalVoucherTotal,
                oldLocalVoucherTotal,
                freightPaidByChanged,
                freightOwnAccountChanged,
                freightParentVoucherNeedsUpdate,
                tx,
                req,
                newHasParentFreight,
                newFreightParentAccountId,
                _pfParentId,
                _isSameCompanyOrNoInterco,
                newFreight,
                newGrandTotal,
                supplierTotal,
                _freightNarration,
                newHasOwnFreight,
                newFreightOwnAccountId,
              });

              await refreshPurchaseOrderContainerTx(tx, req, cfw1);
            }
          } else if (chargesWereEdited && existingPO.containerId) {
            // If charges were edited but grand total didn't change (or no voucher), still sync container_charges
            await syncContainerCharges(tx, existingPO.containerId, poChargeRows);
          }

          // Perpetual inventory (wave 8.2): goods in transit follows the edited PO voucher.
          await syncPurchaseOrderGitTx(tx, existingPO.companyId, existingPO.id);

          await syncFreightParentTx(tx, req, cfw1, linkedParentCompanyId);

          // INTERCO-FREIGHT sync removed — freight is now inside the purchase voucher itself.

          {
            const _poChanges: Record<string, { old: unknown; new: unknown }> = {};
            for (const _f of [
              "poNumber",
              "currency",
              "status",
              "freight",
              "surcharge",
              "fumigation",
              "documentCharges",
              "discount",
              "otherCharges",
              "itemsTotal",
            ] as const) {
              if (String(existingPO[_f] ?? "") !== String(updated[_f] ?? "")) {
                _poChanges[_f] = { old: existingPO[_f], new: updated[_f] };
              }
            }
            await logAudit(
              {
                userId: getSessionUserId(req),
                username: req.session.username || "unknown",
                companyId: req.session.currentCompanyId,
                action: "update",
                tableName: "purchase_orders",
                recordId: id,
                recordIdentifier: existingPO.poNumber || `PO #${id}`,
                changes: _poChanges,
              },
              tx
            );
          }
          return updated;
        })
      );
      notifyErpCommitted(
        "ERP_PURCHASE_ORDER_UPDATED",
        req.session.currentCompanyId,
        "purchase_order",
        updatedPO.id,
        req.session.userId,
        String(updatedPO.poNumber ?? updatedPO.id),
        "ERP purchase order updated"
      );
      res.json(updatedPO);
    } catch (error: unknown) {
      // Identify the exact retired voucher linked to a failed PO edit without
      // exposing accounting details to the API client.
      if (error instanceof Error) {
        const correction = error as Error & { code?: string; details?: { voucherId?: number } };
        logger.warn("[PO-PATCH refusal]", {
          poId: req.params.id,
          companyId: req.session.currentCompanyId,
          code: correction.code ?? "UNKNOWN",
          voucherId: correction.details?.voucherId ?? null,
          message: error.message,
        });
      }
      if (sendVoucherCorrectionRefusal(res, error)) return;
      sendHttpError(res, error);
    }
  });

  registerPurchaseOrderDeleteRoute(app);

  // Delete a container (Admin only)

  registerPoImportBackfillRoute(app);

  // Backfill voucher entries for existing sales
}

function requiresVoucherResync(
  cfw1: Parameters<typeof updateLockedPurchaseOrder>[0]["cfw1"],
  voucherTotalMismatch: boolean
) {
  const {
    newLocalVoucherTotal,
    oldLocalVoucherTotal,
    freightPaidByChanged,
    freightOwnAccountChanged,
    freightVoucherNeedsUpdate,
    freightParentVoucherNeedsUpdate,
  } = cfw1;
  return (
    voucherTotalMismatch ||
    differs(newLocalVoucherTotal, oldLocalVoucherTotal) ||
    freightPaidByChanged ||
    freightOwnAccountChanged ||
    freightVoucherNeedsUpdate ||
    freightParentVoucherNeedsUpdate
  );
}
