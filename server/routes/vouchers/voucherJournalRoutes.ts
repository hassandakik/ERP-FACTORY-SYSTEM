import {
  assertLockedZmwVoucherEdit,
  assertResolvedZmwVoucherEntriesTx,
} from "../../services/accounting/zambia/zambiaVoucherRatePolicy";
import type { Express } from "express";
import { getErrorMessage, errorStatus } from "../../lib/httpHandlers";
import { db } from "../../db";
import { voucherMutationBlockReason } from "../../lib/migratedVoucherGuard";
import { requireAuth, requireNonPOS } from "../../auth";
import { z } from "zod";
import { emptyQuery, stringParam, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { journalBodyFields } from "./voucherWriteInputSchemas";
import { expectedVoucherVersion } from "../../services/accounting/voucher/voucherEditVersion";
import { syncEmployeeBalancesFromEntries } from "../helpers/_helpers";
import { logger } from "../../lib/logger";
import { notifyErpCommitted } from "../../lib/erpLifecycleNotifications";
import { vouchers, voucherEntries } from "@shared/schema";
import { eq } from "drizzle-orm";
import {
  assertVoucherEditableTx,
  recordVoucherEditAuditTx,
  sendVoucherCorrectionRefusal,
} from "../../services/accounting/voucherCorrection";
import { rebalanceVoucherRoundingTx } from "../../services/accounting/engineRounding";
import { checkVoucherWhatsAppPrompt } from "./voucherWhatsappPrompt";
import { normalizeVoucherEntryAmounts } from "../../services/accounting/currencyAmounts";
import {
  isVoucherAccountType,
  voucherEntryAccountLink,
} from "../../services/accounting/voucher/voucherEntryAccountLink";
import { journalBaseTotal, journalRate, journalTotals, syncJournalToOrderCharge } from "./syncJournalToOrderCharge";
import { registerVoucherJournalCreateRoutes } from "./registerVoucherJournalCreateRoutes";
import { assertPostingLedgerLeavesTx } from "../../services/accounting/postableLedgerAccountPolicy";
import { PostingValidationError } from "../../services/accounting/centralPostingEngine";
import { validateJournalVoucherEdit } from "./validateJournalVoucherEdit";
import { sendRequestRefusal } from "../../lib/requestRefusal";
import { sendIntercompanyTransferLegRefusal } from "../../services/accounting/intercompanyTransferLegGuard";
import { getSessionCompanyId } from "../../lib/requestContext";

/** The journal form body; the central update layer (updateActiveJournal.ts) also reads clientRequestId. */
const updateJournalInput = {
  params: z.strictObject({ id: stringParam }),
  query: emptyQuery,
  body: z.strictObject({ ...journalBodyFields, expectedVersion: z.string().optional() }),
} satisfies RequestSchemas;

export function registerVoucherJournalRoutes(app: Express) {
  registerVoucherJournalCreateRoutes(app);
  registerVoucherJournalEditRoutes(app);
}

// Only a posted Kwacha voucher locks its currency and rate on edit; the
// existing USD/CFA PATCH contract (caller-supplied currency/rate) is kept.
function journalEditCurrency(
  priorVoucher: { currency: string | null; exchangeRate: string | null },
  currency: string | null | undefined,
  exchangeRate: string | number | null | undefined
) {
  const priorIsZmw = String(priorVoucher.currency || "USD").toUpperCase() === "ZMW";
  const vCurrencyPatch = priorIsZmw ? "ZMW" : (currency as string | undefined) || "USD";
  const vRateRawPatch = priorIsZmw
    ? String(priorVoucher.exchangeRate)
    : (exchangeRate as string | number | undefined) || null;
  return { vCurrencyPatch, vRateRawPatch };
}

function registerVoucherJournalEditRoutes(app: Express) {
  // Update Journal voucher with all entries in one batch
  app.patch(
    "/api/vouchers/:id/journal",
    requireAuth,
    requireNonPOS,
    validateRequest(updateJournalInput),
    async (req, res) => {
      const _t = Date.now();
      const _uid = req.session.userId;
      const _cid = req.session.currentCompanyId;
      try {
        const {
          voucherId,
          voucherDate,
          entries,
          notes,
          optional,
          currency,
          exchangeRate,
          effectiveDate,
          mainAccountIdPatch,
          mainAccountTypePatch,
          priorVoucher,
        } = await validateJournalVoucherEdit({ userId: _uid, companyId: _cid, idParam: req.params.id, body: req.body });
        const { vCurrencyPatch, vRateRawPatch } = journalEditCurrency(priorVoucher, currency, exchangeRate);
        const cfaPerUsdPatch = journalRate(vCurrencyPatch, vRateRawPatch);

        // Calculate total debits and credits in transaction currency
        const totals = journalTotals(entries);

        // Validate debits equal credits (for non-optional vouchers)
        if (!optional && totals.debits.minus(totals.credits).abs().greaterThanOrEqualTo(0.01)) {
          return res.status(400).json({ message: "Total debits must equal total credits" });
        }

        // vouchers.totalAmount stores the historical base (USD) amount.
        const baseTotalMaxPatch = journalBaseTotal(vCurrencyPatch, totals, cfaPerUsdPatch);

        const companyId = getSessionCompanyId(req);
        // Use database transaction for atomic operation
        const result = await db.transaction(async (tx) => {
          // Verify voucher exists and belongs to current company
          const [existingVoucher] = await tx.select().from(vouchers).where(eq(vouchers.id, voucherId));

          if (!existingVoucher) {
            throw new Error("Voucher not found");
          }

          if (existingVoucher.companyId !== req.session.currentCompanyId) {
            throw new Error("Access denied: Voucher belongs to a different company");
          }

          const blockedVoucherReason = voucherMutationBlockReason(existingVoucher);
          if (blockedVoucherReason) {
            throw new Error(blockedVoucherReason);
          }
          // Phase 22 (B), PE9/G4: open-period edit, audited below; closed period → 409.
          const editContext = await assertVoucherEditableTx(tx, voucherId, {
            companyId: existingVoucher.companyId,
            newVoucherDate: voucherDate,
            newEffectiveDate: effectiveDate || null,
            versionCheck: {
              expectedVersion: expectedVoucherVersion(req.body),
              route: "PATCH /api/vouchers/:id/journal",
            },
          });

          // Recheck the immutable FX header under the write transaction; a
          // second editor must not be able to alter it between read and save.
          assertLockedZmwVoucherEdit(existingVoucher, { voucherDate, currency, exchangeRate });
          // Get existing entries before deleting (for balance sync)
          const oldEntries = await tx.select().from(voucherEntries).where(eq(voucherEntries.voucherId, voucherId));
          if (existingVoucher.currency === "ZMW") {
            await assertResolvedZmwVoucherEntriesTx(tx, existingVoucher.companyId, oldEntries);
          }

          // Validate the *new* journal targets before replacing historical lines.
          // This protects against stale clients or a hand-crafted group account ID.
          await assertPostingLedgerLeavesTx(
            tx,
            existingVoucher.companyId,
            entries
              .filter((entry: { accountType: string }) => entry.accountType === "ledger")
              .map((entry: { accountId: number | string }) => Number(entry.accountId))
          );

          // Update voucher
          const [updatedVoucher] = await tx
            .update(vouchers)
            .set({
              voucherDate,
              description: notes || null,
              // Store historical base (USD) total.
              totalAmount: baseTotalMaxPatch.toFixed(6),
              optional: optional ?? false,
              effectiveDate: effectiveDate || null,
            })
            .where(eq(vouchers.id, voucherId))
            .returning();

          // Delete existing voucher entries
          await tx.delete(voucherEntries).where(eq(voucherEntries.voucherId, voucherId));

          const voucherEntriesToCreate = [];

          // Create new entries with dual-currency normalization.
          for (const entry of entries) {
            const amount: string = entry.amount;
            const narration = entry.narration || null;

            // Determine account field
            const accountField = isVoucherAccountType(entry.accountType)
              ? voucherEntryAccountLink(entry.accountType, entry.accountId)
              : {};

            const norm = normalizeVoucherEntryAmounts({
              transactionCurrency: vCurrencyPatch,
              baseCurrency: "USD",
              transactionDebitAmount: entry.type === "DR" ? amount : "0",
              transactionCreditAmount: entry.type === "CR" ? amount : "0",
              historicalRate: vRateRawPatch,
            });

            voucherEntriesToCreate.push({
              voucherId: updatedVoucher.id,
              ...accountField,
              debitAmount: norm.debitAmount,
              creditAmount: norm.creditAmount,
              transactionCurrency: norm.transactionCurrency,
              transactionDebitAmount: norm.transactionDebitAmount,
              transactionCreditAmount: norm.transactionCreditAmount,
              baseDebitAmount: norm.baseDebitAmount,
              baseCreditAmount: norm.baseCreditAmount,
              historicalExchangeRate: norm.historicalExchangeRate,
              rateConvention: norm.rateConvention,
              narration,
            });
          }

          // Batch insert all new voucher entries
          const insertedEntries = await tx.insert(voucherEntries).values(voucherEntriesToCreate).returning();
          // Phase 22 A (D3): the rounding remainder of an engine voucher's new lines.
          await rebalanceVoucherRoundingTx(tx, { companyId: existingVoucher.companyId, voucherId });

          // Wave 12: employee balances move in this transaction (reverse the old
          // lines, apply the new), and the edit is audited with the full
          // before/after snapshot before it commits.
          if (!existingVoucher.optional) {
            await syncEmployeeBalancesFromEntries(oldEntries, companyId, true, tx);
          }
          if (!updatedVoucher.optional) {
            await syncEmployeeBalancesFromEntries(insertedEntries, companyId, false, tx);
          }
          // Sync order charges: a customer line + a CR ledger line matching a charge
          // on one of their orders updates that charge, in this transaction.
          await syncJournalToOrderCharge(tx, companyId, insertedEntries, voucherId);
          const audited = await recordVoucherEditAuditTx(tx, {
            voucherId,
            before: editContext.before,
            actor: {
              userId: req.session.userId,
              username: req.session.username,
              companyId: req.session.currentCompanyId,
            },
            reason: "Journal voucher update",
          });
          const createdEntries = audited.entries;

          return {
            voucher: updatedVoucher,
            entries: createdEntries,
            oldEntries,
            existingVoucher,
            wasOptional: existingVoucher.optional,
          };
        });

        // WhatsApp rule check — prompt the frontend instead of auto-sending
        let waJournalPatch: { prompt: boolean; accountId?: number; voucherDate?: string; month?: string } = {
          prompt: false,
        };
        try {
          waJournalPatch = await checkVoucherWhatsAppPrompt({
            companyId,
            voucherType: "Journal",
            voucherDate,
            preferred: mainAccountIdPatch
              ? { accountId: mainAccountIdPatch, accountType: mainAccountTypePatch || "ledger" }
              : undefined,
            entries,
          });
        } catch (waErr: unknown) {
          logger.error("WhatsApp rule check error (non-fatal):", { error: waErr });
        }

        logger.info("journal voucher update succeeded", {
          module: "vouchers",
          action: "updateJournal",
          userId: _uid,
          companyId: _cid,
          voucherId: result.voucher.id,
          durationMs: Date.now() - _t,
        });
        notifyErpCommitted(
          "ERP_VOUCHER_UPDATED",
          _cid,
          "voucher",
          result.voucher.id,
          _uid,
          result.voucher.voucherNumber,
          "ERP voucher updated"
        );
        res.json({ voucher: result.voucher, entries: result.entries, whatsapp: waJournalPatch });
      } catch (error: unknown) {
        if (sendRequestRefusal(res, error) || sendIntercompanyTransferLegRefusal(res, error)) return;
        logger.error("journal voucher update failed", {
          module: "vouchers",
          action: "updateJournal",
          userId: _uid,
          companyId: _cid,
          durationMs: Date.now() - _t,
          error,
        });
        logger.error("Error updating journal voucher:", { error: error });
        if (sendVoucherCorrectionRefusal(res, error)) return;
        res
          .status(error instanceof PostingValidationError ? 400 : errorStatus(error))
          .json({ message: getErrorMessage(error) });
      }
    }
  );
}
