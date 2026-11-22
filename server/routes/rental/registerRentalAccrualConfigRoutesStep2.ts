// Extracted from ./rentalAccrualConfigRoutes.ts to keep that module under the source-size cap.
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { postRentAccrualForCompany, type RentalModule } from "./shared";
import { db } from "../../db";
import { requireAuth } from "../../auth";
import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { ledgerAccounts, propertyMonthlyLedger, propertyPayments, voucherEntries } from "@shared/schema";
import { retireVouchersTx, sessionRetirementActor } from "../../services/accounting/voucherRetirement";
import { postErpVoucherTx, sessionPostingActor } from "../../services/accounting/erpVoucherPosting";
import { MoneyDecimal, toMoney } from "../../lib/money";
import type Decimal from "decimal.js";
import {
  correctedLedgerRowNarrations,
  ledgerRowsKey,
  registerRentalAccrualConfigRoutesStep1,
} from "./correctedLedgerRowNarrations";
import { registerRentalAccrualConfigRoutesStep2Part1 } from "./registerRentalAccrualConfigRoutesStep2Part1";

export function registerRentalAccrualConfigRoutesStep2(
  { tag }: Pick<Awaited<ReturnType<typeof registerRentalAccrualConfigRoutesStep1>>, "tag">,
  app: Express,
  module: RentalModule,
  urlPrefix: string,
  incomeAccountName: string,
  shopExpenseAccountName: string = "Rent Expense - Shops"
) {
  app.post(`${urlPrefix}/re-accrue`, requireAuth, async (req: Request, res: Response) => {
    try {
      const step1Result = await registerRentalAccrualConfigRoutesStep2Part1(req, res, module);
      if (step1Result.done) return step1Result.value;
      const { companyId, contractIds } = step1Result;

      // 2a. Dangling-reference sweep (ALL months):
      //     If the user manually deleted vouchers through the UI the voucher rows
      //     are soft-deleted (deletedAt IS NOT NULL) or hard-deleted, but the
      //     accrualVoucherId stamp on the ledger rows still has the old ID.
      //     postRentAccrualForCompany queries WHERE accrualVoucherId IS NULL, so
      //     those rows would never be picked up.  Clear every stale reference now
      //     so the normal flow can proceed unblocked.
      //
      //     Before clearing: detect "orphaned AP debits" — months whose accrual
      //     was deleted AFTER payments had already debited AP.  Those Dr AP entries
      //     have no matching Cr AP from an accrual anymore, leaving a phantom debit
      //     that makes the AP balance lower than the real outstanding.
      //     Auto-fix: Dr Rent Expense / Cr AP for the orphaned amount so AP nets
      //     to zero for those months and the next accrual starts clean.
      const danglingRows = await db
        .select({
          id: propertyMonthlyLedger.id,
          paidAmount: propertyMonthlyLedger.paidAmount,
        })
        .from(propertyMonthlyLedger)
        .where(
          and(
            inArray(propertyMonthlyLedger.contractId, contractIds),
            isNotNull(propertyMonthlyLedger.accrualVoucherId),
            sql`${propertyMonthlyLedger.accrualVoucherId} NOT IN (
            SELECT id FROM vouchers WHERE deleted_at IS NULL
          )`,
            sql`${propertyMonthlyLedger.paidAmount}::numeric > 0`
          )
        );

      if (danglingRows.length > 0) {
        const [apAcctD] = await db
          .select({ id: ledgerAccounts.id })
          .from(ledgerAccounts)
          .where(
            and(
              eq(ledgerAccounts.companyId, companyId),
              eq(ledgerAccounts.code, "ACCR-RENT-PAY"),
              isNull(ledgerAccounts.deletedAt)
            )
          );
        const [expAcctD] = await db
          .select({ id: ledgerAccounts.id })
          .from(ledgerAccounts)
          .where(
            and(
              eq(ledgerAccounts.companyId, companyId),
              eq(ledgerAccounts.code, "SHOP-RENT-EXP"),
              isNull(ledgerAccounts.deletedAt)
            )
          );

        if (apAcctD && expAcctD) {
          // For each dangling paid row, find how much was debited from AP in payment vouchers
          let orphanedTotal = new MoneyDecimal(0);
          type OrphanRow = { ledgerRowId: number; apDebit: Decimal };
          const orphanRows: OrphanRow[] = [];

          for (const dr of danglingRows) {
            const payVouchers = await db
              .select({ voucherId: propertyPayments.voucherId })
              .from(propertyPayments)
              .where(eq(propertyPayments.ledgerRowId, dr.id));
            const payVoucherIds = payVouchers
              .map((p) => p.voucherId)
              .filter((id): id is number => id !== null && id !== undefined);
            if (payVoucherIds.length === 0) continue;

            const apDebits = await db
              .select({ amount: voucherEntries.debitAmount })
              .from(voucherEntries)
              .where(
                and(
                  inArray(voucherEntries.voucherId, payVoucherIds),
                  eq(voucherEntries.ledgerAccountId, apAcctD.id),
                  sql`${voucherEntries.debitAmount}::numeric > 0`
                )
              );
            const rowApDebit = apDebits.reduce((s, e) => s.plus(toMoney(e.amount)), new MoneyDecimal(0));
            if (rowApDebit.gt(0)) {
              orphanRows.push({ ledgerRowId: dr.id, apDebit: rowApDebit });
              orphanedTotal = orphanedTotal.plus(rowApDebit);
            }
          }

          const orphanNarration = (id: number) => `Orphaned AP debit correction — ledger row ${id}`;
          const orphansCorrected = await correctedLedgerRowNarrations(
            companyId,
            orphanRows.map((o) => orphanNarration(o.ledgerRowId))
          );
          const orphansToPost = orphanRows.filter((o) => !orphansCorrected.has(orphanNarration(o.ledgerRowId)));
          if (orphansToPost.length > 0) {
            const orphanDescription = `Orphaned AP debit correction (${orphansToPost.length} row(s)) — Dr Rent Expense / Cr AP`;
            await db.transaction(async (tx) => {
              await postErpVoucherTx(tx, {
                companyId,
                voucherType: "Journal",
                voucherDate: new Date().toISOString().slice(0, 10),
                description: orphanDescription,
                sourceModule: module,
                lines: orphansToPost.flatMap((o) => [
                  { ledgerAccountId: expAcctD.id, debit: o.apDebit, narration: orphanNarration(o.ledgerRowId) },
                  { ledgerAccountId: apAcctD.id, credit: o.apDebit, narration: orphanNarration(o.ledgerRowId) },
                ]),
                source: { type: "rental-orphan-ap-fix", id: ledgerRowsKey(orphansToPost.map((o) => o.ledgerRowId)) },
                actor: sessionPostingActor(req, "Orphaned AP debit correction"),
              });
            });
            logger.info(
              `[re-accrue] orphaned AP debit fix: ${orphanRows.length} rows, total corrected=${orphanedTotal}`
            );
          }
        }
      }

      await db
        .update(propertyMonthlyLedger)
        .set({ accrualVoucherId: null })
        .where(
          and(
            inArray(propertyMonthlyLedger.contractId, contractIds),
            isNotNull(propertyMonthlyLedger.accrualVoucherId),
            sql`${propertyMonthlyLedger.accrualVoucherId} NOT IN (
            SELECT id FROM vouchers WHERE deleted_at IS NULL
          )`
          )
        );
      logger.info(`[re-accrue] dangling stamp sweep cleared rows`);

      // 2b. Full reset for ALL fully-unpaid months (paidAmount = 0):
      //     Find every ledger row that still has an accrual stamp but has NOT yet
      //     received any payment.  Since paidAmount = 0 there are no Dr AP entries
      //     from payments that could become "orphaned" when we delete the accrual
      //     credit — it is always safe to wipe and re-accrue these rows.
      //     Rows with paidAmount > 0 are left alone; the phantom-fix in step 1b
      //     already corrects any pre-payment / post-accrual mismatches for those.
      //
      //     This replaces the old "current month only" reset and fixes the case
      //     where multiple past months are outstanding but only the current month's
      //     accrual was being rebuilt.
      const now = new Date();
      const curYear = now.getUTCFullYear();
      const curMonth = now.getUTCMonth() + 1;

      // All accrued rows with no payment whatsoever (safe to delete + re-accrue)
      const allUnpaidAccruedRows = await db
        .select({
          id: propertyMonthlyLedger.id,
          accrualVoucherId: propertyMonthlyLedger.accrualVoucherId,
          paidAmount: propertyMonthlyLedger.paidAmount,
          expectedAmount: propertyMonthlyLedger.expectedAmount,
          year: propertyMonthlyLedger.year,
          month: propertyMonthlyLedger.month,
        })
        .from(propertyMonthlyLedger)
        .where(
          and(
            inArray(propertyMonthlyLedger.contractId, contractIds),
            isNotNull(propertyMonthlyLedger.accrualVoucherId),
            sql`${propertyMonthlyLedger.paidAmount}::numeric = 0`
          )
        );
      logger.info(
        `[re-accrue] company=${companyId} ${curYear}-${curMonth} unpaidAccruedRows=${allUnpaidAccruedRows.length}`,
        { unpaidAccruedRows: allUnpaidAccruedRows }
      );

      const voucherIdsToDelete = [
        ...new Set(
          allUnpaidAccruedRows
            .map((r) => r.accrualVoucherId)
            .filter((id): id is number => id !== null && id !== undefined)
        ),
      ];

      logger.info(`[re-accrue] vouchersToDelete=${JSON.stringify(voucherIdsToDelete)}`);

      let reset = 0;
      if (voucherIdsToDelete.length > 0) {
        await db.transaction(async (tx) => {
          // Wave 16 (A): the unpaid accruals are retired (soft delete with their
          // lines, audited here, numbers released) before they are posted again.
          await retireVouchersTx(tx, {
            companyId,
            voucherIds: voucherIdsToDelete,
            reason: "rent-accrual-reaccrue",
            actor: sessionRetirementActor(req),
          });
          // Clear stamps on all the rows we just wiped
          await tx
            .update(propertyMonthlyLedger)
            .set({ accrualVoucherId: null })
            .where(
              inArray(
                propertyMonthlyLedger.id,
                allUnpaidAccruedRows.map((r) => r.id)
              )
            );
        });
        reset = voucherIdsToDelete.length;
      }

      // 3. Re-run the combined accrual
      const { accrued, skipped } = await postRentAccrualForCompany(
        companyId,
        shopExpenseAccountName,
        module,
        incomeAccountName
      );
      logger.info(`[re-accrue] result reset=${reset} accrued=${accrued} skipped=${skipped}`);

      res.json({ reset, accrued, skipped });
    } catch (e: unknown) {
      logger.error(`${tag} re-accrue:`, { error: e });
      res.status(500).json({ message: getErrorMessage(e) });
    }
  });
  return {};
}
