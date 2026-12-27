/**
 * SP migration routes - Target company creation, account plan and creation, session role, cash accounts and opening balances.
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
import { pn, getCompanyRow } from "../../services/sp-migration/_helpers";
import { parseMoneyInput, toMoney } from "../../lib/money";
import { registerSpMigrationGcAccountRoutes } from "./registerSpMigrationGcAccountRoutes";
import { validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { insertCopiedLineTx } from "../../services/accounting/voucher-entry-writes/voucherEntryRepairWrites";
import { sendHttpError, UNEXPECTED_FAILURE } from "../../lib/httpHandlers";

// The handlers keep their own "... is required" checks, so every field is optional here.
const createSpCompanyInput = {
  body: z.strictObject({ name: z.string().optional(), code: z.string().optional() }),
} satisfies RequestSchemas;

const openingBalanceInput = {
  body: z.strictObject({
    // parseInt(String(...)); also read by the voucher-path boundary as the company id.
    targetCompanyId: z.union([z.number(), z.string()]).nullable().optional(),
    cashAccountId: z.union([z.number(), z.string()]).nullable().optional(),
    // parseMoneyInput / toMoney take a number or a numeric string.
    amount: z.union([z.number(), z.string()]).nullable().optional(),
    date: z.string().optional(),
    narration: z.string().nullable().optional(),
    // Request identity read by the voucher-path boundary (phase5RequestIdentity).
    clientRequestId: z.string().optional(),
  }),
} satisfies RequestSchemas;

export function registerSpMigrationSetupRoutes(app: Express) {
  // ── POST /api/sp/migration/create-sp-company ─────────────────────────────
  // Creates a new supplier_partner company for the GC-LSHI migration.
  app.post(
    "/api/sp/migration/create-sp-company",
    requireAuth,
    requireRole("Developer"),
    validateRequest(createSpCompanyInput),
    async (req: Request, res: Response) => {
      try {
        const { name, code } = req.body ?? {};
        if (!name || !code) return res.status(400).json({ message: "name and code are required" });

        // Check for duplicate code
        const existing = (await db.execute(sql`SELECT id FROM companies WHERE code = ${code} LIMIT 1`)).rows[0];
        if (existing) return res.status(409).json({ message: `Company code "${code}" already exists` });

        const [row] = (
          await db.execute(sql`
        INSERT INTO companies (code, name, company_type, base_currency, active)
        VALUES (${code}, ${name}, 'supplier_partner', 'USD', true)
        RETURNING id, code, name, company_type
      `)
        ).rows;

        return res.json({ success: true, company: row });
      } catch (err: unknown) {
        logger.error("[SP Migration] create-sp-company error:", { error: err });
        return sendHttpError(res, err, UNEXPECTED_FAILURE);
      }
    }
  );

  registerSpMigrationGcAccountRoutes(app);

  // ── GET /api/sp/migration/cash-accounts ─────────────────────────────────
  // Returns Cash/Bank ledger accounts for a given SP target company.
  app.get(
    "/api/sp/migration/cash-accounts",
    requireAuth,
    requireRole("Developer"),
    async (req: Request, res: Response) => {
      try {
        const targetId = parseInt(String(req.query.targetCompanyId ?? ""), 10);
        if (!targetId) return res.status(400).json({ message: "targetCompanyId is required" });
        const rows = (
          await db.execute(sql`
        SELECT id, code, name, account_type
        FROM ledger_accounts
        WHERE company_id = ${targetId} AND account_type IN ('Cash', 'Bank') AND deleted_at IS NULL
        ORDER BY account_type, name
      `)
        ).rows;
        return res.json({ accounts: rows });
      } catch (error: unknown) {
        return sendHttpError(res, error, UNEXPECTED_FAILURE);
      }
    }
  );

  // ── POST /api/sp/migration/opening-balance ───────────────────────────────
  // Creates a Journal voucher: Dr selected Cash/Bank account → Cr SP-OPNBAL
  // Requires cashAccountId — no silent auto-pick.
  app.post(
    "/api/sp/migration/opening-balance",
    requireAuth,
    requireRole("Developer"),
    validateRequest(openingBalanceInput),
    async (req: Request, res: Response) => {
      try {
        const { targetCompanyId, cashAccountId, amount, date, narration } = req.body ?? {};
        const targetId = parseInt(String(targetCompanyId ?? ""), 10);
        const cashId = parseInt(String(cashAccountId ?? ""), 10);

        if (!targetId) return res.status(400).json({ message: "targetCompanyId is required" });
        if (!cashId)
          return res.status(400).json({ message: "cashAccountId is required — select a cash or bank account" });
        if (!amount || parseMoneyInput(amount) === null) return res.status(400).json({ message: "amount is required" });
        if (!date) return res.status(400).json({ message: "date is required" });

        const targetComp = await getCompanyRow(targetId);
        if (!targetComp) return res.status(404).json({ message: "Target company not found" });
        if (targetComp.company_type !== "supplier_partner") {
          return res.status(400).json({ message: "Target must be a supplier_partner company" });
        }

        // Verify the selected cash account belongs to target company
        const cashAcctRow = (
          await db.execute<{ id: unknown; name: unknown; account_type: string }>(sql`
        SELECT id, name, account_type FROM ledger_accounts
        WHERE id = ${cashId} AND company_id = ${targetId} AND deleted_at IS NULL LIMIT 1
      `)
        ).rows[0];
        if (!cashAcctRow) {
          return res.status(400).json({ message: "Selected cash account not found in target company" });
        }
        if (!["Cash", "Bank"].includes(cashAcctRow.account_type)) {
          return res
            .status(400)
            .json({ message: `Account "${cashAcctRow.name}" is type "${cashAcctRow.account_type}", not Cash or Bank` });
        }

        // Find SP-OPNBAL account
        const opnBalRows = (
          await db.execute(sql`
        SELECT id FROM ledger_accounts
        WHERE company_id = ${targetId} AND sub_type = 'sp_opnbal' AND deleted_at IS NULL LIMIT 1
      `)
        ).rows;
        if (!opnBalRows.length) {
          return res
            .status(400)
            .json({ message: "SP-OPNBAL account not found in target company. Run the GC migration first." });
        }
        const opnBalId = pn(opnBalRows[0].id);

        const amtStr = toMoney(amount).toFixed(2);
        const voucherNumber = `OB-${targetId}-${Date.now()}`;

        const voucherId = await db.transaction(async (tx) => {
          const [vRow] = (
            await tx.execute(sql`
        INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, description, total_amount, currency, source_module)
        VALUES (${targetId}, ${voucherNumber}, 'Journal', ${date},
                ${narration ?? "GC Opening Cash Balance"}, ${amtStr}, 'USD', 'ERP')
        RETURNING id
      `)
          ).rows;
          const voucherId = pn(vRow.id);

          const line = { voucherId, narration: narration ?? "Opening cash balance" };
          // Dr selected Cash/Bank account
          await insertCopiedLineTx(tx, { ...line, ledgerAccountId: cashId, debitAmount: amtStr, creditAmount: "0.00" });
          // Cr SP-OPNBAL
          await insertCopiedLineTx(tx, {
            ...line,
            ledgerAccountId: opnBalId,
            debitAmount: "0.00",
            creditAmount: amtStr,
          });
          return voucherId;
        });

        return res.json({ success: true, voucherId, voucherNumber, amount: amtStr, cashAccountName: cashAcctRow.name });
      } catch (err: unknown) {
        logger.error("[SP Migration] opening-balance error:", { error: err });
        return sendHttpError(res, err, UNEXPECTED_FAILURE);
      }
    }
  );

  // ── POST /api/sp/migration/rollback (extended) ───────────────────────────
  // Updated below — existing endpoint handles all tracked tables.
  // Extension: also handles voucher_entries, vouchers, ledger_accounts.
}
