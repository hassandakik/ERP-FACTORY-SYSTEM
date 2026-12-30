import { companyClosedThroughTx, VoucherCorrectionError } from "../../services/accounting/voucherCorrection";
import { dateOnly } from "../../services/accounting/voucherCorrectionHelpers";
import { postClosedPosPriceCorrectionTx } from "../../services/pos/edit/postClosedPosPriceCorrection";
import { offlineEdgeText } from "../../i18n/offlineEdgeMessages";
import { phase9PlanBatchApproved, readFactoryEdgeConfiguration } from "../../edge/edgeRuntimePolicy.mjs";
import {
  capturePhase9PaymentDeleteTx,
  paymentFollowUpActor,
  phase9PaymentSnapshotTx,
  phase9PaymentVoucherRefTx,
} from "../../edge/paymentOutbox";
import { sessionRetirementActor } from "../../services/accounting/voucher-retirement/voucherRetirement";
import { isPhase9LanPrimary } from "../../edge/posOutbox";
import { capturePosSaleCancelOfflineTx } from "../../services/pos/posSaleCancelOfflineCapture";
import { getClientDate } from "../../lib/dateUtils";
/**
 * voucherEntryRoutes: VoucherDelete endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { notifyErpCommitted } from "../../lib/erpLifecycleNotifications";
import { getErrorMessage, errorStatus } from "../../lib/httpHandlers";
import { db, type DbTransaction } from "../../db";
import { storage } from "../../storage";
import { requireAuth, requireRole } from "../../auth";
import { voucherMutationBlockReason } from "../../lib/migratedVoucherGuard";
import { recalculateIntercompanyForDate } from "../../services/helpers/intercompanyHelpers";
import { assertPcLocalCaptured, pcLocalEntryMode } from "../../offline/pcLocal/pcCapture";
import { type DeleteVoucherInput } from "./deleteSoftDeleteInterCompanyCounterpartTx";
import { z } from "zod";
import { emptyBody, emptyQuery, stringParam, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { getSessionUserId } from "../../lib/requestContext";
import { deleteVoucherTx } from "../../services/voucher-entries/deleteVoucherTx";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import { lockCompanyShared } from "../../lib/companyLocks";
export {
  softDeleteInterCompanyCounterpartTx,
  type DeleteVoucherInput,
} from "./deleteSoftDeleteInterCompanyCounterpartTx";

type DeletedVoucher = DeleteVoucherInput["voucher"];
export { deleteVoucherTx };

const deleteVoucherInput = {
  params: z.strictObject({ id: stringParam }),
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;

type OfflineDeleteMode =
  | { refusal: { status: number; body: Record<string, string> } }
  | { lanCapture: boolean; pcEntry: boolean; isSale: boolean; offlinePayment: boolean };

/** The offline (factory LAN / PC entry) capture mode of a delete, or the refusal for a delete it cannot record. */
function offlineDeleteMode(req: Request, voucher: DeletedVoucher): OfflineDeleteMode {
  const lanCapture = isPhase9LanPrimary();
  // A PC's offline copy records Payment / Receipt deletes and POS sale
  // cancellations for the cloud. Every other delete arrives here on the
  // pinned transaction of a recorded request (factoryRequestCapture.ts).
  const pcEntry = pcLocalEntryMode();
  const isPaymentVoucher = voucher.voucherType === "Payment" || voucher.voucherType === "Receipt";
  const isSale = voucher.voucherType === "Sales";
  if (pcEntry && !isPaymentVoucher && !isSale) {
    return { refusal: { status: 423, body: { code: "OFFLINE_PC_LOCAL_DELETE_NOT_SUPPORTED" } } };
  }
  // Plan batch 4: Payment / Receipt deletes are recorded too (their drill gates them on the LAN).
  const offlinePayment = isPaymentVoucher && (pcEntry || phase9PlanBatchApproved(readFactoryEdgeConfiguration(), 4));
  if (lanCapture && voucher.voucherType !== "Sales" && !offlinePayment) {
    return {
      refusal: {
        status: 409,
        body: {
          code: "EDGE_VOUCHER_DELETE_OFFLINE_SALES_ONLY",
          message: offlineEdgeText("voucherDeleteSalesOnly", req.headers["accept-language"]),
        },
      },
    };
  }
  return { lanCapture, pcEntry, isSale, offlinePayment };
}

function isDatedInClosedPeriod(voucher: DeletedVoucher, closed: string | null): closed is string {
  return Boolean(
    closed && [voucher.voucherDate, voucher.effectiveDate].map(dateOnly).some((d) => d != null && d <= closed)
  );
}

/**
 * Under the shared management lock, a posted sale dated in the closed period is
 * cancelled by a current-period correction (online only); null lets the ordinary delete run.
 */
async function closedSaleCorrectionTx(
  tx: DbTransaction,
  p: { req: Request; companyId: number; voucher: DeletedVoucher; isSale: boolean; offline: boolean }
) {
  const { req, companyId, voucher } = p;
  await lockCompanyShared(tx, "closedPeriod", companyId);
  const closed = await companyClosedThroughTx(tx, companyId);
  if (!p.isSale || voucher.optional || !isDatedInClosedPeriod(voucher, closed)) return null;
  if (p.offline)
    throw new VoucherCorrectionError(
      409,
      "CLOSED_POS_CORRECTION_ONLINE_REQUIRED",
      "Closed sales must be corrected online."
    );
  return postClosedPosPriceCorrectionTx(
    tx,
    {
      voucherId: voucher.id,
      currentCompanyId: companyId,
      userId: getSessionUserId(req),
      username: req.session.username ?? "",
      userRole: "Admin",
      canSellNegativeStock: false,
      body: {
        description: undefined,
        items: [],
        paymentAccountType: undefined,
        paymentAccountId: undefined,
        isCreditSale: undefined,
        voucherDate: undefined,
        locationId: undefined,
      },
    },
    { cancel: true }
  );
}

/** Offline (factory LAN / PC entry): record the sale cancellation or payment delete for replay, in this transaction. */
async function captureOfflineDeleteTx(
  tx: DbTransaction,
  p: {
    req: Request;
    companyId: number;
    voucher: DeletedVoucher;
    lanCapture: boolean;
    pcEntry: boolean;
    isSale: boolean;
    offlinePayment: boolean;
    paymentBefore: string | null;
  }
) {
  const { req, companyId, voucher, pcEntry, isSale, offlinePayment, paymentBefore } = p;
  const offline = p.lanCapture || pcEntry;
  // Factory LAN server during an outage: record the cancellation for
  // replay on the sale's stream, in this transaction.
  if (offline && isSale) {
    await capturePosSaleCancelOfflineTx(tx, { companyId, voucher, req });
  }
  if (pcEntry) assertPcLocalCaptured(isSale || Boolean(offlinePayment && paymentBefore));
  if (offline && offlinePayment && paymentBefore) {
    await capturePhase9PaymentDeleteTx(tx, {
      ...paymentFollowUpActor(req),
      localVoucherId: voucher.id,
      voucherRef: await phase9PaymentVoucherRefTx(tx, voucher.id),
      beforeSha256: paymentBefore,
    });
  }
}

function sendDeleteCorrectionRefusal(res: Response, error: unknown): boolean {
  if (!(error instanceof VoucherCorrectionError)) return false;
  res.status(409).json({ message: error.message, code: error.code });
  return true;
}

export function registerVoucherDeleteRoutes(app: Express) {
  // Delete a voucher (Admin only)
  app.delete(
    "/api/vouchers/:id",
    requireAuth,
    requireRole("Admin"),
    validateRequest(deleteVoucherInput),
    async (req, res) => {
      try {
        const id = parseInt(req.params.id);
        if (isNaN(id)) {
          return res.status(400).json({ message: "Invalid voucher ID" });
        }

        if (!req.session.currentCompanyId) {
          return sendNoCompanySelected(res);
        }

        // Get voucher and entries before deleting for balance sync
        const voucher = await storage.getVoucherById(id);
        if (!voucher || voucher.companyId !== req.session.currentCompanyId) {
          return res.status(404).json({ message: "Voucher not found" });
        }

        const blockedVoucherReason = voucherMutationBlockReason(voucher);
        if (blockedVoucherReason) {
          return res.status(403).json({ message: blockedVoucherReason });
        }

        const companyId = req.session.currentCompanyId;
        const occurredAt = new Date().toISOString();

        // Wrap balance sync and deletion in a transaction
        const mode = offlineDeleteMode(req, voucher);
        if ("refusal" in mode) return res.status(mode.refusal.status).json(mode.refusal.body);
        const { lanCapture, pcEntry, isSale, offlinePayment } = mode;
        const correction = await db.transaction(async (tx) => {
          const closedSale = await closedSaleCorrectionTx(tx, {
            req,
            companyId,
            voucher,
            isSale,
            offline: lanCapture || pcEntry,
          });
          if (closedSale) return closedSale;
          const paymentBefore =
            (lanCapture || pcEntry) && offlinePayment ? await phase9PaymentSnapshotTx(tx, companyId, voucher.id) : null;
          await deleteVoucherTx(tx, {
            companyId,
            voucher,
            occurredAt,
            asOfDate: getClientDate(req),
            actor: { userId: req.session.userId, username: req.session.username },
            retirementActor: sessionRetirementActor(req),
          });
          await captureOfflineDeleteTx(tx, {
            req,
            companyId,
            voucher,
            lanCapture,
            pcEntry,
            isSale,
            offlinePayment,
            paymentBefore,
          });
        });

        if (correction) return res.status(correction.status).json(correction.body);

        // A deleted cash sale must leave the intercompany POS mirror for its date.
        // The rebuild is atomic and never throws; a failure is logged and leaves
        // the previous mirror in place for a later recalculation.
        if (voucher.voucherType === "Sales" && !voucher.optional) {
          await recalculateIntercompanyForDate(companyId, voucher.voucherDate);
        }

        notifyErpCommitted(
          "ERP_VOUCHER_DELETED",
          companyId,
          "voucher",
          voucher.id,
          req.session.userId,
          voucher.voucherNumber,
          "ERP voucher deleted"
        );
        res.json({ message: "Voucher deleted successfully" });
      } catch (error: unknown) {
        if (sendDeleteCorrectionRefusal(res, error)) return;
        res.status(errorStatus(error)).json({ message: getErrorMessage(error) });
      }
    }
  );
}
