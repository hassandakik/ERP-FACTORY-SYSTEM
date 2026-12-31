import { loadRentalDetailPayments } from "../../services/rental/loadRentalDetailPayments";
// Extracted from ./rentalPaymentsAccrualRoutes.ts to keep that module under the source-size cap.
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { getCompanyId, monthlyLedgerRowsForRead, type RentalModule } from "./shared";
import { db, pool } from "../../db";
import { requireAuth } from "../../auth";
import { loadFormerRentalStatement } from "../../services/rental/formerTenantReads";
import { and, desc, eq, or } from "drizzle-orm";
import { propertyContracts, propertyMonthlyLedger, propertyPayments } from "@shared/schema";
import { parseId } from "../../lib/parseId";
import { getClientDate } from "../../lib/dateUtils";
import { MoneyDecimal, toMoney } from "../../lib/money";
import { registerRentalPaymentRoutes } from "./registerRentalPaymentRoutes";
import { rentalPaymentCoverage } from "./units-contracts/rentalPaymentCoverage";
import { contractBillingSchedule, rentalPeriodDates } from "./units-contracts/contractBillingSchedule";
import { loadBrowserRentalReceiptFingerprint } from "../../offline/browserSync/browserRentalReceiptSnapshot";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { loadRentalDetailUnit } from "./loadRentalDetailUnit";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

export function registerRentalUnitDetailRoutes(
  { tag }: Pick<Awaited<ReturnType<typeof registerRentalPaymentRoutes>>, "tag">,
  app: Express,
  module: RentalModule,
  urlPrefix: string
) {
  // Payment deletion is exclusively owned by the preceding atomic central route.

  // ── UNIT DETAIL (ledger view) ──
  // FIX #6: uses asOfDate for all calculations; returns backend-calculated
  //          per-row fields and separate postedPayments/scheduledPayments.
  app.get(`${urlPrefix}/units/:id/detail`, requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = getCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);
      const unitId = parseId(req.params.id);
      if (unitId === null) return res.status(400).json({ message: "Invalid id" });

      if (module === "PROPERTIES" && req.query.formerContractId !== undefined) {
        const contractId = parseId(req.query.formerContractId);
        if (contractId === null) return res.status(400).json({ message: "Invalid former contract id" });
        const former = await loadFormerRentalStatement(companyId, unitId, contractId);
        if (!former) return res.status(404).json({ message: "Former contract not found" });
        res.setHeader("Cache-Control", "private, no-store");
        return res.json(former);
      }
      const asOfDate = getClientDate(req);

      const { unit, isShared } = await loadRentalDetailUnit(companyId, unitId, module, tag);
      if (!unit) return res.status(404).json({ message: "Unit not found" });

      const [contract] = await db
        .select()
        .from(propertyContracts)
        .where(
          and(
            isShared
              ? module === "PROPERTIES"
                ? or(
                    eq(propertyContracts.linkedCompanyId, companyId),
                    and(
                      eq(propertyContracts.companyId, companyId),
                      eq(propertyContracts.module, "FACTORY"),
                      eq(propertyContracts.isInternal, true)
                    )
                  )
                : eq(propertyContracts.linkedCompanyId, companyId)
              : eq(propertyContracts.companyId, companyId),
            ...(isShared ? [] : [eq(propertyContracts.module, module)]),
            eq(propertyContracts.unitId, unitId),
            eq(propertyContracts.status, "ACTIVE")
          )
        )
        .limit(1);

      type PropertyPaymentRow = typeof propertyPayments.$inferSelect;
      type RentalLedgerRow = typeof propertyMonthlyLedger.$inferSelect & {
        dueDate: string;
        periodStart: string | null;
        periodEnd: string | null;
        isDue: boolean;
        expectedAsOf: number;
        effectivePaidAmount: number;
        allPostedPaid: number;
        scheduledAmount: number;
        outstanding: number;
        prepaidCredit: number;
        status: string;
      };
      let ledger: RentalLedgerRow[] = [];
      let postedPayments: PropertyPaymentRow[] = [];
      let scheduledPayments: PropertyPaymentRow[] = [];
      let guaranteePayments: PropertyPaymentRow[] = [];

      if (contract) {
        // Phase 19 (B), PE2: a GET only reads; due months with no stored row
        // are computed in memory (it created and updated monthly rows).
        const schedule = contractBillingSchedule(contract);

        const rawLedger = await monthlyLedgerRowsForRead(contract.id, asOfDate);

        ({ guaranteePayments, postedPayments, scheduledPayments } = await loadRentalDetailPayments(
          contract.id,
          asOfDate
        ));

        // Per-row effective paid totals (POSTED + payment_date <= asOfDate) — used for balance widget
        const { rows: paymentSums } = await pool.query<{ ledger_row_id: string; total_paid: string }>(
          `SELECT ledger_row_id, COALESCE(SUM(amount::numeric), 0) AS total_paid
           FROM property_payments
           WHERE contract_id = $1 AND posting_status IN ('POSTED','HISTORICAL') AND payment_date <= $2
           GROUP BY ledger_row_id`,
          [contract.id, asOfDate]
        );
        const paidByRowId = new Map(paymentSums.map((r) => [parseInt(r.ledger_row_id), toMoney(r.total_paid)]));

        // Per-row ALL posted paid totals (no date filter) — used for the statement PAID column.
        // Needed because payments can be POSTED with a future payment_date (e.g. tenant pays on
        // Jul 17 for a Jul 20 due date). Those payments are fully posted and should show in the
        // statement even though payment_date > asOfDate.
        const { rows: allPostedSums } = await pool.query<{ ledger_row_id: string; total_paid: string }>(
          `SELECT ledger_row_id, COALESCE(SUM(amount::numeric), 0) AS total_paid
           FROM property_payments
           WHERE contract_id = $1 AND posting_status IN ('POSTED','HISTORICAL')
           GROUP BY ledger_row_id`,
          [contract.id]
        );
        const allPostedByRowId = new Map(allPostedSums.map((r) => [parseInt(r.ledger_row_id), toMoney(r.total_paid)]));

        // Per-row scheduled totals
        const { rows: scheduledSums } = await pool.query<{ ledger_row_id: string; total_scheduled: string }>(
          `SELECT ledger_row_id, COALESCE(SUM(amount::numeric), 0) AS total_scheduled
           FROM property_payments
           WHERE contract_id = $1 AND posting_status = 'SCHEDULED'
           GROUP BY ledger_row_id`,
          [contract.id]
        );
        const scheduledByRowId = new Map(
          scheduledSums.map((r) => [parseInt(r.ledger_row_id), toMoney(r.total_scheduled)])
        );

        // Enrich each ledger row with backend-calculated fields
        ledger = rawLedger.map((r) => {
          const dueDate = schedule.dueDate(r.year, r.month);
          const isDue = dueDate <= asOfDate;
          // Exact decimals: the balance figures are differences of cent amounts,
          // and float subtraction left residue such as 0.09999999999999432.
          const effectivePaid = paidByRowId.get(r.id) ?? new MoneyDecimal(0);
          // allPostedPaid: all POSTED payments for this ledger row, regardless of payment_date.
          // This is what the statement PAID column should display so that future-dated posted
          // payments (e.g. paid a few days early) are shown correctly.
          const allPosted = allPostedByRowId.get(r.id) ?? new MoneyDecimal(0);
          const scheduled = scheduledByRowId.get(r.id) ?? new MoneyDecimal(0);
          const expected = toMoney(r.expectedAmount as string);
          const expectedAsOfExact = isDue ? expected : new MoneyDecimal(0);
          const effectivePaidAmount = effectivePaid.toNumber();
          const allPostedPaid = allPosted.toNumber();
          const scheduledAmt = scheduled.toNumber();
          const expectedAmount = expected.toNumber();
          const expectedAsOf = expectedAsOfExact.toNumber();
          const outstanding = MoneyDecimal.max(0, expectedAsOfExact.minus(effectivePaid)).toNumber();
          const prepaidCredit = MoneyDecimal.max(0, effectivePaid.minus(expectedAsOfExact)).toNumber();

          const status = rentalPeriodStatus(isDue, scheduledAmt, allPostedPaid, outstanding, expectedAmount);

          return {
            ...r,
            dueDate,
            ...rentalPeriodDates(contract, r.year, r.month),
            isDue,
            expectedAsOf,
            effectivePaidAmount,
            allPostedPaid,
            scheduledAmount: scheduledAmt,
            outstanding,
            prepaidCredit,
            status,
          };
        });
      }

      const pastContracts = await db
        .select()
        .from(propertyContracts)
        .where(
          and(
            eq(propertyContracts.companyId, companyId),
            eq(propertyContracts.module, module),
            eq(propertyContracts.unitId, unitId),
            eq(propertyContracts.status, "ENDED")
          )
        )
        .orderBy(desc(propertyContracts.endDate));

      const receiptFingerprint =
        canPrepareRentalReceipt(req, module, companyId, isShared) && contract
          ? await loadBrowserRentalReceiptFingerprint(db, companyId, contract, unit).catch(() => null)
          : null;
      res.json({
        unit,
        contract: contract
          ? {
              ...contract,
              ...rentalPaymentCoverage(contract, ledger),
              ...(receiptFingerprint ? { offlineReceiptFingerprint: receiptFingerprint } : {}),
            }
          : null,
        ledger,
        postedPayments: contract
          ? postedPayments.map((p) => ({ ...p, ...rentalPeriodDates(contract, p.forYear, p.forMonth) }))
          : postedPayments,
        scheduledPayments: contract
          ? scheduledPayments.map((p) => ({ ...p, ...rentalPeriodDates(contract, p.forYear, p.forMonth) }))
          : scheduledPayments,
        guaranteePayments,
        pastContracts,
        isShared,
      });
    } catch (e: unknown) {
      logger.error(`${tag} detail:`, { error: e });
      sendHttpError(res, e);
    }
  });
  return {};
}

// Future-dated posted payments count for status, but not the balance as of the report date.
function rentalPeriodStatus(isDue: boolean, scheduled: number, posted: number, outstanding: number, expected: number) {
  if (scheduled > 0.005 && posted < 0.005) return "SCHEDULED";
  if (!isDue && posted < 0.005 && scheduled < 0.005) return "NOT_DUE";
  if (!isDue && posted > 0.005) return "PREPAID";
  if (isDue && posted < 0.005) return "DUE";
  if (isDue && posted > 0.005 && outstanding > 0.005 && posted < expected - 0.005) return "PARTIALLY_PAID";
  if (isDue && posted > expected + 0.005) return "OVERPAID";
  return "PAID";
}

function canPrepareRentalReceipt(req: Request, module: RentalModule, companyId: number, isShared: boolean) {
  return (
    process.env.OFFLINE_BROWSER_SYNC_ENABLED === "1" &&
    module === "PROPERTIES" &&
    !isShared &&
    companyId === req.session.currentCompanyId &&
    hasRolePermission(req.session.currentRole, "system.admin")
  );
}
