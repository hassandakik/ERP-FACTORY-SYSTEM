// Extracted from ./registerLedgerAccountWriteRoutes.ts
import type { Express } from "express";
import { errorStatus, getErrorMessage } from "../../lib/httpHandlers";
import { db } from "../../db";
import { requireAuth, requireNonPOS } from "../../auth";
import { validateRequest } from "../../lib/validateRequest";
import { updateLedgerAccountInput } from "./registerLedgerAccountWriteRoutesSchemas";
import { accountHistoryErrorResponse, requestRole } from "../../services/accounting/account/accountHistoryPolicy";
import { ledgerParentErrorResponse } from "./ledgerParentErrorResponse";
import { LedgerAccountUpdateRefusal, updateLedgerAccountTx } from "./ledgerAccountUpdate";
import { capturePcLedgerAccountUpdateTx, pcLedgerAccountBeforeTx } from "./ledgerAccountPcCapture";
import { getSessionUserId } from "../../lib/requestContext";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

export function registerLedgerAccountUpdateRoutes(app: Express) {
  app.put(
    "/api/ledger-accounts/:id",
    requireAuth,
    requireNonPOS,
    validateRequest(updateLedgerAccountInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) {
          return sendNoCompanySelected(res);
        }

        const accountId = parseInt(req.params.id);
        if (isNaN(accountId)) {
          return res.status(400).json({ message: "Invalid account ID" });
        }

        const actor = { userId: getSessionUserId(req), username: req.session.username || "unknown" };
        const updatedAccount = await db.transaction(async (tx) => {
          const edit = { companyId, accountId, input: req.body, role: requestRole(req), actor };
          // A PC in entry mode records the change for the cloud in this transaction (Phase D5).
          const before = await pcLedgerAccountBeforeTx(tx, companyId, accountId);
          const updated = await updateLedgerAccountTx(tx, edit);
          await capturePcLedgerAccountUpdateTx(tx, before, updated, actor);
          return updated;
        });

        res.json(updatedAccount);
      } catch (error: unknown) {
        if (error instanceof LedgerAccountUpdateRefusal) return res.status(error.status).json(error.body);
        const refused = accountHistoryErrorResponse(error);
        if (refused) return res.status(refused.status).json(refused.body);
        const parentRefused = ledgerParentErrorResponse(error);
        if (parentRefused) return res.status(parentRefused.status).json(parentRefused.body);
        res.status(errorStatus(error, 400)).json({ message: getErrorMessage(error) });
      }
    }
  );
}
