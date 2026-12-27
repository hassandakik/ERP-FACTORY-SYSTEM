// Extracted from ./write.ts to keep that module under the source-size cap.
import type { Express } from "express";
import { errorStatus, getErrorMessage } from "../../lib/httpHandlers";
import { db } from "../../db";
import { masterDataDbErrorResponse } from "../../lib/masterDataDbError";
import { requireAuth, requireNonPOS, requireRole } from "../../auth";

import { validateRequest } from "../../lib/validateRequest";
import { bulkAssignParentInput, createLedgerAccountInput } from "./registerLedgerAccountWriteRoutesSchemas";
import { insertLedgerAccountSchema } from "@shared/schema";

import { ledgerParentErrorResponse } from "./ledgerParentErrorResponse";
import { registerLedgerAccountUpdateRoutes } from "./registerLedgerAccountUpdateRoutes";
import { createLedgerAccountTx, LedgerAccountCreateRefusal } from "./ledgerAccountCreate";
import { capturePcLedgerAccountCreateTx } from "./ledgerAccountPcCapture";
import { getSessionUserId } from "../../lib/requestContext";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import { assignParentToLedgerAccounts } from "../../services/ledger/assignParentToLedgerAccounts";

export function registerLedgerAccountWriteRoutes(app: Express) {
  app.post(
    "/api/ledger-accounts",
    requireAuth,
    requireNonPOS,
    validateRequest(createLedgerAccountInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) {
          return sendNoCompanySelected(res);
        }
        const parsed = insertLedgerAccountSchema.parse(req.body);
        if (parsed.companyId !== companyId) {
          return res.status(403).json({
            message: "Access denied: Ledger account belongs to a different company",
          });
        }

        const actor = { userId: getSessionUserId(req), username: req.session.username || "unknown" };
        const account = await db.transaction(async (tx) => {
          const created = await createLedgerAccountTx(tx, parsed, actor);
          // On a PC in entry mode the account is recorded for the cloud, where it
          // is held for review (Phase C4); elsewhere this does nothing.
          await capturePcLedgerAccountCreateTx(tx, created, actor);
          return created;
        });
        res.status(201).json(account);
      } catch (error: unknown) {
        if (error instanceof LedgerAccountCreateRefusal) return res.status(error.status).json(error.body);
        const parentRefused = ledgerParentErrorResponse(error);
        if (parentRefused) return res.status(parentRefused.status).json(parentRefused.body);
        const dbError = masterDataDbErrorResponse(error, "ledger-account", req.session.currentCompanyId);
        if (dbError) return res.status(dbError.status).json(dbError.body);
        res.status(errorStatus(error, 400)).json({ message: getErrorMessage(error) });
      }
    }
  );

  registerLedgerAccountUpdateRoutes(app);

  // Bulk-assign parentId to multiple ledger accounts. Phase 19 (B), C5: Admin
  // or Owner, every account of this company, one transaction with each
  // account's audit row; the tree guard refuses a parent of another company or
  // class, a deleted parent and a cycle (nothing is changed then).
  app.patch(
    "/api/ledger-accounts/bulk-assign-parent",
    requireAuth,
    requireNonPOS,
    requireRole("Admin", "Owner"),
    validateRequest(bulkAssignParentInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) {
          return sendNoCompanySelected(res);
        }
        const { accountIds, parentId } = req.body ?? {};
        if (!Array.isArray(accountIds) || accountIds.length === 0) {
          return res.status(400).json({ message: "accountIds must be a non-empty array" });
        }
        const ids = [...new Set(accountIds.map(Number))];
        if (ids.some((id) => !Number.isSafeInteger(id) || id <= 0)) {
          return res.status(400).json({ message: "accountIds must be a non-empty array" });
        }
        const newParentId = parentId === null || parentId === undefined || parentId === "" ? null : Number(parentId);
        if (newParentId !== null && (!Number.isSafeInteger(newParentId) || newParentId <= 0)) {
          return res.status(400).json({ message: `Parent account ${parentId} not found` });
        }
        const results = await assignParentToLedgerAccounts({
          ids,
          companyId,
          newParentId,
          userId: getSessionUserId(req),
          sessionUsername: req.session.username,
        });
        res.json(results);
      } catch (error: unknown) {
        const parentRefused = ledgerParentErrorResponse(error);
        if (parentRefused) return res.status(parentRefused.status).json(parentRefused.body);
        res.status(errorStatus(error, 400)).json({ message: getErrorMessage(error) });
      }
    }
  );
}
