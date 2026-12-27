import { buildJournalEditEntries } from "../../services/vouchers/buildJournalEditEntries";
import { insertJournalEditEntriesTx } from "../../services/vouchers/insertJournalEditEntriesTx";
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
import { logger } from "../../lib/logger";
import { notifyErpCommitted } from "../../lib/erpLifecycleNotifications";
import { vouchers, voucherEntries } from "@shared/schema";
import { eq } from "drizzle-orm";
import {
  assertVoucherEditableTx,
  recordVoucherEditAuditTx,
  sendVoucherCorrectionRefusal,
} from "../../services/accounting/voucherCorrection";
import { checkVoucherWhatsAppPrompt } from "./voucherWhatsappPrompt";
import { journalBaseTotal, journalRate, journalTotals } from "../../services/vouchers/syncJournalToOrderCharge";
import { registerVoucherJournalCreateRoutes } from "./registerVoucherJournalCreateRoutes";
import { assertPostingLedgerLeavesTx } from "../../services/accounting/postableLedgerAccountPolicy";
import { PostingValidationError } from "../../services/accounting/centralPostingEngine";
import { validateJournalVoucherEdit } from "../../services/vouchers/validateJournalVoucherEdit";
import { sendRequestRefusal } from "../../lib/requestRefusal";
import { sendIntercompanyTransferLegRefusal } from "../../services/accounting/intercompanyTransferLegGuard";
import { getSessionCompanyId } from "../../lib/requestContext";
import { deleteLinesOfVoucherTx } from "../../services/accounting/voucher-entry-writes/voucherEntryWrites";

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
          await deleteLinesOfVoucherTx(tx, voucherId);

          const voucherEntriesToCreate = buildJournalEditEntries(
            entries,
            vCurrencyPatch,
            vRateRawPatch,
            updatedVoucher.id
          );

          await insertJournalEditEntriesTx(tx, companyId, oldEntries, voucherEntriesToCreate, {
            voucherId,
            wasOptional: existingVoucher.optional,
            optional: updatedVoucher.optional,
          });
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
