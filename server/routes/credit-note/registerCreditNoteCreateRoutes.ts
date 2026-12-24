// Extracted from ./creditNoteRoutes.ts to keep that module under the source-size cap.
import type { Express } from "express";
import { notifyErpCommitted } from "../../lib/erpLifecycleNotifications";
import { getErrorMessage, HttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";

import { db } from "../../db";
import { PosZmwRateError } from "../../services/pos/posZmwRatePolicy";
import { requireAuth, requireNonPOS } from "../../auth";
import { createCreditNoteTx } from "../../services/inventory/credit-note-create/creditNoteCreate";
import { capturePcCreditNoteCreateTx } from "../../services/inventory/creditNotePcCapture";
import { validateRequest } from "../../lib/validateRequest";
import { createCreditNoteInput } from "./creditNoteRouteSchemas";
import { getSessionUserId } from "../../lib/requestContext";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

export function registerCreditNoteCreateRoutes(app: Express) {
  app.post(
    "/api/credit-notes",
    requireAuth,
    requireNonPOS,
    validateRequest(createCreditNoteInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        const actor = { userId: getSessionUserId(req), username: req.session.username || "unknown" };
        const noteType = req.body?.noteType;
        const voucher = await db.transaction(async (tx) => {
          const created = await createCreditNoteTx(tx, companyId, req.body, actor);
          // On a PC in entry mode the note is recorded for the cloud in the same
          // transaction (Phase D4); elsewhere this does nothing.
          await capturePcCreditNoteCreateTx(tx, created, req.body, actor);
          return created;
        });

        notifyErpCommitted(
          "ERP_CREDIT_NOTE_CREATED",
          companyId,
          "voucher",
          voucher.id,
          req.session.userId,
          voucher.voucherNumber,
          "ERP credit/debit note created"
        );
        res.json({
          success: true,
          voucherId: voucher.id,
          voucherNumber: voucher.voucherNumber,
          message: `${noteType} created successfully`,
        });
      } catch (error: unknown) {
        if (error instanceof PosZmwRateError) {
          return res.status(error.statusCode).json({ code: error.code, message: error.message });
        }
        logger.error("Credit/Debit note error:", { error });
        res.status(error instanceof HttpError ? error.statusCode : 500).json({ message: getErrorMessage(error) });
      }
    }
  );
}
