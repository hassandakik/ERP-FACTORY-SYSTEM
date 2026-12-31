// Extracted from ./registerRentalReaccrueRoutes.ts
import { companyBusinessDate } from "../../services/accounting/companyBusinessDate";
import type { Request, Response } from "express";
import {
  HADI_HISTORICAL_ACCRUAL_GUARD,
  isHadiHistoricAccrualRepair,
} from "../../services/rental/hadiLinkedRentProtection";
import { runRentalReconciliation } from "../../services/rental/rentalReconciliationService";
import { logger } from "../../lib/logger";
import { ensureMonthlyForCompany, getCompanyId, type RentalModule } from "./shared";
import { db } from "../../db";
import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import {
  ledgerAccounts,
  propertyContracts,
  propertyMonthlyLedger,
  propertyPayments,
  propertyUnits,
  voucherEntries,
  vouchers,
} from "@shared/schema";
import { postErpVoucherTx, sessionPostingActor } from "../../services/accounting/erp-voucher-posting/erpVoucherPosting";
import { MoneyDecimal, toMoney } from "../../lib/money";
import type Decimal from "decimal.js";
import { correctedLedgerRowNarrations, ledgerRowsKey } from "./correctedLedgerRowNarrations";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

async function activeShopContracts(companyId: number, module: RentalModule) {
  // 1. Find all active SHOP contract IDs for this company (module-aware)
  return await db
    .select({ id: propertyContracts.id })
    .from(propertyContracts)
    .innerJoin(propertyUnits, eq(propertyUnits.id, propertyContracts.unitId))
    .where(
      and(
        eq(propertyContracts.companyId, companyId),
        eq(propertyContracts.module, module),
        eq(propertyContracts.status, "ACTIVE"),
        eq(propertyUnits.unitType, "SHOP")
      )
    );
}

export async function prepareRentalReaccrue(req: Request, res: Response, module: RentalModule) {
  const companyId = getCompanyId(req);
  if (!companyId) return { done: true as const, value: sendNoCompanySelected(res) };

  // HADI historical rent is already reconciled in its original vouchers.
  // Do not create reversal/correction journals or reset any old month links.
  if (isHadiHistoricAccrualRepair(companyId, module)) {
    return { done: true as const, value: res.status(409).json(HADI_HISTORICAL_ACCRUAL_GUARD) };
  }

  await ensureMonthlyForCompany(companyId, module);

  const shopContracts = await activeShopContracts(companyId, module);

  // Do not post new corrective journals for months whose accrual links
  // point to deleted vouchers. Such months may already be fully expensed.
  const audit = await runRentalReconciliation(companyId, module, await companyBusinessDate(companyId));
  if (audit.mismatches.some((m) => m.type === "D")) {
    return {
      done: true as const,
      value: res.status(409).json({
        code: "RENTAL_DANGLING_ACCRUAL_REQUIRES_REVIEW",
        message: "Deleted accrual voucher links require a historical ledger review before re-accruing.",
      }),
    };
  }

  // 1b. Phantom-accrual repair (ALL months, historical + current).
  //
  // Problem: when a payment is recorded BEFORE the accrual runs, the payment
  // posts  Dr Rent Expense / Cr Cash  (no AP entry).  If the accrual is run
  // later it posts  Dr Rent Expense / Cr AP  using the FULL expectedAmount,
  // leaving a phantom AP credit with no matching debit — inflating the
  // liability by exactly the pre-paid amount.
  //
  // Fix: for every accrued ledger row whose payment voucher(s) never debited
  // Accrued Rent Payable, post a correcting journal:
  //   Dr Accrued Rent Payable  paid_amount
  //   Cr Rent Expense          paid_amount
  //
  // This removes the phantom AP and the duplicate expense entry in one shot
  // without touching the original accrual or payment vouchers.
  //
  // Net result for a fully-pre-paid row (paid = expected):
  //   Dr Expense = old_accrual + payment − correction = expected ✓
  //   Cr AP      = old_accrual − correction           = 0        ✓
  //
  // Net result for a partially-pre-paid row (paid < expected):
  //   Cr AP      = old_accrual − correction = expected − paid    ✓ (outstanding)
  //   Dr Expense = old_accrual + payment − correction = expected ✓
  if (shopContracts.length > 0) {
    const contractIds = shopContracts.map((c) => c.id);

    // Find AP account for this company
    const [apAcct] = await db
      .select({ id: ledgerAccounts.id })
      .from(ledgerAccounts)
      .where(and(eq(ledgerAccounts.companyId, companyId), eq(ledgerAccounts.code, "ACCR-RENT-PAY")));

    const [expAcct] = await db
      .select({ id: ledgerAccounts.id })
      .from(ledgerAccounts)
      .where(and(eq(ledgerAccounts.companyId, companyId), eq(ledgerAccounts.code, "SHOP-RENT-EXP")));

    if (apAcct && expAcct) {
      // All accrued rows with some payment (candidates for phantom)
      const candidateRows = await db
        .select({
          id: propertyMonthlyLedger.id,
          expectedAmount: propertyMonthlyLedger.expectedAmount,
          paidAmount: propertyMonthlyLedger.paidAmount,
        })
        .from(propertyMonthlyLedger)
        .where(
          and(
            inArray(propertyMonthlyLedger.contractId, contractIds),
            isNotNull(propertyMonthlyLedger.accrualVoucherId),
            sql`${propertyMonthlyLedger.paidAmount}::numeric > 0`
          )
        );

      // For each candidate, check whether any payment voucher debited AP
      // (= post-accrual payment, already correct).  If no AP debit found,
      // the payment was pre-accrual and the phantom fix is needed.
      let phantomFixTotal = new MoneyDecimal(0);
      type PhantomRow = { id: number; correction: Decimal };
      const collectPhantomRows = async () => {
        const phantomRows: PhantomRow[] = [];

        for (const row of candidateRows) {
          const paid = toMoney(row.paidAmount).toDecimalPlaces(2);
          if (!paid.gt(0)) continue;

          // Find payment voucher IDs for this ledger row
          const paymentVouchers = await db
            .select({ voucherId: propertyPayments.voucherId })
            .from(propertyPayments)
            .where(eq(propertyPayments.ledgerRowId, row.id));

          const payVoucherIds = paymentVouchers
            .map((p) => p.voucherId)
            .filter((id): id is number => id !== null && id !== undefined);

          if (payVoucherIds.length === 0) continue;

          // Check if any of those vouchers have a debit to AP
          const [apDebitEntry] = await db
            .select({ id: voucherEntries.id })
            .from(voucherEntries)
            .where(
              and(
                inArray(voucherEntries.voucherId, payVoucherIds),
                eq(voucherEntries.ledgerAccountId, apAcct.id),
                sql`${voucherEntries.debitAmount}::numeric > 0`
              )
            )
            .limit(1);

          // Also check for AP-CLEAR auto-clearing journals linked to these payment vouchers.
          // New payment flow posts a separate journal (voucherNumber = "AP-CLEAR-{payVoucherId}")
          // with the AP debit instead of embedding it in the payment voucher itself.
          const hasClearingDebit = async () => {
            for (const pvId of payVoucherIds) {
              const [clj] = await db
                .select({ id: vouchers.id })
                .from(vouchers)
                .where(
                  and(
                    eq(vouchers.companyId, companyId),
                    eq(vouchers.voucherNumber, `AP-CLEAR-${pvId}`),
                    isNull(vouchers.deletedAt)
                  )
                )
                .limit(1);
              if (clj) {
                const [apDr] = await db
                  .select({ id: voucherEntries.id })
                  .from(voucherEntries)
                  .where(
                    and(
                      eq(voucherEntries.voucherId, clj.id),
                      eq(voucherEntries.ledgerAccountId, apAcct.id),
                      sql`${voucherEntries.debitAmount}::numeric > 0`
                    )
                  )
                  .limit(1);
                if (apDr) {
                  return true;
                }
              }
            }
            return false;
          };
          const apClearJournalDebit = !apDebitEntry && (await hasClearingDebit());

          if (!apDebitEntry && !apClearJournalDebit) {
            // No AP debit in any payment → pre-accrual payment → phantom
            const correction = MoneyDecimal.min(paid, toMoney(row.expectedAmount).toDecimalPlaces(2));
            phantomRows.push({ id: row.id, correction });
            phantomFixTotal = phantomFixTotal.plus(correction);
          }
        }
        return phantomRows;
      };
      const phantomRows = await collectPhantomRows();

      // A row corrected by an earlier run is not corrected again (the old
      // code posted the same correction on every re-accrue).
      const phantomNarration = (id: number) => `Phantom accrual correction — ledger row ${id}`;
      const alreadyCorrected = await correctedLedgerRowNarrations(
        companyId,
        phantomRows.map((p) => phantomNarration(p.id))
      );
      const phantomToPost = phantomRows.filter((p) => !alreadyCorrected.has(phantomNarration(p.id)));
      if (phantomToPost.length > 0) {
        const phantomDescription = `Phantom accrual correction — Dr AP / Cr Rent Expense (${phantomToPost.length} rows)`;
        logger.info(`[re-accrue] phantom fix: ${phantomToPost.length} rows, total correction=${phantomFixTotal}`);
        await db.transaction(async (tx) => {
          await postErpVoucherTx(tx, {
            companyId,
            voucherType: "Journal",
            voucherDate: await companyBusinessDate(companyId),
            description: phantomDescription,
            sourceModule: module,
            lines: phantomToPost.flatMap((p) => [
              { ledgerAccountId: apAcct.id, debit: p.correction, narration: phantomNarration(p.id) },
              { ledgerAccountId: expAcct.id, credit: p.correction, narration: phantomNarration(p.id) },
            ]),
            source: { type: "rental-phantom-accrual-fix", id: ledgerRowsKey(phantomToPost.map((p) => p.id)) },
            actor: sessionPostingActor(req, "Phantom accrual correction"),
          });
        });
        logger.info(`[re-accrue] phantom fix voucher posted, total corrected=${phantomFixTotal}`);
      } else {
        logger.info(`[re-accrue] no phantom accruals detected`);
      }
    }
  }
  return { done: false as const, companyId, shopContracts };
}
