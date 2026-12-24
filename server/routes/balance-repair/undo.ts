/**
 * balanceRepairRoutes: BalanceRepairUndo endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { db } from "../../db";
import { requireAuth, requireRole } from "../../auth";
import { z } from "zod";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { propertyMonthlyLedger, propertyContracts } from "../../../shared/schema";
import { eq, and, sql } from "drizzle-orm";

import { resultRows } from "../../lib/queryResult";
import { loadRunForUndo, markRunUndone, RepairRunRefusal } from "./repairRun";
import { retiredVoucherNumber } from "../../services/accounting/voucher-retirement/voucherRetirement";
import { writeAuditEvent } from "../../services/audit";
import { closedPeriodErrorResponse } from "../../lib/closedPeriodError";
import { assertUndoInCompany, ORPHAN_RETIREMENT_REASON, UndoOutsideCompanyError } from "./undoScope";
import { registerPaymentReallocationRoutes } from "./registerPaymentReallocationRoutes";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

// The client sends back the `snapshot` that POST /api/admin/repair-balances/apply returned
// (ApplySnapshot in ./_helpers), so these shapes mirror what apply.ts builds.
const applySnapshotSchema = z.strictObject({
  ledgerSnapshots: z.array(z.strictObject({ id: z.number(), oldPaid: z.number(), newPaid: z.number() })).optional(),
  voucherEntriesAdded: z.array(z.number()).optional(),
  vouchersUndeleted: z.array(z.strictObject({ id: z.number() })).optional(),
  orphanedVouchersDeleted: z
    .array(
      z.strictObject({
        id: z.number(),
        voucherNumber: z.string(),
        companyId: z.number(),
        totalAmount: z.string(),
        voucherType: z.string(),
        voucherDate: z.string(),
        description: z.string().nullable(),
        entries: z.array(
          z.strictObject({
            ledgerAccountId: z.number().nullable(),
            debitAmount: z.string(),
            creditAmount: z.string(),
            narration: z.string().nullable(),
          })
        ),
      })
    )
    .optional(),
  transfersDeleted: z
    .array(
      z.strictObject({
        id: z.number(),
        transferType: z.string(),
        fromCompanyId: z.number(),
        toCompanyId: z.number(),
        transferDate: z.string(),
        amount: z.string(),
        fromLedgerAccountId: z.number(),
        toLedgerAccountId: z.number(),
        fromVoucherId: z.number().nullable(),
        toVoucherId: z.number().nullable(),
        description: z.string().nullable(),
        sourcePaymentId: z.number().nullable(),
      })
    )
    .optional(),
  depositSnapshots: z
    .array(
      z.strictObject({
        contractId: z.number(),
        oldFlag: z.boolean(),
        newFlag: z.boolean(),
        oldPostedAmount: z.number(),
        newPostedAmount: z.number(),
      })
    )
    .optional(),
});

const undoInput = {
  query: emptyQuery,
  // The handler keeps its "No snapshot provided" and missing-run checks; the client
  // (client/src/pages/balance-repair/BalanceRepair.tsx) sends the repairRunId apply returned.
  body: z.strictObject({
    repairRunId: z.number().nullable().optional(),
    snapshot: applySnapshotSchema.nullable().optional(),
  }),
} satisfies RequestSchemas;

export function registerBalanceRepairUndoRoutes(app: Express) {
  // ── POST /api/admin/repair-balances/undo ────────────────────────────────
  app.post(
    "/api/admin/repair-balances/undo",
    requireAuth,
    requireRole("Admin"),
    validateRequest(undoInput),
    async (req: Request, res: Response) => {
      try {
        const companyId: number | undefined = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        const { snapshot, repairRunId } = (req.body ?? {}) as { snapshot?: unknown; repairRunId?: unknown };
        if (!snapshot || typeof snapshot !== "object") {
          return res.status(409).json({ code: "REPAIR_SNAPSHOT_MISSING", message: "No snapshot provided" });
        }

        // The client only says which run to undo (repairRunId) and shows the
        // snapshot apply gave it. Everything written below comes from the
        // stored record of that run in the active company (./repairRun.ts): a
        // snapshot that does not match it, or a run that is missing, another
        // company's or already undone, is refused with 409 and changes nothing.
        // The whole undo runs in one transaction.
        let counts = { ledgerRestored: 0, entriesRemoved: 0, orphansRestored: 0, depositsRestored: 0 };
        await db.transaction(async (tx) => {
          const run = await loadRunForUndo(tx, companyId, repairRunId, snapshot);
          // Defence in depth: the stored rows are still checked against the company.
          await assertUndoInCompany(tx, companyId, {
            ledgerSnapshots: run.ledger,
            depositSnapshots: run.deposits,
            voucherEntriesAdded: run.entriesAdded,
            vouchersUndeleted: run.vouchersUndeleted.map((id) => ({ id })),
            transfersDeleted: run.transfers.map((t) => ({
              id: t.id,
              fromCompanyId: t.from_company_id,
              toCompanyId: t.to_company_id,
              fromLedgerAccountId: t.from_ledger_account_id,
              toLedgerAccountId: t.to_ledger_account_id,
              fromVoucherId: t.from_voucher_id,
              toVoucherId: t.to_voucher_id,
            })),
            orphanedVouchersDeleted: run.orphanedVouchers,
          });

          // 1. Revert ledger drift
          for (const s of run.ledger) {
            await tx
              .update(propertyMonthlyLedger)
              .set({ paidAmount: s.oldPaid.toFixed(2) })
              .where(and(eq(propertyMonthlyLedger.id, s.id), eq(propertyMonthlyLedger.companyId, companyId)));
          }

          // 2. Remove inserted voucher entries
          for (const entryId of run.entriesAdded) {
            await tx.execute(sql`
              DELETE FROM voucher_entries
               WHERE id = ${entryId}
                 AND voucher_id IN (SELECT id FROM vouchers WHERE company_id = ${companyId})
            `);
          }

          // 3. Re-soft-delete vouchers that were un-deleted
          for (const id of run.vouchersUndeleted) {
            await tx.execute(
              sql`UPDATE vouchers SET deleted_at = NOW() WHERE id = ${id} AND company_id = ${companyId}`
            );
          }

          // 4. Restore the orphaned vouchers the apply retired. Wave 16 (A): the
          // apply soft-deletes them with their lines, so the undo clears the
          // delete and gives the number back, only for a voucher still retired
          // under the recorded number and retired by a balance repair.
          for (const ov of run.orphanedVouchers) {
            const voucherId = ov.id;
            const voucherNumber = ov.voucherNumber;
            // Voucher numbers are unique: a number released by the apply and
            // reused since cannot be given back, so the undo is refused cleanly.
            const taken = await tx.execute(
              sql`SELECT 1 FROM vouchers WHERE voucher_number = ${voucherNumber} AND id <> ${voucherId}`
            );
            if (resultRows(taken).length > 0) {
              throw new RepairRunRefusal(
                "REPAIR_UNDO_NUMBER_TAKEN",
                `Voucher number ${voucherNumber} has been reused since the repair, so the retired voucher cannot be restored.`
              );
            }
            const restored = await tx.execute(sql`
              UPDATE vouchers SET deleted_at = NULL, voucher_number = ${voucherNumber}
               WHERE id = ${voucherId} AND deleted_at IS NOT NULL
                 AND voucher_number = ${retiredVoucherNumber(voucherNumber, voucherId)}
                 AND EXISTS (
                   SELECT 1 FROM audit_log a
                    WHERE a.table_name = 'vouchers' AND a.action = 'delete' AND a.record_id = vouchers.id
                      AND a.changes -> 'reason' ->> 'new' = ${ORPHAN_RETIREMENT_REASON}
                 )
              RETURNING company_id
            `);
            const voucherCompanyId = Number((restored.rows[0] as { company_id?: unknown } | undefined)?.company_id);
            if (!voucherCompanyId) continue;
            await writeAuditEvent(
              {
                userId: req.session.userId ?? "unknown",
                username: req.session.username || "unknown",
                companyId: voucherCompanyId,
                action: "restore",
                tableName: "vouchers",
                recordId: voucherId,
                recordIdentifier: voucherNumber,
                changes: {
                  deletedAt: { new: null },
                  voucherNumber: { old: retiredVoucherNumber(voucherNumber, voucherId), new: voucherNumber },
                  reason: { new: "balance-repair-undo" },
                },
              },
              tx
            );
          }

          // 5. Re-insert the deleted inter_company_transfers rows exactly as
          // apply recorded them.
          for (const t of run.transfers) {
            await tx.execute(sql`
              INSERT INTO inter_company_transfers
                (id, transfer_type, from_company_id, to_company_id, transfer_date, amount,
                 from_ledger_account_id, to_ledger_account_id, from_voucher_id, to_voucher_id,
                 description, source_payment_id, created_at)
              VALUES
                (${t.id}, ${t.transfer_type}, ${t.from_company_id}, ${t.to_company_id}, ${t.transfer_date}::date,
                 ${t.amount}::numeric, ${t.from_ledger_account_id}, ${t.to_ledger_account_id}, ${t.from_voucher_id},
                 ${t.to_voucher_id}, ${t.description}, ${t.source_payment_id}, ${t.created_at}::timestamp)
              ON CONFLICT (id) DO NOTHING
            `);
          }

          // 6. Revert deposit flags
          for (const s of run.deposits) {
            await tx
              .update(propertyContracts)
              .set({
                guaranteePostedToStatement: s.oldFlag,
                guaranteePostedAmount: s.oldPostedAmount.toFixed(2),
              })
              .where(and(eq(propertyContracts.id, s.contractId), eq(propertyContracts.companyId, companyId)));
          }

          await markRunUndone(tx, req, companyId, Number(repairRunId));
          counts = {
            ledgerRestored: run.ledger.length,
            entriesRemoved: run.entriesAdded.length,
            orphansRestored: run.transfers.length,
            depositsRestored: run.deposits.length,
          };
        });

        res.json(counts);
      } catch (err: unknown) {
        if (err instanceof RepairRunRefusal) {
          return res.status(409).json({ code: err.code, message: err.message });
        }
        if (err instanceof UndoOutsideCompanyError) {
          return res.status(404).json({ code: "REPAIR_SNAPSHOT_OUTSIDE_COMPANY", message: err.message });
        }
        const closed = closedPeriodErrorResponse(err);
        if (closed) return res.status(closed.status).json(closed.body);
        logger.error("[BalanceRepair] undo error:", { error: err });
        sendHttpError(res, err);
      }
    }
  );

  return registerPaymentReallocationRoutes(app);
}
