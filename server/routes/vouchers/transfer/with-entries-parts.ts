import { assertStoredPairedCashOwnershipTx } from "../../../services/retail/sackPairedCashPostingGuard";
// Extracted from ./with-entries.ts
import { assertResolvedZmwVoucherEntriesTx } from "../../../services/accounting/zambia/zambiaVoucherRatePolicy";
import type { Express } from "express";
import { getErrorMessage, errorStatus } from "../../../lib/httpHandlers";
import { db, type DbTransaction } from "../../../db";
import { storage } from "../../../storage";
import { requireAuth } from "../../../auth";
import { validateRequest } from "../../../lib/validateRequest";
import {
  assertVoucherEditableTx,
  recordVoucherEditAuditTx,
  sendVoucherCorrectionRefusal,
} from "../../../services/accounting/voucherCorrection";
import { rebalanceVoucherRoundingTx } from "../../../services/accounting/engineRounding";
import { syncFactoryChargeVoucherEditTx } from "./factoryChargeVoucherSync";
import { normalizeVoucherEntryAmounts } from "../../../services/accounting/currencyAmounts";
import { vouchers, voucherEntries } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { factoryDaybookEntries as fde } from "@shared/schema";
import { syncContainerChargeVoucherEditTx } from "../../../services/containers/offload-lifecycle/charge-voucher-sync";
import { MoneyDecimal, sumMoney, toMoney, type MoneyInput } from "../../../lib/money";
import { assertPostingLedgerLeavesTx } from "../../../services/accounting/postableLedgerAccountPolicy";
import {
  assertValidReplacementEntries,
  linkCustomerLedgerTargets,
  replacementErrorStatus,
  type ReplacementEntryInput,
  type ReplacementEntryTargets,
} from "../../../services/accounting/voucher/voucherEntryReplacement";
import { syncStockAdjustmentInventoryTx } from "../../../services/accounting/perpetualInventory/stockAdjustments";
import { redateSaleCogsTx } from "../../../services/accounting/perpetualInventory/saleCogs";
import { validateVoucherWithEntriesUpdate } from "./validateVoucherWithEntriesUpdate";
import { guardVoucherWithEntriesCorrection } from "./guardVoucherWithEntriesCorrection";
import { updateVoucherWithEntriesInput, type VoucherUpdate } from "./with-entries-helpers";
import { sendRequestRefusal } from "../../../lib/requestRefusal";
import { sendIntercompanyTransferLegRefusal } from "../../../services/accounting/intercompanyTransferLegGuard";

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
        await guardVoucherWithEntriesCorrection({ existingVoucher, voucher, id, username: req.session.username });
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
          });
          // Revalidate native lines under the edit transaction, including only
          // recognized engine USD rounding entries as valid exceptions.
          if (existingVoucher.currency === "ZMW") {
            const originalLines = await tx.select().from(voucherEntries).where(eq(voucherEntries.voucherId, id));
            await assertResolvedZmwVoucherEntriesTx(tx, existingVoucher.companyId, originalLines);
          }

          const voucherUpdates: VoucherUpdate = {
            voucherType: voucher.voucherType,
            voucherDate: voucher.voucherDate,
            description: voucher.description !== undefined ? voucher.description || null : existingVoucher.description,
            optional: voucher.optional ?? false,
            totalAmount: newTotal,
          };
          if (voucher.locationId !== undefined) {
            voucherUpdates.locationId = voucher.locationId;
            if (voucher.locationId) {
              const location = await storage.getLocationById(voucher.locationId);
              if (location) voucherUpdates.locationName = location.name;
            } else {
              voucherUpdates.locationName = null;
            }
          }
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
          await tx.delete(voucherEntries).where(eq(voucherEntries.voucherId, id));

          const editVoucherCurrency: string = String(existingVoucher.currency || "USD");
          const editVoucherRate: string | null = existingVoucher.exchangeRate
            ? String(existingVoucher.exchangeRate)
            : null;

          for (const [index, entry] of entries.entries()) {
            let dualCurrencyFields: Record<string, unknown> = {};
            if (editVoucherCurrency === "ZMW") {
              // The old edit UI uses debitAmount/creditAmount as native entry
              // amounts. Never let a request validate one amount, but post an
              // unrelated transactionDebitAmount/transactionCreditAmount.
              if (
                (entry.transactionDebitAmount != null &&
                  !toMoney(entry.transactionDebitAmount).eq(toMoney(entry.debitAmount))) ||
                (entry.transactionCreditAmount != null &&
                  !toMoney(entry.transactionCreditAmount).eq(toMoney(entry.creditAmount)))
              ) {
                throw new Error("ZMW voucher base/transaction amount conflict; reload the original currency amounts.");
              }
              if (entry.transactionCurrency && String(entry.transactionCurrency).toUpperCase() !== "ZMW") {
                throw new Error("ZMW voucher entry currency must match its original voucher currency.");
              }
              // Build both native and base amounts from the locked original rate
              // and typed native amounts. Untrusted base/rate inputs cannot alter it.
              const norm = normalizeVoucherEntryAmounts({
                transactionCurrency: "ZMW",
                baseCurrency: "USD",
                transactionDebitAmount: String(entry.debitAmount ?? "0"),
                transactionCreditAmount: String(entry.creditAmount ?? "0"),
                historicalRate: editVoucherRate,
              });
              dualCurrencyFields = {
                transactionCurrency: norm.transactionCurrency,
                transactionDebitAmount: norm.transactionDebitAmount,
                transactionCreditAmount: norm.transactionCreditAmount,
                baseDebitAmount: norm.baseDebitAmount,
                baseCreditAmount: norm.baseCreditAmount,
                historicalExchangeRate: norm.historicalExchangeRate,
                rateConvention: norm.rateConvention,
                debitAmount: norm.debitAmount,
                creditAmount: norm.creditAmount,
              };
            } else if (entry.transactionCurrency) {
              try {
                const norm = normalizeVoucherEntryAmounts({
                  transactionCurrency: entry.transactionCurrency,
                  baseCurrency: "USD",
                  transactionDebitAmount: String(entry.debitAmount || "0"),
                  transactionCreditAmount: String(entry.creditAmount || "0"),
                  historicalRate: entry.historicalExchangeRate ? String(entry.historicalExchangeRate) : editVoucherRate,
                });
                dualCurrencyFields = {
                  transactionCurrency: norm.transactionCurrency,
                  transactionDebitAmount: norm.transactionDebitAmount,
                  transactionCreditAmount: norm.transactionCreditAmount,
                  baseDebitAmount: norm.baseDebitAmount,
                  baseCreditAmount: norm.baseCreditAmount,
                  historicalExchangeRate: norm.historicalExchangeRate,
                  rateConvention: norm.rateConvention,
                };
              } catch {
                // Non-fatal: entry will be stored with legacy columns only.
              }
            } else if (editVoucherCurrency !== "USD" && editVoucherRate) {
              try {
                const debitAmt = String(entry.debitAmount || "0");
                const creditAmt = String(entry.creditAmount || "0");
                if (toMoney(debitAmt).plus(toMoney(creditAmt)).greaterThan(0)) {
                  const norm = normalizeVoucherEntryAmounts({
                    transactionCurrency: editVoucherCurrency,
                    baseCurrency: "USD",
                    transactionDebitAmount: debitAmt,
                    transactionCreditAmount: creditAmt,
                    historicalRate: editVoucherRate,
                  });
                  dualCurrencyFields = {
                    transactionCurrency: norm.transactionCurrency,
                    transactionDebitAmount: norm.transactionDebitAmount,
                    transactionCreditAmount: norm.transactionCreditAmount,
                    baseDebitAmount: norm.baseDebitAmount,
                    baseCreditAmount: norm.baseCreditAmount,
                    historicalExchangeRate: norm.historicalExchangeRate,
                    rateConvention: norm.rateConvention,
                  };
                }
              } catch {
                // Non-fatal.
              }
            }

            const [createdEntry] = await tx
              .insert(voucherEntries)
              .values({
                voucherId: id,
                ...targets[index],
                debitAmount: entry.debitAmount || "0",
                creditAmount: entry.creditAmount || "0",
                narration: entry.narration || null,
                ...dualCurrencyFields,
              })
              .returning();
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

          // Perpetual inventory (wave 8.3): a stock adjustment voucher carries its inventory line.
          await syncStockAdjustmentInventoryTx(tx, existingVoucher.companyId, id);

          // Phase 22 A (D3): an engine voucher balances exactly; the rounding
          // remainder of the new lines goes to its ROUNDING line.
          await finalizeReplacementEntriesTx(tx, existingVoucher.companyId, id);

          // Phase 22 (B), PE10: the order-charge and container-charge syncs commit
          // with the edit (they used to run after it, on the pool).
          // An edited duty/transport/office charge voucher re-prices the offloaded bales.
          await syncContainerChargeVoucherEditTx(tx, {
            companyId: existingVoucher.companyId,
            voucherNumber: existingVoucher.voucherNumber,
            oldTotal: existingVoucher.optional ? 0 : existingVoucher.totalAmount,
            newTotal: updatedVoucher.optional ? 0 : updatedVoucher.totalAmount,
          });
          await syncFactoryChargeVoucherEditTx(tx, {
            companyId: existingVoucher.companyId,
            voucher: existingVoucher,
            description: updatedVoucher.description,
            newAmount:
              editVoucherCurrency === "ZMW" ? new MoneyDecimal(newTotal) : MoneyDecimal.max(totalDebits, totalCredits),
          });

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

async function finalizeReplacementEntriesTx(tx: DbTransaction, companyId: number, id: number) {
  await rebalanceVoucherRoundingTx(tx, { companyId: companyId, voucherId: id });
  await assertStoredPairedCashOwnershipTx(tx, companyId, id);
}
