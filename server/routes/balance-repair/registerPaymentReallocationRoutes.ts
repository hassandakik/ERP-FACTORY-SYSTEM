// Extracted from ./undo.ts
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { db } from "../../db";
import { requireAuth, requireRole } from "../../auth";
import { z } from "zod";
import { emptyBody, stringParam, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { propertyMonthlyLedger, propertyContracts, propertyPayments } from "../../../shared/schema";
import { eq, and, sql } from "drizzle-orm";
import { parseNum } from "../../services/balance-repair/_helpers";
import { HADI_UNLINK_CONTRACT_IDS } from "../../services/rental/hadiRentalUnlinkPolicy";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

// The handler's parseInt check stays, so the contract id is kept as a string.
// client/src/pages/properties/property-rental/components/useLedgerViewState.tsx posts {}.
const reallocatePaymentsInput = {
  params: z.strictObject({ contractId: stringParam }),
  body: emptyBody,
} satisfies RequestSchemas;

/** Fills the oldest unpaid months first and returns the month each payment starts in; ledgerMap holds what each month received. */
function allocatePaymentsToMonths(
  payments: (typeof propertyPayments.$inferSelect)[],
  ledgerMap: Map<string, { id: number; expected: number; paid: number }>
) {
  const paymentUpdates: Array<{ id: number; forYear: number; forMonth: number; ledgerRowId: number | null }> = [];

  for (const payment of payments) {
    let remaining = parseNum(payment.amount);
    let firstAlloc = true;

    allocateRemainingPayment();

    function allocateRemainingPayment() {
      while (remaining > 0.005) {
        let target: {
          key: string;
          year: number;
          month: number;
          id: number;
          expected: number;
          paid: number;
        } | null = null;
        for (const [key, row] of ledgerMap) {
          const [y, m] = key.split("-").map(Number);
          if (row.expected - row.paid > 0.005) {
            target = { key, year: y, month: m, ...row };
            break;
          }
        }
        if (!target) break;

        const chunk = Math.min(remaining, target.expected - target.paid);
        target.paid += chunk;
        remaining = Math.round((remaining - chunk) * 100) / 100;
        ledgerMap.set(target.key, target);

        if (firstAlloc) {
          paymentUpdates.push({
            id: payment.id,
            forYear: target.year,
            forMonth: target.month,
            ledgerRowId: target.id,
          });
          firstAlloc = false;
        }
      }
    }
  }
  return paymentUpdates;
}

export function registerPaymentReallocationRoutes(app: Express) {
  // ── POST /api/properties/repair/reallocate-payments/:contractId ────────────
  // Two-phase fix:
  //   Phase A (SQL, always runs): zeros out any ledger paid_amount whose sum
  //     from linked payments doesn't match — catches ghost amounts from
  //     guarantee-to-cash releases or deleted payments.
  //   Phase B (JS, runs when rent payments exist): re-allocates each rent
  //     payment to the oldest outstanding month in date order.
  app.post(
    "/api/properties/repair/reallocate-payments/:contractId",
    requireAuth,
    requireRole("Admin"),
    validateRequest(reallocatePaymentsInput),
    async (req: Request, res: Response) => {
      try {
        const companyId: number | undefined = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        const contractId = parseInt(req.params.contractId, 10);
        if (isNaN(contractId)) return res.status(400).json({ message: "Invalid contractId" });

        const [contract] = await db
          .select()
          .from(propertyContracts)
          .where(and(eq(propertyContracts.id, contractId), eq(propertyContracts.companyId, companyId)));
        if (!contract) return res.status(404).json({ message: "Contract not found" });

        const [inherited] = await db
          .select({ id: propertyPayments.id })
          .from(propertyPayments)
          .where(
            and(
              eq(propertyPayments.contractId, contractId),
              eq(propertyPayments.companyId, companyId),
              eq(propertyPayments.postingStatus, "HISTORICAL")
            )
          )
          .limit(1);
        if (
          inherited ||
          (companyId === 13 &&
            contract.linkedCompanyId === null &&
            HADI_UNLINK_CONTRACT_IDS.some((id) => id === contractId))
        ) {
          return res.status(409).json({ message: "Detached rental history cannot be reallocated." });
        }
        // ── Phase A: SQL sync — ALWAYS runs first ────────────────────────────
        // Sets each ledger row's paid_amount to the exact sum of property_payments
        // that point to it (ledger_row_id = id).  Payments with ledger_row_id
        // IS NULL (guarantee-to-cash releases) are naturally excluded by the join
        // condition, so ghost amounts from those are zeroed out here.
        await db.execute(sql`
          UPDATE property_monthly_ledger
          SET paid_amount = COALESCE((
            SELECT SUM(pp.amount::numeric)
            FROM property_payments pp
            WHERE pp.ledger_row_id = property_monthly_ledger.id
          ), 0)
          WHERE contract_id = ${contractId}
        `);

        // ── Phase A2: remove orphaned prepaid rows ────────────────────────────
        // Delete ledger rows where expected_amount = 0 AND paid_amount = 0 —
        // these are empty "prepaid" rows left over after payments were deleted.
        await db
          .delete(propertyMonthlyLedger)
          .where(
            and(
              eq(propertyMonthlyLedger.contractId, contractId),
              eq(propertyMonthlyLedger.companyId, companyId),
              sql`${propertyMonthlyLedger.expectedAmount}::numeric = 0`,
              sql`${propertyMonthlyLedger.paidAmount}::numeric = 0`
            )
          );

        // ── Phase B: JS re-allocation ────────────────────────────────────────
        // Load all payments that are NOT guarantee-to-cash releases.
        // Guarantee-to-cash payments are identified by notes containing
        // "[Guarantee release]", "[Guarantee Received]" or "[Guarantee applied]" — those must never
        // be treated as rent payments.  Regular rent payments that have
        // ledgerRowId = null (orphaned) are included so they get properly linked.
        const payments = await db
          .select()
          .from(propertyPayments)
          .where(
            and(
              eq(propertyPayments.contractId, contractId),
              eq(propertyPayments.companyId, companyId),
              sql`(${propertyPayments.notes} IS NULL OR (${propertyPayments.notes} NOT LIKE '%[Guarantee release]%' AND ${propertyPayments.notes} NOT LIKE '%[Guarantee Received]%' AND ${propertyPayments.notes} NOT LIKE '%[Guarantee applied]%'))`
            )
          )
          .orderBy(propertyPayments.paymentDate, propertyPayments.id);

        if (payments.length === 0) {
          return res.json({ fixed: 0, message: "Ledger amounts synced (no rent payments to reallocate)." });
        }

        const ledgerRows = await db
          .select()
          .from(propertyMonthlyLedger)
          .where(and(eq(propertyMonthlyLedger.contractId, contractId), eq(propertyMonthlyLedger.companyId, companyId)))
          .orderBy(propertyMonthlyLedger.year, propertyMonthlyLedger.month);

        if (ledgerRows.length === 0) {
          return res.json({ fixed: 0, message: "Ledger amounts synced (no ledger rows found)." });
        }

        // Reset ledger paidAmounts to 0 in memory, then re-fill from payments
        const ledgerMap = new Map<string, { id: number; expected: number; paid: number }>();
        for (const row of ledgerRows) {
          ledgerMap.set(`${row.year}-${row.month}`, {
            id: row.id,
            expected: parseNum(row.expectedAmount),
            paid: 0,
          });
        }

        const paymentUpdates = allocatePaymentsToMonths(payments, ledgerMap);

        let fixed = 0;
        await db.transaction(async (tx) => {
          for (const [, row] of ledgerMap) {
            await tx
              .update(propertyMonthlyLedger)
              .set({ paidAmount: row.paid.toFixed(2) })
              .where(eq(propertyMonthlyLedger.id, row.id));
          }
          for (const upd of paymentUpdates) {
            const original = payments.find((p) => p.id === upd.id);
            if (
              original &&
              (Number(original.forYear) !== upd.forYear ||
                Number(original.forMonth) !== upd.forMonth ||
                original.ledgerRowId !== upd.ledgerRowId)
            ) {
              await tx
                .update(propertyPayments)
                .set({ forYear: upd.forYear, forMonth: upd.forMonth, ledgerRowId: upd.ledgerRowId })
                .where(eq(propertyPayments.id, upd.id));
              fixed++;
            }
          }
        });

        res.json({ fixed, total: payments.length, message: `Reallocated ${fixed} payment(s) to the correct months.` });
      } catch (err: unknown) {
        logger.error("[BalanceRepair] reallocate error:", { error: err });
        sendHttpError(res, err);
      }
    }
  );
}
