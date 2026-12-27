/**
 * SP migration routes - unique profit opening balance endpoint.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { logger } from "../../lib/logger";
import { db } from "../../db";
import { requireAuth, requireRole } from "../../auth";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { pn, getCompanyRow, logRun, trackRow } from "../../services/sp-migration/_helpers";
import { parseMoneyInput, roundCents, toMoney } from "../../lib/money";
import { validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { defined } from "@shared/defined";
import { insertCopiedLineTx } from "../../services/accounting/voucher-entry-writes/voucherEntryRepairWrites";
import { sendHttpError, UNEXPECTED_FAILURE } from "../../lib/httpHandlers";

// The handler keeps its own required/range checks and messages, so every field is optional here.
// Amounts go through parseMoneyInput, which takes a number or a numeric string; "" or null
// for a percentage or manual share means "not given".
const gcProfitOpeningInput = {
  body: z.strictObject({
    targetCompanyId: z.union([z.number(), z.string()]).nullable().optional(),
    cutoffDate: z.string().optional(),
    accumulatedProfit: z.union([z.number(), z.string()]).nullable().optional(),
    ourSplitPct: z.union([z.number(), z.string()]).nullable().optional(),
    ourShareAmount: z.union([z.number(), z.string()]).nullable().optional(),
    supplierShareAmount: z.union([z.number(), z.string()]).nullable().optional(),
    notes: z.string().nullable().optional(),
  }),
} satisfies RequestSchemas;

/**
 * A manual split is checked in posted cents: one that is off by a cent, or that only
 * balances before each share is rounded, would post an unbalanced journal.
 */
function manualSplitError(manualOurShare: number, manualSupplierShare: number, profit: number): string | null {
  const manualTotal = toMoney(roundCents(manualOurShare)).plus(roundCents(manualSupplierShare));
  if (manualTotal.eq(roundCents(profit))) return null;
  return `Our share + supplier share (${manualTotal.toFixed(2)}) must equal accumulated profit (${toMoney(roundCents(profit)).toFixed(2)}).`;
}

/** Every amount is rounded to cents once, so the two credits always equal the debit. */
function splitProfitCents(profit: number, ourPct: number, manual: [number, number] | null) {
  const profitCents = roundCents(profit);
  if (manual) return { profitCents, ourShare: roundCents(manual[0]), supplierShare: roundCents(manual[1]) };
  const ourShare = roundCents(toMoney(profitCents).times(ourPct).div(100));
  return { profitCents, ourShare, supplierShare: toMoney(profitCents).minus(ourShare).toNumber() };
}

/** Validates a manual [ourShare, supplierShare] split; returns the 400 message, or null when valid. */
function manualSplitValidationError(manualSplit: [number, number], profit: number): string | null {
  const [ourShareAmount, supplierShareAmount] = manualSplit;
  if (isNaN(ourShareAmount) || ourShareAmount < 0) return "ourShareAmount must be a non-negative number";
  if (isNaN(supplierShareAmount) || supplierShareAmount < 0) return "supplierShareAmount must be a non-negative number";
  return manualSplitError(ourShareAmount, supplierShareAmount, profit);
}

export function registerSpMigrationSalesRoutes(app: Express) {
  // The Phase 2 migration registrar owns gc-sales-readonly and gc-containers
  // earlier in application startup. Retain only the unique profit-opening route.

  // ── Profit-share opening balance ────────────────────────────────────────
  // POST /api/sp/migration/gc-profit-opening
  // Posts: Dr GC-PROFCLR (accumulated profit) / Cr GC-OURPFT (our share) + Cr GC-SUPPFT (supplier share)
  app.post(
    "/api/sp/migration/gc-profit-opening",
    requireAuth,
    requireRole("Developer"),
    validateRequest(gcProfitOpeningInput),
    async (req: Request, res: Response) => {
      try {
        const {
          targetCompanyId,
          cutoffDate,
          accumulatedProfit,
          ourSplitPct,
          ourShareAmount: ourShareAmountRaw,
          supplierShareAmount: supplierShareAmountRaw,
          notes: profitNotes,
        } = req.body ?? {};
        const targetId = parseInt(String(targetCompanyId ?? ""), 10);
        // Request values: parsed like parseFloat, and NaN (rejected below) when missing or malformed.
        const calculateProfitShares = () => {
          const profit = parseMoneyInput(accumulatedProfit)?.toNumber() ?? NaN;
          const ourPct =
            ourSplitPct !== undefined && ourSplitPct !== null && ourSplitPct !== ""
              ? (parseMoneyInput(ourSplitPct)?.toNumber() ?? NaN)
              : 50;

          // Manual split amounts take priority over the percentage when both are provided.
          const manualOurShare =
            ourShareAmountRaw !== undefined && ourShareAmountRaw !== null && ourShareAmountRaw !== ""
              ? (parseMoneyInput(ourShareAmountRaw)?.toNumber() ?? NaN)
              : null;
          return { manualOurShare, profit, ourPct };
        };
        const { manualOurShare, profit, ourPct } = calculateProfitShares();
        const buildManualSplit = () => {
          const manualSupplierShare =
            supplierShareAmountRaw !== undefined && supplierShareAmountRaw !== null && supplierShareAmountRaw !== ""
              ? (parseMoneyInput(supplierShareAmountRaw)?.toNumber() ?? NaN)
              : null;
          const manualSplit: [number, number] | null =
            manualOurShare !== null && manualSupplierShare !== null ? [manualOurShare, manualSupplierShare] : null;
          return manualSplit;
        };
        const manualSplit = buildManualSplit();
        const usingManualSplit = manualSplit !== null;

        if (!targetId) return res.status(400).json({ message: "targetCompanyId is required" });
        if (!cutoffDate) return res.status(400).json({ message: "cutoffDate is required" });
        const validateProfitResult = validateProfit(profit, res, usingManualSplit, ourPct);
        if (validateProfitResult !== undefined) return validateProfitResult;
        const manualSplitMessage = manualSplit ? manualSplitValidationError(manualSplit, profit) : null;
        if (manualSplitMessage) return res.status(400).json({ message: manualSplitMessage });

        const targetComp = await getCompanyRow(targetId);
        if (!targetComp) return res.status(404).json({ message: "Target company not found" });
        if (targetComp.company_type !== "supplier_partner")
          return res.status(400).json({ message: "Target must be a supplier_partner company" });

        const acctRows = (
          await db.execute(sql`
          SELECT sub_type, id FROM ledger_accounts
          WHERE company_id = ${targetId} AND deleted_at IS NULL
            AND sub_type IN ('gc_our_profit_share', 'gc_supplier_profit_share', 'gc_accumulated_profit_clearing')
        `)
        ).rows;
        const bySubType = new Map(acctRows.map((r) => [r.sub_type, pn(r.id)]));
        const ourAcctId = bySubType.get("gc_our_profit_share");
        const supAcctId = bySubType.get("gc_supplier_profit_share");
        const clrAcctId = bySubType.get("gc_accumulated_profit_clearing");
        const hasGcProfitShareAccounts = () => !ourAcctId || !supAcctId || !clrAcctId;
        if (hasGcProfitShareAccounts()) {
          return res.status(400).json({
            message: "GC profit-share accounts not found in target company. Run the account creation step first.",
          });
        }
        const runId = await logTarget(targetId, req, targetComp);

        const { profitCents, ourShare, supplierShare } = splitProfitCents(profit, ourPct, manualSplit);
        const splitDescLabel = usingManualSplit ? "manual split" : `${ourPct}% / ${100 - ourPct}% split`;

        // Deterministic voucher number (no timestamp) so re-running for the same
        // target + cutoff date is idempotent instead of creating a duplicate journal.
        const voucherNumber = `GC-PROFIT-OPN-${targetId}-${cutoffDate}`;
        const existing = (
          await db.execute(
            sql`SELECT id FROM vouchers WHERE company_id = ${targetId} AND voucher_number = ${voucherNumber} LIMIT 1`
          )
        ).rows[0];
        if (existing) {
          await db
            .execute(
              sql`UPDATE sp_migration_rehearsal_runs SET status = 'failed', error_message = 'Duplicate — already posted', completed_at = now() WHERE id = ${runId}`
            )
            .catch(() => undefined); // Best-effort; the duplicate is still reported as 409 below.
          return res.status(409).json({
            message: `A profit-share opening balance for ${cutoffDate} has already been posted (voucher ${voucherNumber}). Roll it back first if you need to re-post with different figures.`,
            voucherId: pn(existing.id),
            voucherNumber,
          });
        }

        const afterCommit: Array<() => Promise<void>> = [];
        const voucherId = await db.transaction(async (tx) => {
          const [vRow] = (
            await tx.execute(sql`
          INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, description, total_amount, currency, source_module)
          VALUES (${targetId}, ${voucherNumber}, 'Journal', ${cutoffDate},
                  ${`GC accumulated profit-share opening balance as of ${cutoffDate} (${splitDescLabel})${profitNotes ? " — " + profitNotes : ""}`},
                  ${profitCents.toFixed(2)}, 'USD', 'SP_MIGRATION')
          RETURNING id
        `)
          ).rows;
          const voucherId = pn(vRow.id);
          afterCommit.push(() => trackRow(runId, "vouchers", voucherId));

          const clrEntryId = await insertCopiedLineTx(tx, {
            voucherId,
            ledgerAccountId: defined(clrAcctId, "profit clearing account"),
            debitAmount: profitCents.toFixed(2),
            creditAmount: "0.00",
            narration: "Accumulated profit clearing",
          });
          afterCommit.push(() => trackRow(runId, "voucher_entries", pn(clrEntryId)));

          const ourEntryId = await insertCopiedLineTx(tx, {
            voucherId,
            ledgerAccountId: defined(ourAcctId, "our profit share account"),
            debitAmount: "0.00",
            creditAmount: ourShare.toFixed(2),
            narration: "Our profit share opening balance",
          });
          afterCommit.push(() => trackRow(runId, "voucher_entries", pn(ourEntryId)));

          const supEntryId = await insertCopiedLineTx(tx, {
            voucherId,
            ledgerAccountId: defined(supAcctId, "supplier profit share account"),
            debitAmount: "0.00",
            creditAmount: supplierShare.toFixed(2),
            narration: "Supplier profit share opening balance",
          });
          afterCommit.push(() => trackRow(runId, "voucher_entries", pn(supEntryId)));
          return voucherId;
        });
        for (const record of afterCommit) await record();

        await db.execute(sql`
          UPDATE sp_migration_rehearsal_runs SET status = 'completed', rows_created = 4, completed_at = now() WHERE id = ${runId}
        `);

        return res.json({
          success: true,
          runId,
          voucherId,
          voucherNumber,
          accumulatedProfit: profit,
          ourShare,
          supplierShare,
          ourSplitPct: ourPct,
        });
      } catch (err: unknown) {
        logger.error("[SP Migration] gc-profit-opening error:", { error: err });
        return sendHttpError(res, err, UNEXPECTED_FAILURE);
      }
    }
  );
}

function validateProfit(profit: number, res: Response, usingManualSplit: boolean, ourPct: number) {
  if (isNaN(profit) || profit < 0)
    return res.status(400).json({ message: "accumulatedProfit must be a non-negative number" });
  if (!usingManualSplit && (isNaN(ourPct) || ourPct < 0 || ourPct > 100))
    return res.status(400).json({ message: "ourSplitPct must be between 0 and 100" });
}

function logTarget(targetId: number, req: Request, targetComp: Record<string, unknown>) {
  return logRun(
    targetId,
    targetId,
    "gc_profit_opening",
    "running",
    0,
    null,
    `User: ${req.session?.userId ?? "unknown"} | Target: ${targetComp.name}`
  );
}
