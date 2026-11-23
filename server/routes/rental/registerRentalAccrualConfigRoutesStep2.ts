// Extracted from ./rentalAccrualConfigRoutes.ts to keep that module under the source-size cap.
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { postRentAccrualForCompany, type RentalModule } from "./shared";
import { db } from "../../db";
import { requireAuth } from "../../auth";
import { validateRequest } from "../../lib/validateRequest";
import { rentalActionInput } from "./rentalWriteRouteSchemas";
import { and, inArray, isNotNull, notInArray, sql } from "drizzle-orm";
import { propertyMonthlyLedger } from "@shared/schema";
import { retireVouchersTx, sessionRetirementActor } from "../../services/accounting/voucherRetirement";
import { registerRentalAccrualConfigRoutesStep1 } from "./correctedLedgerRowNarrations";
import { registerRentalAccrualConfigRoutesStep2Part1 } from "./registerRentalAccrualConfigRoutesStep2Part1";
import { registerRentalAccrualConfigRoutesStep2Part2 } from "./registerRentalAccrualConfigRoutesStep2Part2";

export function registerRentalAccrualConfigRoutesStep2(
  { tag }: Pick<Awaited<ReturnType<typeof registerRentalAccrualConfigRoutesStep1>>, "tag">,
  app: Express,
  module: RentalModule,
  urlPrefix: string,
  incomeAccountName: string,
  shopExpenseAccountName: string = "Rent Expense - Shops"
) {
  app.post(
    `${urlPrefix}/re-accrue`,
    requireAuth,
    validateRequest(rentalActionInput),
    async (req: Request, res: Response) => {
      try {
        const step1Result = await registerRentalAccrualConfigRoutesStep2Part1(req, res, module);
        if (step1Result.done) return step1Result.value;
        const { companyId, shopContracts } = step1Result;

        const step2Result = await registerRentalAccrualConfigRoutesStep2Part2(
          { shopContracts, companyId },
          res,
          module,
          req
        );
        if (step2Result.done) return step2Result.value;
        const { contractIds, now } = step2Result;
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

        const candidateVoucherIds = [
          ...new Set(
            allUnpaidAccruedRows
              .map((r) => r.accrualVoucherId)
              .filter((id): id is number => id !== null && id !== undefined)
          ),
        ];

        // One accrual voucher can cover several months. Retire it only when every
        // ledger row that references it is one of these unpaid rows; a voucher still
        // referenced by a paid month (or by any row outside this reset) is kept, and
        // its unpaid months stay accrued by it.
        const sharedVoucherRows =
          candidateVoucherIds.length > 0
            ? await db
                .selectDistinct({ accrualVoucherId: propertyMonthlyLedger.accrualVoucherId })
                .from(propertyMonthlyLedger)
                .where(
                  and(
                    inArray(propertyMonthlyLedger.accrualVoucherId, candidateVoucherIds),
                    notInArray(
                      propertyMonthlyLedger.id,
                      allUnpaidAccruedRows.map((r) => r.id)
                    )
                  )
                )
            : [];
        const keptVoucherIds = new Set(sharedVoucherRows.map((r) => r.accrualVoucherId));
        const voucherIdsToDelete = candidateVoucherIds.filter((id) => !keptVoucherIds.has(id));
        const rowIdsToReset = allUnpaidAccruedRows
          .filter((r) => r.accrualVoucherId != null && voucherIdsToDelete.includes(r.accrualVoucherId))
          .map((r) => r.id);

        logger.info(
          `[re-accrue] vouchersToDelete=${JSON.stringify(voucherIdsToDelete)} kept=${JSON.stringify([...keptVoucherIds])}`
        );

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
              .where(inArray(propertyMonthlyLedger.id, rowIdsToReset));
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
    }
  );
  return {};
}
