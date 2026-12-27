import { replacePaymentPostingTx } from "../../services/vouchers/replacePaymentPostingTx";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import type { Express, NextFunction, Request, Response } from "express";
import { and, eq, sql } from "drizzle-orm";
import { vouchers } from "@shared/schema";
import { requireAuth, requireNonPOS } from "../../auth";
import { db } from "../../db";
import { getErrorMessage, errorStatus } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { notifyErpCommitted } from "../../lib/erpLifecycleNotifications";
import { voucherMutationBlockReason } from "../../lib/migratedVoucherGuard";
import {
  intercompanyTransferOfVoucher,
  sendIntercompanyTransferLegRefusal,
} from "../../services/accounting/intercompanyTransferLegGuard";
import { storage } from "../../storage";
import { PostingValidationError } from "../../services/accounting/centralPostingEngine";
import { paymentReceiptWhatsAppPrompt } from "./paymentReceiptWhatsAppPrompt";
import { offlineEdgeText } from "../../i18n/offlineEdgeMessages";
import { recordVoucherEditAuditTx, sendVoucherCorrectionRefusal } from "../../services/accounting/voucherCorrection";
import { sendPropertiesCutoverRefusal } from "../../services/accounting/voucherCorrectionHelpers";
import {
  isActivePaymentReceiptType,
  postingDependencies,
  updateIntercompanyPaymentReceiptAccounts,
  type CentralPaymentReceiptBody,
} from "../../services/vouchers/buildLegacyPaymentReceiptEditTarget";
import { phase9PaymentFollowUpCaptureActive } from "../../edge/paymentOutbox";
import { sendClosedPeriodCorrection } from "./closedPeriodCorrectionResponse";
import {
  buildPaymentReceiptEditRequest,
  correctClosedPaymentReceiptTx,
  assertPaymentReceiptEditableTx,
} from "../../services/vouchers/buildPaymentReceiptEditRequest";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
export { buildLegacyPaymentReceiptEditTarget } from "../../services/vouchers/buildLegacyPaymentReceiptEditTarget";

/** Only active Payment/Receipt -> active Payment/Receipt edits are served here; the rest stay on the legacy route. */
function isCentralPaymentReceiptEdit(
  existing: { voucherType: string; optional: boolean | null },
  body: CentralPaymentReceiptBody
): body is CentralPaymentReceiptBody & { voucherType: "Payment" | "Receipt" } {
  return !(
    !isActivePaymentReceiptType(existing.voucherType) ||
    existing.optional ||
    body.optional === true ||
    !isActivePaymentReceiptType(body.voucherType)
  );
}

async function updateActivePaymentReceipt(req: Request, res: Response, next: NextFunction): Promise<void> {
  const startedAt = Date.now();
  const voucherId = Number(req.params.id);
  const companyId = req.session.currentCompanyId;
  const userId = req.session.userId;

  if (!Number.isInteger(voucherId) || voucherId <= 0) {
    res.status(400).json({ message: "Invalid voucher ID" });
    return;
  }
  if (!companyId) {
    sendNoCompanySelected(res);
    return;
  }

  try {
    const existing = await storage.getVoucherById(voucherId);
    if (!existing) {
      res.status(404).json({ message: "Voucher not found" });
      return;
    }
    if (existing.companyId !== companyId) {
      res.status(403).json({ message: "Access denied: Voucher belongs to a different company" });
      return;
    }
    const blockedVoucherReason = voucherMutationBlockReason(existing);
    if (blockedVoucherReason) {
      res.status(403).json({ message: blockedVoucherReason });
      return;
    }

    const body = req.body as CentralPaymentReceiptBody;
    const linkedTransfer = await intercompanyTransferOfVoucher(voucherId);
    // Factory LAN server (plan batch 4): the edit route that records the change
    // for the cloud serves it; an intercompany transfer leg stays online-only.
    // A PC in entry mode is served the same way: its recording route captures the change.
    if (phase9PaymentFollowUpCaptureActive()) {
      const handleLinkedTransfer = () => {
        if (linkedTransfer) {
          res.status(409).json({
            code: "EDGE_PAYMENT_INTERCOMPANY_ONLINE_ONLY",
            message: offlineEdgeText("paymentIntercompanyOnlineOnly", req.headers["accept-language"]),
          });
          return;
        }
        next();
        return;
      };
      return handleLinkedTransfer();
    }
    if (linkedTransfer) {
      // Only a same-amount, same-date ledger-account correction is permitted
      // for a linked transfer. Every other generic mutation remains a 409.
      const corrected = await updateIntercompanyPaymentReceiptAccounts({
        voucherId,
        companyId,
        userId,
        username: req.session.username,
        body,
      });
      notifyErpCommitted(
        "ERP_VOUCHER_UPDATED",
        companyId,
        "voucher",
        voucherId,
        userId,
        existing.voucherNumber,
        "ERP payment/receipt updated"
      );
      res.json(corrected);
      return;
    }
    // Keep optional transitions and all non-Payment/Receipt edits on the legacy route.
    if (!isCentralPaymentReceiptEdit(existing, body)) {
      next();
      return;
    }

    if (paymentEntryDate(body)) {
      res.status(400).json({ message: "Missing required fields" });
      return;
    }

    const liveAccess = await getActiveCompanyPermissionContext(req);
    const result = await db.transaction(async (tx) => {
      await tx.execute(sql`
        SELECT id FROM vouchers
        WHERE id = ${voucherId} AND company_id = ${companyId}
        FOR UPDATE
      `);

      const [lockedVoucher] = await tx
        .select()
        .from(vouchers)
        .where(and(eq(vouchers.id, voucherId), eq(vouchers.companyId, companyId)))
        .limit(1);

      if (!lockedVoucher || lockedVoucher.deletedAt) {
        throw new Error("Voucher not found or already deleted");
      }
      if (!isActivePaymentReceiptType(lockedVoucher.voucherType) || lockedVoucher.optional) {
        throw new Error("Payment/Receipt compatibility state changed during update");
      }
      // Phase 22 A (correction policy): open period only (409
      // VOUCHER_CLOSED_PERIOD_REVERSE_INSTEAD otherwise); a reversed voucher is not edited.

      const built = await buildPaymentReceiptEditRequest({
        req,
        companyId,
        voucherId,
        voucherNumber: lockedVoucher.voucherNumber,
        body,
      });

      const correction = await correctClosedPaymentReceiptTx(tx, {
        req,
        companyId,
        voucherId,
        liveAccess,
        built,
        body,
      });
      if (correction) return correction;
      const editContext = await assertPaymentReceiptEditableTx(tx, { companyId, voucherId, body });
      await postingDependencies.ownership.validateVoucherOwnership({
        tx,
        companyId,
        voucher: built.request.voucher,
        entries: built.request.entries,
      });

      const updatedVoucher = await replacePaymentPostingTx(tx, lockedVoucher, body, built);

      // Wave 16 (B) / phase 22 A: the edit replaces the voucher's lines (delete
      // and re-insert, the legacy edit contract). The full header and every line
      // before and after are audited in this transaction, so a failed audit
      // rolls the edit back.
      const audited = await recordVoucherEditAuditTx(tx, {
        voucherId,
        before: editContext.before,
        actor: { userId: userId ?? null, username: req.session.username || "unknown", companyId },
        reason: `${body.voucherType} voucher update`,
      });
      const createdEntries = audited.entries;

      return {
        voucher: updatedVoucher,
        entries: createdEntries,
      };
    });

    if (sendClosedPeriodCorrection(res, result)) return;
    const whatsapp = await paymentReceiptWhatsAppPrompt(companyId, voucherId, body, body.voucherType, "update");

    logger.info("central Payment/Receipt update succeeded", {
      module: "vouchers",
      action: "updatePaymentReceiptCentral",
      userId,
      companyId,
      voucherId,
      durationMs: Date.now() - startedAt,
    });

    notifyErpCommitted(
      "ERP_VOUCHER_UPDATED",
      companyId,
      "voucher",
      voucherId,
      userId,
      result.voucher.voucherNumber,
      "ERP payment/receipt updated"
    );
    res.json({ voucher: result.voucher, entries: result.entries, whatsapp });
  } catch (error: unknown) {
    logger.error("central Payment/Receipt update failed", {
      module: "vouchers",
      action: "updatePaymentReceiptCentral",
      userId,
      companyId,
      voucherId,
      durationMs: Date.now() - startedAt,
      error,
    });
    const sendIntercompanyPayment = () => {
      if (sendIntercompanyTransferLegRefusal(res, error)) return { value: undefined };
      if (sendVoucherCorrectionRefusal(res, error)) return { value: undefined };
      if (sendPropertiesCutoverRefusal(res, error)) return { value: undefined };
      if (error instanceof PostingValidationError) {
        res.status(400).json({ message: error.message, code: error.code });
        return { value: undefined };
      }
      return null;
    };
    const sendIntercompanyPaymentResult = sendIntercompanyPayment();
    if (sendIntercompanyPaymentResult) return sendIntercompanyPaymentResult.value;
    res.status(errorStatus(error)).json({ message: getErrorMessage(error) });
  }
}

export function registerCentralPaymentReceiptLifecycleRoutes(app: Express): void {
  app.patch(
    "/api/vouchers/:id/payment-receipt",
    requireAuth,
    requireNonPOS,
    (req, res, next) => void updateActivePaymentReceipt(req, res, next)
  );
}

function paymentEntryDate(body: CentralPaymentReceiptBody) {
  return !body.voucherDate || !body.paymentAccountId || !Array.isArray(body.entries) || body.entries.length === 0;
}
