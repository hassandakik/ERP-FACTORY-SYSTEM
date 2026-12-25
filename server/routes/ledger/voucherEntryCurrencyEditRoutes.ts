import { editVoucherEntryInput, editAmounts } from "./voucherEditAmounts";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Express } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { and, eq } from "drizzle-orm";
import { db } from "../../db";
import {
  assertNotIntercompanyTransferLeg,
  sendIntercompanyTransferLegRefusal,
} from "../../services/accounting/intercompanyTransferLegGuard";
import { requireAuth } from "../../auth";
import { validateRequest } from "../../lib/validateRequest";
import { voucherEntries, vouchers } from "@shared/schema";
import { voucherMutationBlockReason } from "../../lib/migratedVoucherGuard";
import { normalizeVoucherEntryAmounts } from "../../services/accounting/currencyAmounts";
import { autoReallocateLoansAccounts } from "../../lib/transporterAllocation";
import { replacementErrorStatus } from "../../services/accounting/voucher/voucherEntryReplacement";
import { sendVoucherCorrectionRefusal } from "../../services/accounting/voucherCorrection";
import { getSessionUserId, getSessionCompanyId } from "../../lib/requestContext";
import { entryAmountSubmitted } from "./voucherEntryCurrencyEditFields";
import { updateVoucherEntryNarration } from "../../services/vouchers/voucherEntryNarration";
import { editVoucherEntryAmounts } from "../../services/vouchers/voucherEntryAmountEdit";

function canEditVoucherDate(role: string, voucherDate: string | Date): boolean {
  if (hasRolePermission(role, "company.privileged")) return true;
  if (!hasRolePermission(role, "company.manager")) return false;
  const date = new Date(voucherDate);
  const today = new Date();
  date.setHours(0, 0, 0, 0);
  today.setHours(0, 0, 0, 0);
  return date.getTime() === today.getTime();
}

// The id is read with parseInt (the handler answers its own 400), so it stays a string.

export function registerVoucherEntryCurrencyEditRoutes(app: Express) {
  // Registered before voucherEntryRoutes. Existing clients keep the same URL,
  // but CFA amounts are interpreted as original transaction-currency values.
  app.patch("/api/voucher-entries/:id", requireAuth, validateRequest(editVoucherEntryInput), async (req, res) => {
    try {
      const id = Number.parseInt(req.params.id, 10);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ message: "Invalid voucher entry ID" });
      }

      const [row] = await db
        .select({ entry: voucherEntries, voucher: vouchers })
        .from(voucherEntries)
        .innerJoin(vouchers, eq(vouchers.id, voucherEntries.voucherId))
        .where(and(eq(voucherEntries.id, id), eq(vouchers.companyId, getSessionCompanyId(req))))
        .limit(1);

      if (!row) return res.status(404).json({ message: "Voucher entry not found" });
      const blockedVoucherReason = voucherMutationBlockReason(row.voucher);
      if (blockedVoucherReason) {
        return res.status(403).json({ message: blockedVoucherReason });
      }

      const role = req.session.currentRole;
      const checkVoucherAccess = async () => {
        if (!role || !canEditVoucherDate(role, row.voucher.voucherDate)) {
          return res.status(403).json({ message: "Insufficient permissions to edit this voucher entry" });
        }

        const amountWasSubmitted = entryAmountSubmitted(req.body);

        if (!amountWasSubmitted) {
          if (req.body.narration === undefined) {
            return res.status(400).json({ message: "No supported updates supplied" });
          }
          const updated = await updateVoucherEntryNarration({
            narration: req.body.narration,
            previous: row.entry,
            companyId: row.voucher.companyId,
            voucherNumber: row.voucher.voucherNumber,
            userId: getSessionUserId(req),
            username: req.session.username,
            id,
          });
          return res.json(updated);
        }

        // Phase 19 C (MC-2): an amount on an intercompany transfer leg is not edited
        // here (409): the transfer is deleted (both legs) and recorded again.
        try {
          await assertNotIntercompanyTransferLeg(row.voucher.id);
        } catch (legError: unknown) {
          if (sendIntercompanyTransferLegRefusal(res, legError)) return;
          throw legError;
        }

        // Direct entry edits must never replace the historical rate/currency of
        // a posted Kwacha voucher, even if the general voucher editor is bypassed.

        const amounts = editAmounts(row, req.body, res);
        if (amounts.refused) return amounts.refused;
        const { transactionCurrency, historicalRate, txDebit, txCredit } = amounts;

        const normalized = normalizeVoucherEntryAmounts({
          transactionCurrency,
          baseCurrency: "USD",
          transactionDebitAmount: txDebit,
          transactionCreditAmount: txCredit,
          historicalRate,
        });

        // The edited line and the voucher re-validation share one transaction: an
        // amount edit must not leave an active balanced-type voucher out of balance
        // (wave 9 ledger safety; this live handler shadows the validated one in
        // voucher-entries/write.ts, which used to be the only one that checked).
        const companyId = row.voucher.companyId;
        let updated: typeof voucherEntries.$inferSelect;
        try {
          updated = await editVoucherEntryAmounts({
            voucher: row.voucher,
            previous: row.entry,
            narration: req.body.narration,
            userId: getSessionUserId(req),
            username: req.session.username,
            companyId,
            normalized,
            id,
          });
        } catch (validationError: unknown) {
          const status = replacementErrorStatus(validationError);
          if (status) return res.status(status).json({ message: getErrorMessage(validationError) });
          throw validationError;
        }

        if (row.entry.ledgerAccountId && req.session.currentCompanyId) {
          autoReallocateLoansAccounts(req.session.currentCompanyId, [row.entry.ledgerAccountId]).catch(() => {
            // Fire-and-forget FIFO re-allocation; the entry edit is already saved and allocation re-runs on the next posting.
          });
        }

        return res.json(updated);
      };
      return await checkVoucherAccess();
    } catch (error: unknown) {
      if (sendVoucherCorrectionRefusal(res, error)) return;
      const status = /rate|required|cannot have both|must have either/i.test(getErrorMessage(error)) ? 400 : 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });
}
