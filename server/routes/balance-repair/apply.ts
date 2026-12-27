/**
 * balanceRepairRoutes: BalanceRepairApply endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { db } from "../../db";
import { requireAuth, requireRole } from "../../auth";
import { emptyBody, emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { sql } from "drizzle-orm";

import { ApplySnapshot, findOrCreateLedgerAccount } from "../../services/balance-repair/_helpers";
import { toMoney } from "../../lib/money";
import { resultRows } from "../../lib/queryResult";
import { closedPeriodErrorResponse } from "../../lib/closedPeriodError";
import { recordRepairRun } from "./repairRun";
import { RepairRunNotRecordableError } from "../../services/balance-repair/repairRun";
import type { StoredTransferRow } from "../../services/balance-repair/repairRunHelpers";
import { repairLedgerDrift } from "../../services/balance-repair/repairLedgerDrift";
import { repairMissingVoucherEntries } from "../../services/balance-repair/repairMissingVoucherEntries";
import { repairOrphanedTransferSides } from "./repairOrphanedTransferSides";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import { insertVoucherEntryIdsTx } from "../../services/accounting/voucher-entry-writes/voucherEntryWrites";

const applyInput = { query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

export function registerBalanceRepairApplyRoutes(app: Express) {
  // ── POST /api/admin/repair-balances/apply ────────────────────────────────
  app.post(
    "/api/admin/repair-balances/apply",
    requireAuth,
    requireRole("Admin"),
    validateRequest(applyInput),
    async (req: Request, res: Response) => {
      try {
        const companyId: number | undefined = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);

        const snapshot: ApplySnapshot = {
          ledgerSnapshots: [],
          voucherEntriesAdded: [],
          vouchersUndeleted: [],
          orphanedVouchersDeleted: [],
          transfersDeleted: [],
          depositSnapshots: [],
        };

        // One transaction for the whole repair: a failure part-way (for example
        // the closed-period guard refusing a voucher line) leaves nothing half
        // applied, and the snapshot only describes writes that committed.
        let voucherEntriesFixed = 0;
        let repairRunId = 0;
        // Full rows of the transfers deleted below, for the stored run record.
        const deletedTransferRows: StoredTransferRow[] = [];
        await db.transaction(async (tx) => {
          await repairLedgerDrift(tx, companyId, snapshot);

          const missingVoucherEntriesResult = await repairMissingVoucherEntries(tx, companyId);
          const { contracts, paymentsRows } = missingVoucherEntriesResult;

          const seenVouchers = new Set<number>();
          for (const row of resultRows<{
            payment_id: number;
            voucher_id: number;
            contract_id: number;
            unit_id: number | null;
            amount: string | null;
            payment_date: string;
            entry_count: string | number | null;
            voucher_deleted_at: string | null;
            cash_account_id: number | null;
            voucher_desc: string | null;
            voucher_total: string | null;
            module: string | null;
            unit_type: string | null;
          }>(paymentsRows)) {
            const vid = Number(row.voucher_id);
            if (seenVouchers.has(vid)) continue;
            const entryCount = Number(row.entry_count ?? 0);
            const isDeleted = !!row.voucher_deleted_at;
            if (entryCount > 0 && !isDeleted) continue;
            seenVouchers.add(vid);

            const cashAccId = row.cash_account_id ? Number(row.cash_account_id) : null;
            const amount = row.voucher_total ?? row.amount;
            const isShop = (row.unit_type ?? "WAREHOUSE") === "SHOP";
            const module = row.module ?? "PROPERTIES";

            // If voucher was soft-deleted, un-delete it first
            if (isDeleted) {
              snapshot.vouchersUndeleted.push({ id: vid });
              await tx.execute(
                sql`UPDATE vouchers SET deleted_at = NULL WHERE id = ${vid} AND company_id = ${companyId}`
              );
            }

            // Re-insert entries only if there are none (after potential un-delete)
            const countAfter = await tx.execute(
              sql`SELECT COUNT(*) AS cnt FROM voucher_entries WHERE voucher_id = ${vid}`
            );
            const cnt = Number(resultRows(countAfter)[0]?.cnt ?? 0);
            const restoreCashEntry = async () => {
              if (cnt === 0 && cashAccId) {
                const amtStr = toMoney(amount).toFixed(2);
                let incomeOrExpenseId: number;

                if (isShop) {
                  incomeOrExpenseId = await findOrCreateLedgerAccount(
                    tx,
                    companyId,
                    "Rent Expense - Shops",
                    "Indirect Expense",
                    "SHOP-RENT-EXP"
                  );
                } else {
                  // Pick income account name matching the module
                  const incomeAccName = rentalIncomeAccount(module);
                  incomeOrExpenseId = await findOrCreateLedgerAccount(
                    tx,
                    companyId,
                    incomeAccName,
                    "Income",
                    "RENT-INC",
                    "Indirect Income"
                  );
                }

                const narration = row.voucher_desc ?? (isShop ? `Rent paid` : `Rent received`);
                let inserted: { id: number }[];
                if (isShop) {
                  // Debit: expense, Credit: cash
                  inserted = await insertVoucherEntryIdsTx(tx, [
                    {
                      voucherId: vid,
                      ledgerAccountId: incomeOrExpenseId,
                      debitAmount: amtStr,
                      creditAmount: "0",
                      narration,
                    },
                    { voucherId: vid, ledgerAccountId: cashAccId, debitAmount: "0", creditAmount: amtStr, narration },
                  ]);
                } else {
                  // Debit: cash, Credit: income
                  inserted = await insertVoucherEntryIdsTx(tx, [
                    { voucherId: vid, ledgerAccountId: cashAccId, debitAmount: amtStr, creditAmount: "0", narration },
                    {
                      voucherId: vid,
                      ledgerAccountId: incomeOrExpenseId,
                      debitAmount: "0",
                      creditAmount: amtStr,
                      narration,
                    },
                  ]);
                }
                snapshot.voucherEntriesAdded.push(...inserted.map((r) => r.id));
              }
            };
            await restoreCashEntry();
          }

          await repairOrphanedTransferSides({ contracts }, { tx, companyId, snapshot, deletedTransferRows, req });
          voucherEntriesFixed = seenVouchers.size;

          // One stored record per run, in the same transaction: undo rebuilds
          // from it and only accepts the snapshot below if it matches.
          repairRunId = await recordRepairRun(tx, req, companyId, snapshot, deletedTransferRows);
        });

        res.json({
          ledgerFixed: snapshot.ledgerSnapshots.length,
          voucherEntriesFixed,
          orphansFixed: snapshot.transfersDeleted.length,
          depositsFixed: snapshot.depositSnapshots.length,
          repairRunId,
          snapshot,
        });
      } catch (err: unknown) {
        if (err instanceof RepairRunNotRecordableError) {
          return res.status(422).json({ code: "REPAIR_RUN_NOT_RECORDABLE", message: err.message });
        }
        const closed = closedPeriodErrorResponse(err);
        if (closed) return res.status(closed.status).json(closed.body);
        logger.error("[BalanceRepair] apply error:", { error: err });
        sendHttpError(res, err);
      }
    }
  );
}

function rentalIncomeAccount(module: string) {
  if (module === "ERP") return "Rent Income - ERP";
  if (module === "FACTORY") return "Rent Income - Factory";
  return "Rental Income";
}
