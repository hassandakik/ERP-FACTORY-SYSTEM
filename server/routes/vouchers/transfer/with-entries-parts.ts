import { replacementCurrencyFields } from "../../../services/vouchers/transfer/replacementCurrencyFields";
import { syncReplacementPostingTx } from "../../../services/vouchers/transfer/syncReplacementPostingTx";
// Extracted from ./with-entries.ts
import { assertResolvedZmwVoucherEntriesTx } from "../../../services/accounting/zambia/zambiaVoucherRatePolicy";
import type { Express } from "express";
import { getErrorMessage, errorStatus } from "../../../lib/httpHandlers";
import { db } from "../../../db";
import { storage } from "../../../storage";
import { requireAuth } from "../../../auth";
import { validateRequest } from "../../../lib/validateRequest";
import {
  assertVoucherEditableTx,
  recordVoucherEditAuditTx,
  sendVoucherCorrectionRefusal,
} from "../../../services/accounting/voucherCorrection";
import { vouchers, voucherEntries } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { factoryDaybookEntries as fde } from "@shared/schema";
import { MoneyDecimal, sumMoney, toMoney, type MoneyInput } from "../../../lib/money";
import { assertPostingLedgerLeavesTx } from "../../../services/accounting/postableLedgerAccountPolicy";
import {
  assertValidReplacementEntries,
  linkCustomerLedgerTargets,
  replacementErrorStatus,
  type ReplacementEntryInput,
  type ReplacementEntryTargets,
} from "../../../services/accounting/voucher/voucherEntryReplacement";
import { redateSaleCogsTx } from "../../../services/accounting/perpetualInventory/saleCogs";
import { validateVoucherWithEntriesUpdate } from "../../../services/vouchers/transfer/validateVoucherWithEntriesUpdate";
import { guardVoucherWithEntriesCorrection } from "../../../services/vouchers/transfer/guardVoucherWithEntriesCorrection";
import { updateVoucherWithEntriesInput, type VoucherUpdate } from "./with-entries-helpers";
import { sendRequestRefusal } from "../../../lib/requestRefusal";
import { expectedVoucherVersion } from "../../../services/accounting/voucher/voucherEditVersion";
import { sendIntercompanyTransferLegRefusal } from "../../../services/accounting/intercompanyTransferLegGuard";
import {
  deleteLinesOfVoucherTx,
  insertVoucherEntriesReturningTx,
} from "../../../services/accounting/voucher-entry-writes/voucherEntryWrites";

/** An absent location is unchanged; null clears it. */
async function setVoucherLocation(voucherUpdates: VoucherUpdate, locationId: number | null | undefined) {
  if (locationId === undefined) return;
  voucherUpdates.locationId = locationId;
  if (locationId) {
    const location = await storage.getLocationById(locationId);
    if (location) voucherUpdates.locationName = location.name;
  } else {
    voucherUpdates.locationName = null;
  }
}

export function registerVoucherWithEntriesRoutes(app: Express) {
  // Update a voucher with all entries (completely replace entries)
  app.put(
    "/api/vouchers/:id/with-entries",
    requireAuth,
    validateRequest(updateVoucherWithEntriesInput),
    async (req, res) => {
      try {
        const { id, voucher, entries, existingVoucher, nextVoucherType } = await validateVoucherWithEntriesUpdate({
          voucherIdParam: req.params.id,
          companyId: req.session.currentCompanyId,
          role: req.session.currentRole,
          body: req.body,
        });

        // Exact validation of the replacement set: every line posts to exactly one
        // account, amounts are well-formed, and active balanced vouchers balance.
        let replacementTargets: ReplacementEntryTargets[];
        try {
          replacementTargets = assertValidReplacementEntries(nextVoucherType, voucher.optional === true, entries);
        } catch (validationError: unknown) {
          const status = replacementErrorStatus(validationError);
          if (status) return res.status(status).json({ message: getErrorMessage(validationError) });
          throw validationError;
        }
        const totalDebits = sumMoney(
          entries.map((entry: ReplacementEntryInput) => toMoney(entry.debitAmount as MoneyInput))
        );
        const totalCredits = sumMoney(
          entries.map((entry: ReplacementEntryInput) => toMoney(entry.creditAmount as MoneyInput))
        );
        // The editor supplies original ZMW amounts, but voucher.total_amount
        // remains the historical USD base. Preserve cent precision here.
        const baseEditRate =
          existingVoucher.currency === "ZMW" ? toMoney(existingVoucher.exchangeRate) : new MoneyDecimal(1);
        const newTotal =
          existingVoucher.currency === "ZMW"
            ? MoneyDecimal.max(totalDebits, totalCredits).dividedBy(baseEditRate).toFixed(6)
            : MoneyDecimal.max(totalDebits, totalCredits).toFixed(2);

        let updatedVoucher!: typeof vouchers.$inferSelect;
        const { versionCheck } = await guardVoucherWithEntriesCorrection({
          existingVoucher,
          voucher,
          id,
          username: req.session.username,
          expectedVersion: expectedVoucherVersion(req.body),
        });
        const createdEntries: (typeof voucherEntries.$inferSelect)[] = [];

        // Header, lines and the factory daybook mirror change together or not at
        // all. This used to run as separate autocommit writes with a best-effort
        // restore that could leave a voucher with no lines or half its lines.
        await db.transaction(async (tx) => {
          // Phase 22 (B), PE9/G4: the correction policy. An open-period edit is
          // audited in this transaction; a voucher dated (or re-dated) in a closed
          // period is refused with 409 VOUCHER_CLOSED_PERIOD_REVERSE_INSTEAD.
          const editContext = await assertVoucherEditableTx(tx, id, {
            companyId: existingVoucher.companyId,
            newVoucherDate: voucher.voucherDate ?? null,
            versionCheck,
          });
          // Revalidate native lines under the edit transaction, including only
          // recognized engine USD rounding entries as valid exceptions.
          if (existingVoucher.currency === "ZMW") {
            const originalLines = await tx.select().from(voucherEntries).where(eq(voucherEntries.voucherId, id));
            await assertResolvedZmwVoucherEntriesTx(tx, existingVoucher.companyId, originalLines);
          }
          const resolveDescription = () =>
            voucher.description !== undefined ? voucher.description || null : existingVoucher.description;
          const voucherUpdates: VoucherUpdate = {
            voucherType: voucher.voucherType,
            voucherDate: voucher.voucherDate,
            description: resolveDescription(),
            optional: voucher.optional ?? false,
            totalAmount: newTotal,
          };
          await setVoucherLocation(voucherUpdates, voucher.locationId);
          [updatedVoucher] = await tx.update(vouchers).set(voucherUpdates).where(eq(vouchers.id, id)).returning();

          if (voucher.voucherDate) {
            await tx
              .update(fde)
              .set({ txDate: voucher.voucherDate })
              .where(and(eq(fde.referenceTable, "vouchers"), eq(fde.referenceId, id)));
            // Wave 15 (M5): a re-dated sale's COGS journal takes the new date.
            await redateSaleCogsTx(tx, {
              companyId: existingVoucher.companyId,
              saleVoucherId: id,
              voucherType: existingVoucher.voucherType,
              oldDate: existingVoucher.voucherDate,
              newDate: voucher.voucherDate,
            });
          }

          const targets = await linkCustomerLedgerTargets(tx, existingVoucher.companyId, replacementTargets);
          await assertPostingLedgerLeavesTx(
            tx,
            existingVoucher.companyId,
            targets.flatMap((target) => (target.ledgerAccountId == null ? [] : [target.ledgerAccountId]))
          );
          await deleteLinesOfVoucherTx(tx, id);

          const editVoucherCurrency: string = String(existingVoucher.currency || "USD");
          const editVoucherRate: string | null = existingVoucher.exchangeRate
            ? String(existingVoucher.exchangeRate)
            : null;

          for (const [index, entry] of entries.entries()) {
            const dualCurrencyFields = replacementCurrencyFields(entry, editVoucherCurrency, editVoucherRate);
            const buildValuesInput = () => ({
              voucherId: id,
              ...targets[index],
              debitAmount: entry.debitAmount || "0",
              creditAmount: entry.creditAmount || "0",
              narration: entry.narration || null,
              ...dualCurrencyFields,
            });
            const [createdEntry] = await insertVoucherEntriesReturningTx(tx, buildValuesInput());
            createdEntries.push(createdEntry);
          }

          await tx
            .update(fde)
            .set({
              amountCurrency:
                editVoucherCurrency === "ZMW" ? MoneyDecimal.max(totalDebits, totalCredits).toFixed(6) : newTotal,
              amountUsd: newTotal,
            })
            .where(and(eq(fde.referenceTable, "vouchers"), eq(fde.referenceId, id)));

          await syncReplacementPostingTx(
            tx,
            existingVoucher,
            updatedVoucher,
            editVoucherCurrency === "ZMW" ? new MoneyDecimal(newTotal) : MoneyDecimal.max(totalDebits, totalCredits)
          );

          // Wave 12 / phase 22 B: full before/after snapshot in this transaction; a
          // failed audit write refuses the edit.
          const audited = await recordVoucherEditAuditTx(tx, {
            voucherId: id,
            before: editContext.before,
            actor: {
              userId: req.session.userId,
              username: req.session.username,
              companyId: existingVoucher.companyId,
            },
            reason: "Voucher edit (with entries)",
          });
          createdEntries.splice(0, createdEntries.length, ...audited.entries);
        });

        res.json({ voucher: updatedVoucher, entries: createdEntries });
      } catch (error: unknown) {
        if (sendRequestRefusal(res, error) || sendIntercompanyTransferLegRefusal(res, error)) return;
        if (sendVoucherCorrectionRefusal(res, error)) return;
        res.status(errorStatus(error)).json({ message: getErrorMessage(error) });
      }
    }
  );
}
