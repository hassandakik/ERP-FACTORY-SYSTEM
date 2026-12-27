/**
 * ledgerRoutesLegacy: LedgerAccountDelete endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { z } from "zod";
import { getErrorMessage, sendHttpError } from "../../lib/httpHandlers";
import { emptyBody, emptyQuery, stringIdParams, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { db } from "../../db";
import { storage } from "../../storage";
import { requireAuth, requireRole, requireNonPOS } from "../../auth";

import { toMoney } from "../../lib/money";
import { ledgerAccounts, voucherEntries } from "@shared/schema";
import { eq, and, inArray, isNull } from "drizzle-orm";
import { isSystemResolvedAccountCode } from "../../services/accounting/system-accounts/systemAccounts";
import { ledgerParentErrorResponse } from "./write";
import { getSessionUserId } from "../../lib/requestContext";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import { deleteLedgerAccounts } from "../../services/ledger/deleteLedgerAccounts";
import { deleteLedgerAccount } from "../../services/ledger/deleteLedgerAccount";

// Phase 19 (B), C6: the accounts the system resolves by code are never deleted
// (the close would lose its retained-earnings account, postings their control
// accounts).
export const SYSTEM_ACCOUNT_DELETE_REFUSED_CODE = "SYSTEM_ACCOUNT_DELETE_REFUSED" as const;
export const SYSTEM_ACCOUNT_DELETE_REFUSED_MESSAGE = "This is a system account: it cannot be deleted.";

// The handlers parse ids with parseInt and keep their own "Invalid account ID" / "No accounts provided".
const deleteLedgerAccountInput = {
  params: stringIdParams,
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;
const bulkDeleteLedgerAccountsInput = {
  query: emptyQuery,
  body: z.strictObject({ accountIds: z.array(z.union([z.number(), z.string()])).optional() }),
} satisfies RequestSchemas;

export function registerLedgerAccountDeleteRoutes(app: Express) {
  // Phase 19 (B), C6: Admin or Owner (it was any non-POS user).
  app.delete(
    "/api/ledger-accounts/:id",
    requireAuth,
    requireNonPOS,
    requireRole("Admin", "Owner"),
    validateRequest(deleteLedgerAccountInput),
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

        // Verify account exists and belongs to current company
        const existingAccount = await storage.getLedgerAccountById(accountId);
        if (!existingAccount) {
          return res.status(404).json({ message: "Account not found" });
        }
        if (existingAccount.companyId !== companyId) {
          return res.status(403).json({
            message: "Access denied: Account belongs to a different company",
          });
        }

        if (isSystemResolvedAccountCode(existingAccount.code)) {
          return res
            .status(409)
            .json({ message: SYSTEM_ACCOUNT_DELETE_REFUSED_MESSAGE, code: SYSTEM_ACCOUNT_DELETE_REFUSED_CODE });
        }

        // Check if account is used in any voucher entries (scoped to this company)
        const entries = await storage.getVoucherEntriesByLedger(accountId, undefined, undefined, companyId);
        if (entries && entries.length > 0) {
          return res.status(400).json({
            message:
              "Cannot delete ledger account: It has been used in transactions. Please remove all related transactions first.",
          });
        }

        // Check if account is a parent to other accounts
        const allAccounts = await storage.getAllLedgerAccounts(companyId);
        const hasChildren = allAccounts.some((acc) => acc.parentId === accountId);
        if (hasChildren) {
          return res.status(400).json({
            message:
              "Cannot delete ledger account: It is a parent account. Please remove or reassign child accounts first.",
          });
        }

        // Wave 16 (B): retired and audited in one transaction (the delete guard
        // refuses an account that still has a balance).
        await deleteLedgerAccount({
          accountId,
          companyId,
          existingAccount,
          userId: getSessionUserId(req),
          sessionUsername: req.session.username,
        });
        res.json({ message: "Ledger account deleted successfully" });
      } catch (error: unknown) {
        const parentRefused = ledgerParentErrorResponse(error);
        if (parentRefused) return res.status(parentRefused.status).json(parentRefused.body);
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );

  // Bulk-delete empty ledger accounts
  app.post(
    "/api/ledger-accounts/bulk-delete",
    requireAuth,
    requireRole("Admin"),
    requireNonPOS,
    validateRequest(bulkDeleteLedgerAccountsInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        const { accountIds } = req.body;
        const hasAccountsProvided = () => !accountIds || !Array.isArray(accountIds) || accountIds.length === 0;
        if (hasAccountsProvided()) {
          return res.status(400).json({ message: "No accounts provided" });
        }

        const allAccounts = await db
          .select()
          .from(ledgerAccounts)
          .where(and(eq(ledgerAccounts.companyId, companyId), isNull(ledgerAccounts.deletedAt)));
        const accountMap = new Map(allAccounts.map((a) => [a.id, a]));
        const allAccountIds = allAccounts.map((a) => a.id);

        // Get IDs that have entries
        const usedRows =
          allAccountIds.length > 0
            ? await db
                .selectDistinct({ accountId: voucherEntries.ledgerAccountId })
                .from(voucherEntries)
                .where(inArray(voucherEntries.ledgerAccountId, allAccountIds))
            : [];
        const usedIds = new Set(usedRows.map((r) => r.accountId));
        const parentIds = new Set(allAccounts.filter((a) => a.parentId !== null).map((a) => a.parentId as number));

        const deleted: number[] = [];
        const skipped: { id: number; reason: string }[] = [];

        for (const rawId of accountIds) {
          const id = parseInt(rawId);
          const account = accountMap.get(id);
          if (!account) {
            skipped.push({ id, reason: "Not found or wrong company" });
            continue;
          }
          if (isSystemResolvedAccountCode(account.code)) {
            skipped.push({ id, reason: "System account" });
            continue;
          }
          if (usedIds.has(id)) {
            skipped.push({ id, reason: "Has voucher entries" });
            continue;
          }
          if (parentIds.has(id)) {
            skipped.push({ id, reason: "Is a parent account" });
            continue;
          }
          if (!toMoney(account.openingBalance).isZero()) {
            skipped.push({ id, reason: "Has opening balance" });
            continue;
          }
          // Wave 16 (B): each retirement is audited in its own transaction.
          await deleteLedgerAccounts({
            id,
            companyId,
            account,
            userId: getSessionUserId(req),
            sessionUsername: req.session.username,
          });
          deleted.push(id);
        }

        res.json({ deleted: deleted.length, skipped: skipped.length, skippedDetails: skipped });
      } catch (error: unknown) {
        sendHttpError(res, error);
      }
    }
  );
}
