// Extracted from ./creditNoteRoutes.ts to keep that module under the source-size cap.
import type { Express } from "express";
import { notifyErpCommitted } from "../../lib/erpLifecycleNotifications";
import { getErrorMessage, HttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";

import { db } from "../../db";
import { PosZmwRateError } from "../../services/pos/posZmwRatePolicy";
import { requireAuth, requireNonPOS } from "../../auth";
import { CreditNoteRefusal, updateCreditNoteTx } from "../../services/inventory/credit-note-update/creditNoteUpdate";
import { capturePcCreditNoteEditTx, pcCreditNoteEditSnapshotTx } from "../../services/inventory/creditNotePcCapture";
import { validateRequest } from "../../lib/validateRequest";
import { updateCreditNoteInput } from "./creditNoteRouteSchemas";

import { expectedVoucherVersion } from "../../services/accounting/voucher/voucherEditVersion";
import { sendVoucherCorrectionRefusal } from "../../services/accounting/voucherCorrection";
import { getSessionUserId } from "../../lib/requestContext";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

export function registerCreditNoteUpdateRoutes(app: Express) {
  app.patch(
    "/api/credit-notes/:id",
    requireAuth,
    requireNonPOS,
    validateRequest(updateCreditNoteInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);

        const voucherId = parseInt(req.params.id);
        if (isNaN(voucherId)) return res.status(400).json({ message: "Invalid credit note ID" });

        const actor = { userId: getSessionUserId(req), username: req.session.username || "unknown" };
        const noteType = await db.transaction(async (tx) => {
          // A PC in entry mode records the edit for the cloud (Phase D4b).
          const beforeSha256 = await pcCreditNoteEditSnapshotTx(tx, companyId, voucherId);
          const edited = await updateCreditNoteTx(tx, companyId, voucherId, req.body, {
            actor,
            versionCheck: {
              expectedVersion: expectedVoucherVersion(req.body),
              route: "PATCH /api/credit-notes/:id",
            },
          });
          await capturePcCreditNoteEditTx(tx, { companyId, voucherId, beforeSha256, input: req.body, actor });
          return edited;
        });

        notifyErpCommitted(
          "ERP_CREDIT_NOTE_UPDATED",
          companyId,
          "voucher",
          voucherId,
          req.session.userId,
          String(noteType),
          "ERP credit/debit note updated"
        );
        res.json({ success: true, voucherId, message: `${noteType} updated successfully` });
      } catch (error: unknown) {
        if (error instanceof CreditNoteRefusal) return res.status(error.status).json(error.body);
        if (error instanceof PosZmwRateError) {
          return res.status(error.statusCode).json({ code: error.code, message: error.message });
        }
        logger.error("Update credit note error:", { error });
        if (sendVoucherCorrectionRefusal(res, error)) return;
        res.status(error instanceof HttpError ? error.statusCode : 500).json({ message: getErrorMessage(error) });
      }
    }
  );
}
