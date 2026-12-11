import { correctClosedManagementLedgerTx } from "../../services/accounting/closedManagementLedgerCorrection";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import { computePaymentReceiptVoucherTotals } from "../../services/accounting/payment-receipt-voucher-posting/computePaymentReceiptVoucherTotals";
import { buildPaymentReceiptVoucherEntries } from "../../services/accounting/payment-receipt-voucher-posting/buildPaymentReceiptVoucherEntries";
import { companyClosedThroughTx } from "../../services/accounting/voucherCorrection";
import { dateOnly } from "../../services/accounting/voucherCorrectionHelpers";
import { pcLocalEntryMode } from "../../offline/pcLocal/pcCapture";
import type { Express } from "express";
import { getErrorMessage, errorStatus } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { db } from "../../db";
import { requireAuth, requireNonPOS } from "../../auth";
import { sendVoucherCorrectionRefusal } from "../../services/accounting/voucherCorrection";
import { vouchers } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { checkVoucherWhatsAppPrompt } from "./voucherWhatsappPrompt";

import {
  capturePhase9PaymentEditTx,
  phase9PaymentFollowUpCaptureActive,
  paymentFollowUpActor,
  paymentReceiptEvidence,
  phase9PaymentSnapshotTx,
  phase9PaymentVoucherRefTx,
} from "../../edge/paymentOutbox";
import { assertPcLocalCaptured } from "../../offline/pcLocal/pcCapture";
import {
  applyPaymentReceiptEditTx,
  paymentReceiptEditPlan,
} from "../../services/accounting/payment-receipt/paymentReceiptVoucherEdit";
import { registerVoucherPaymentCreateRoutes } from "./registerVoucherPaymentCreateRoutes";
import { z } from "zod";
import { emptyQuery, stringParam, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { paymentReceiptBodyFields } from "./voucherWriteInputSchemas";
import { expectedVoucherVersion } from "../../services/accounting/voucher/voucherEditVersion";

const updatePaymentReceiptInput = {
  params: z.strictObject({ id: stringParam }),
  query: emptyQuery,
  body: z.strictObject({ ...paymentReceiptBodyFields, expectedVersion: z.string().optional() }),
} satisfies RequestSchemas;

/**
 * After saving a journal voucher, if it has a customer entry + a ledger account entry,
 * look for order charges linked to that ledger account for that customer.
 * If exactly one charge is found, update its amount and recalculate the order totals.
 */

export function registerVoucherPaymentRoutes(app: Express) {
  registerVoucherPaymentCreateRoutes(app);

  // Update Payment or Receipt voucher with all entries in one batch
  app.patch(
    "/api/vouchers/:id/payment-receipt",
    requireAuth,
    requireNonPOS,
    validateRequest(updatePaymentReceiptInput),
    async (req, res) => {
      try {
        const voucherId = parseInt(req.params.id);
        if (isNaN(voucherId)) {
          return res.status(400).json({ message: "Invalid voucher ID" });
        }

        if (!req.session.currentCompanyId) {
          return res.status(400).json({ message: "No company selected" });
        }

        const {
          voucherType, // "Payment" or "Receipt"
          voucherDate,
          paymentAccountType,
          paymentAccountId,
          entries,
          notes,
          optional,
          currency,
          exchangeRate,
          effectiveDate,
        } = req.body;

        // Validate required fields
        if (
          !voucherType ||
          !voucherDate ||
          !paymentAccountId ||
          !entries ||
          !Array.isArray(entries) ||
          entries.length === 0
        ) {
          return res.status(400).json({ message: "Missing required fields" });
        }

        if (voucherType !== "Payment" && voucherType !== "Receipt") {
          return res.status(400).json({ message: "voucherType must be 'Payment' or 'Receipt'" });
        }

        // Determine currency/rate for the PATCH (may preserve existing if not re-sent).
        const [priorVoucher] = await db
          .select()
          .from(vouchers)
          .where(and(eq(vouchers.id, voucherId), eq(vouchers.companyId, req.session.currentCompanyId!)))
          .limit(1);
        if (!priorVoucher) return res.status(404).json({ message: "Voucher not found" });
        const editBody = {
          voucherType,
          voucherDate,
          paymentAccountType,
          paymentAccountId,
          entries,
          notes,
          optional,
          currency,
          exchangeRate,
          effectiveDate,
        };
        const editPlan = paymentReceiptEditPlan(priorVoucher, editBody);
        if (!editPlan) return res.status(400).json({ message: "Invalid amount" });

        // Use database transaction for atomic operation (the edit itself: applyPaymentReceiptEditTx).
        const lanCapture = phase9PaymentFollowUpCaptureActive();
        const liveAccess = await getActiveCompanyPermissionContext(req);
        const result = await db.transaction(async (tx) => {
          const through = await companyClosedThroughTx(tx, liveAccess.companyId);
          if (
            !lanCapture &&
            !pcLocalEntryMode() &&
            through &&
            [priorVoucher.voucherDate, priorVoucher.effectiveDate].map(dateOnly).some((d) => d != null && d <= through)
          ) {
            const input = {
              ...editBody,
              companyId: liveAccess.companyId,
              currency: editPlan.currency,
              exchangeRate: editPlan.rate == null ? null : String(editPlan.rate),
              sourceId: "preview-only",
              actor: { userId: req.session.userId, username: req.session.username },
              reason: "Closed-period payment correction",
            };
            const plan = computePaymentReceiptVoucherTotals(input, tx);
            const built = await buildPaymentReceiptVoucherEntries(plan);
            const correction = await correctClosedManagementLedgerTx(tx, {
              companyId: liveAccess.companyId,
              voucherId,
              role: liveAccess.role,
              actor: { userId: liveAccess.userId, username: req.session.username || "unknown" },
              proposed: {
                voucher: {
                  companyId: liveAccess.companyId,
                  voucherType,
                  voucherDate,
                  effectiveDate: effectiveDate || null,
                  currency: editPlan.currency,
                  optional: optional ?? false,
                  totalAmount: editPlan.baseTotal.toFixed(6),
                  description: notes || null,
                },
                entries: built.voucherEntriesToCreate,
              },
              versionCheck: {
                expectedVersion: expectedVoucherVersion(req.body),
                route: "PATCH /api/vouchers/:id/payment-receipt",
              },
            });
            if (correction) return correction;
          }
          const before = lanCapture
            ? await phase9PaymentSnapshotTx(tx, req.session.currentCompanyId!, voucherId)
            : null;
          const edited = await applyPaymentReceiptEditTx(tx, {
            companyId: req.session.currentCompanyId!,
            voucherId,
            body: editBody,
            plan: editPlan,
            actor: { userId: req.session.userId, username: req.session.username },
            versionCheck: {
              expectedVersion: expectedVoucherVersion(req.body),
              route: "PATCH /api/vouchers/:id/payment-receipt",
            },
          });
          // On a PC, a voucher that was not a Payment / Receipt cannot be recorded: refuse (rolls back).
          assertPcLocalCaptured(Boolean(before));
          // Factory LAN server during an outage: record the edit, with the voucher as it stood, in this transaction.
          if (lanCapture && before) {
            await capturePhase9PaymentEditTx(tx, {
              ...paymentFollowUpActor(req),
              localVoucherId: voucherId,
              voucherRef: await phase9PaymentVoucherRefTx(tx, voucherId),
              beforeSha256: before,
              voucher: paymentReceiptEvidence({
                ...editBody,
                notes: editBody.notes || null,
                optional: editBody.optional ?? false,
                currency: editPlan.currency,
                exchangeRate: editPlan.rate === null ? null : String(editPlan.rate),
                effectiveDate: editBody.effectiveDate || null,
              }),
            });
          }
          return edited;
        });

        if ("closedPeriodCorrection" in result && result.closedPeriodCorrection)
          return res.json({ ...result, message: "Correction posted in the current period; original retained." });
        // WhatsApp rule check — prompt the frontend instead of auto-sending
        let waResultPatch: { prompt: boolean; accountId?: number; voucherDate?: string; month?: string } = {
          prompt: false,
        };
        try {
          waResultPatch = await checkVoucherWhatsAppPrompt({
            companyId: req.session.currentCompanyId!,
            preferred: { accountId: paymentAccountId, accountType: paymentAccountType },
            entries,
            voucherType: voucherType as "Payment" | "Receipt",
            voucherDate: voucherDate,
          });
        } catch (waErr: unknown) {
          logger.error("WhatsApp rule check error (non-fatal):", { error: waErr });
        }

        res.json({ voucher: result.voucher, entries: result.entries, whatsapp: waResultPatch });
      } catch (error: unknown) {
        if (sendVoucherCorrectionRefusal(res, error)) return;
        logger.error("Error updating payment/receipt voucher:", { error: error });
        res.status(errorStatus(error)).json({ message: getErrorMessage(error) });
      }
    }
  );

  // Create Journal voucher with all entries in one batch
}
