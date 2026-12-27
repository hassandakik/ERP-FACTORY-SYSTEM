import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { assertStoredPairedCashOwnershipTx } from "../../services/retail/sackPairedCashPostingGuard";
/**
 * voucherEntryRoutes: VoucherEntryWrite endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { getErrorMessage, errorStatus } from "../../lib/httpHandlers";
import { db, type DbTransaction } from "../../db";
import { storage } from "../../storage";
import { requireAuth } from "../../auth";
import { z } from "zod";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { optionalNumeric, replacementEntryFields } from "../vouchers/voucherWriteInputSchemas";
import { voucherMutationBlockReason } from "../../lib/migratedVoucherGuard";
import { autoReallocateLoansAccounts } from "../../lib/transporterAllocation";
import { voucherEntries } from "@shared/schema";
import { eq } from "drizzle-orm";
import {
  assertReplacementEntryAmounts,
  assertValidReplacementEntries,
  linkCustomerLedgerTargets,
  replacementErrorStatus,
  storedEntriesAsAmountInput,
} from "../../services/accounting/voucher/voucherEntryReplacement";
import { syncStockAdjustmentInventoryTx } from "../../services/accounting/perpetualInventory/stockAdjustments";
import { stockVoucherTypeRefusal } from "../../services/accounting/stockVoucherTypes";
import { logAudit } from "../helpers/_helpers";
import { assertVoucherEditableTx, sendVoucherCorrectionRefusal } from "../../services/accounting/voucherCorrection";
import { assertPostingLedgerLeavesTx } from "../../services/accounting/postableLedgerAccountPolicy";
import { getSessionUserId } from "../../lib/requestContext";
import { insertVoucherEntriesReturningTx } from "../../services/accounting/voucher-entry-writes/voucherEntryWrites";

/**
 * After a single-line write, the voucher's stored lines must still satisfy the
 * rules for its type and state (an active balanced voucher must balance).
 */
async function assertEditedVoucherPostingTx(
  tx: DbTransaction,
  voucher: { id: number; companyId: number; voucherType: string; optional: boolean }
): Promise<void> {
  const lines = await tx.select().from(voucherEntries).where(eq(voucherEntries.voucherId, voucher.id));
  assertReplacementEntryAmounts(voucher.voucherType, voucher.optional, storedEntriesAsAmountInput(lines));
  await assertStoredPairedCashOwnershipTx(tx, voucher.companyId, voucher.id);
}

/** The fields of a line an audit row records. */
function lineAuditSnapshot(line: typeof voucherEntries.$inferSelect | undefined) {
  if (!line) return null;
  return {
    entryId: line.id,
    ledgerAccountId: line.ledgerAccountId,
    bankAccountId: line.bankAccountId,
    fixedAssetId: line.fixedAssetId,
    supplierId: line.supplierId,
    employeeId: line.employeeId,
    customerId: line.customerId,
    factorySupplierId: line.factorySupplierId,
    debitAmount: line.debitAmount,
    creditAmount: line.creditAmount,
    narration: line.narration,
  };
}

// One line: the voucher plus the replacement-line fields the handler reads.
const createVoucherEntryInput = {
  query: emptyQuery,
  body: z.strictObject({ voucherId: optionalNumeric, ...replacementEntryFields }),
} satisfies RequestSchemas;

// The role check for adding a line, as a 403 message (null when allowed).
function entryCreatePermissionRefusal(userRole: string, voucherDateValue: string | Date): string | null {
  // Admin and Owner can create entries for all vouchers
  if (hasRolePermission(userRole, "company.privileged")) return null;
  // Other roles cannot create entries
  if (!hasRolePermission(userRole, "company.manager")) return "Insufficient permissions to create voucher entries";
  // Manager can only create entries for today's vouchers
  const voucherDate = new Date(voucherDateValue);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  voucherDate.setHours(0, 0, 0, 0);
  return voucherDate.getTime() !== today.getTime() ? "Managers can only create entries for today's vouchers" : null;
}

export function registerVoucherEntryWriteRoutes(app: Express) {
  // Create a new voucher entry
  app.post("/api/voucher-entries", requireAuth, validateRequest(createVoucherEntryInput), async (req, res) => {
    try {
      // Verify the voucher exists and belongs to current company
      if (!req.body.voucherId) {
        return res.status(400).json({ message: "Voucher ID is required" });
      }

      const voucher = await storage.getVoucherById(req.body.voucherId);
      if (!voucher) {
        return res.status(404).json({ message: "Voucher not found" });
      }

      // Verify voucher belongs to current company
      if (voucher.companyId !== req.session.currentCompanyId) {
        return res.status(403).json({
          message: "Access denied: Voucher belongs to a different company",
        });
      }

      const blockedVoucherReason = voucherMutationBlockReason(voucher);
      if (blockedVoucherReason) {
        return res.status(403).json({ message: blockedVoucherReason });
      }
      // Wave 12: a stock adjustment voucher's lines are written only by the stock adjustment writers.
      const stockTypeRefusal = stockVoucherTypeRefusal(voucher.voucherType);
      if (stockTypeRefusal) return res.status(stockTypeRefusal.status).json(stockTypeRefusal.body);

      // Check permissions based on role (same logic as voucher edit)
      const userRole = req.session.currentRole;
      if (!userRole) {
        return res.status(403).json({ message: "User role not found" });
      }

      const permissionRefusal = entryCreatePermissionRefusal(userRole, voucher.voucherDate);
      if (permissionRefusal) return res.status(403).json({ message: permissionRefusal });

      // The line is written and the voucher re-validated in one transaction: a
      // single added line must post to exactly one account and must not leave an
      // active balanced voucher out of balance (it used to insert req.body as is).
      let entry: typeof voucherEntries.$inferSelect;
      try {
        const [target] = assertValidReplacementEntries(voucher.voucherType, true, [req.body]);
        entry = await db.transaction(async (tx) => {
          // Phase 22 (B), G4: open period only (409 otherwise); audited below.
          await assertVoucherEditableTx(tx, voucher.id, { companyId: voucher.companyId });
          const [linked] = await linkCustomerLedgerTargets(tx, voucher.companyId, [target]);
          await assertPostingLedgerLeavesTx(
            tx,
            voucher.companyId,
            linked.ledgerAccountId == null ? [] : [Number(linked.ledgerAccountId)]
          );
          const [created] = await insertVoucherEntriesReturningTx(tx, {
            voucherId: voucher.id,
            ...linked,
            debitAmount: String(req.body.debitAmount || "0"),
            creditAmount: String(req.body.creditAmount || "0"),
            narration: typeof req.body.narration === "string" ? req.body.narration : null,
          });
          // Perpetual inventory (wave 8.3): a stock adjustment voucher carries its inventory line.
          await syncStockAdjustmentInventoryTx(tx, voucher.companyId, voucher.id);
          await assertEditedVoucherPostingTx(tx, voucher);
          // Wave 16 (B): audited in the writing transaction.
          await logAudit(
            {
              userId: getSessionUserId(req),
              username: req.session.username || "unknown",
              companyId: voucher.companyId,
              action: "update",
              tableName: "vouchers",
              recordId: voucher.id,
              recordIdentifier: voucher.voucherNumber,
              changes: { entryAdded: { new: lineAuditSnapshot(created) } },
            },
            tx
          );
          return created;
        });
      } catch (validationError: unknown) {
        const status = replacementErrorStatus(validationError);
        if (status) return res.status(status).json({ message: getErrorMessage(validationError) });
        throw validationError;
      }

      // Fire-and-forget: auto-rerun FIFO allocation if a Loans account was touched
      if (entry.ledgerAccountId && req.session.currentCompanyId) {
        autoReallocateLoansAccounts(req.session.currentCompanyId, [entry.ledgerAccountId]).catch(() => {
          // Fire-and-forget FIFO re-allocation; the entry is already saved and allocation re-runs on the next posting.
        });
      }

      res.json(entry);
    } catch (error: unknown) {
      if (sendVoucherCorrectionRefusal(res, error)) return;
      res.status(errorStatus(error)).json({ message: getErrorMessage(error) });
    }
  });
}
