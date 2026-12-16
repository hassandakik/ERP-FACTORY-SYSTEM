// Extracted from ./index.ts
import type { Express, Request, Response } from "express";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { ledgerAccounts } from "@shared/schema";
import { requireAuth, requireRole } from "../../auth";
import { db } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { logAudit } from "../helpers/_helpers";
import { canonicalAccountType } from "../../services/accounting/account/accountClassification";
import {
  SYSTEM_ACCOUNTS,
  diagnoseSystemAccounts,
  ensureSystemAccounts,
} from "../../services/accounting/system-accounts/systemAccounts";
import { runAccountingIntegrityDiagnostic } from "../../services/accounting/integrity/accountingIntegrityDiagnostic";
import { buildAccountingIntegritySummary } from "../../services/accounting/integrity/accountingIntegritySummary";
import { buildTrialBalance } from "../../services/accounting/integrity/trialBalance";
import { planFactoryFxLegacyRepair } from "../../services/factory/factory-fx-legacy-repair/factoryFxLegacyRepair";
import { getSessionUserId } from "../../lib/requestContext";

/** Accounts whose type differs from a recognised type only by case or spaces. */
async function miscasedAccounts(companyId: number) {
  const rows = await db
    .select({
      id: ledgerAccounts.id,
      code: ledgerAccounts.code,
      name: ledgerAccounts.name,
      accountType: ledgerAccounts.accountType,
    })
    .from(ledgerAccounts)
    .where(and(eq(ledgerAccounts.companyId, companyId), isNull(ledgerAccounts.deletedAt)));
  return rows
    .map((row) => ({ ...row, canonicalType: canonicalAccountType(row.accountType) }))
    .filter((row) => row.canonicalType !== row.accountType);
}

export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

// Shapes only: `confirm`, `planHash` and dates keep their handler checks and messages.
const ensureSystemAccountsInput = {
  query: emptyQuery,
  body: z.strictObject({ confirm: z.boolean().optional(), codes: z.array(z.string()).optional() }),
} satisfies RequestSchemas;

const confirmInput = {
  query: emptyQuery,
  body: z.strictObject({ confirm: z.boolean().optional() }),
} satisfies RequestSchemas;

/** Full integrity report, or its bounded summary with `?format=diagnostic`. */
async function accountingIntegrityHandler(req: Request, res: Response) {
  try {
    const companyId = req.session.currentCompanyId;
    if (!companyId) return res.status(400).json({ message: "No company selected" });
    const report = await runAccountingIntegrityDiagnostic(companyId);
    if (req.query?.format === "diagnostic") {
      res.setHeader("Cache-Control", "private, no-store");
      return res.json({ integritySummary: buildAccountingIntegritySummary(report) });
    }
    res.json(report);
  } catch (error: unknown) {
    res.status(500).json({ message: getErrorMessage(error) });
  }
}

/** Trial balance for the current company, optionally as of an ISO date. */
async function trialBalanceHandler(req: Request, res: Response) {
  try {
    const companyId = req.session.currentCompanyId;
    if (!companyId) return res.status(400).json({ message: "No company selected" });
    const asOf = typeof req.query.asOf === "string" && req.query.asOf ? req.query.asOf : null;
    if (asOf && !ISO_DATE.test(asOf)) return res.status(400).json({ message: "Invalid date" });
    res.json(await buildTrialBalance(companyId, asOf));
  } catch (error: unknown) {
    res.status(500).json({ message: getErrorMessage(error) });
  }
}

export function registerAccountingIntegrityCheckRoutes(app: Express) {
  app.get("/api/accounting/integrity", requireAuth, requireRole("Admin", "Owner"), (req, res) =>
    accountingIntegrityHandler(req, res)
  );

  app.get("/api/accounting/trial-balance", requireAuth, requireRole("Admin", "Owner"), (req, res) =>
    trialBalanceHandler(req, res)
  );

  app.get("/api/accounting/system-accounts", requireAuth, requireRole("Admin", "Owner"), async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      const statuses = await diagnoseSystemAccounts(db, companyId);
      res.json({
        definitions: SYSTEM_ACCOUNTS,
        statuses,
      });
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  app.post(
    "/api/accounting/system-accounts/ensure",
    requireAuth,
    requireRole("Admin", "Owner"),
    validateRequest(ensureSystemAccountsInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        // Creating accounts is explicit: an empty or malformed request changes nothing.
        if (req.body?.confirm !== true) return res.status(400).json({ message: "Confirmation is required" });
        const known = new Set(SYSTEM_ACCOUNTS.map((definition) => definition.code));
        const codes: unknown = req.body?.codes;
        if (codes !== undefined && (!Array.isArray(codes) || codes.some((code) => !known.has(String(code))))) {
          return res.status(400).json({ message: "Unknown system account code" });
        }
        // Wave 16 (B): the created accounts are audited in the creating transaction.
        const statuses = await db.transaction(async (tx) => {
          const result = await ensureSystemAccounts(
            tx,
            companyId,
            codes === undefined ? undefined : (codes as string[])
          );
          const created = result.filter((status) => status.state === "created");
          if (created.length > 0) {
            await logAudit(
              {
                userId: getSessionUserId(req),
                username: req.session.username || "unknown",
                companyId,
                action: "create",
                tableName: "ledger_accounts",
                recordIdentifier: "system-accounts",
                changes: { created: { new: created } },
              },
              tx
            );
          }
          return result;
        });
        res.json({ statuses });
      } catch (error: unknown) {
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

  app.get(
    "/api/accounting/account-types/normalization",
    requireAuth,
    requireRole("Admin", "Owner"),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const accounts = await miscasedAccounts(companyId);
        res.json({
          fixable: accounts.filter((account) => account.canonicalType !== null),
          unknown: accounts.filter((account) => account.canonicalType === null),
        });
      } catch (error: unknown) {
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

  // Rewrites only the spelling of a type ('EXPENSE' -> 'Expense'); a type that
  // is genuinely wrong is reported for review, never guessed.
  app.post(
    "/api/accounting/account-types/normalize",
    requireAuth,
    requireRole("Admin", "Owner"),
    validateRequest(confirmInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        if (req.body?.confirm !== true) return res.status(400).json({ message: "Confirmation is required" });
        const fixable = (await miscasedAccounts(companyId)).filter((account) => account.canonicalType !== null);
        await db.transaction(async (tx) => {
          for (const account of fixable) {
            const accountType = account.canonicalType;
            if (accountType === null) continue;
            await tx
              .update(ledgerAccounts)
              .set({ accountType })
              .where(
                and(
                  eq(ledgerAccounts.companyId, companyId),
                  inArray(ledgerAccounts.id, [account.id]),
                  eq(ledgerAccounts.accountType, account.accountType)
                )
              );
          }
          // Wave 16 (B): audited in the same transaction.
          if (fixable.length > 0) {
            await logAudit(
              {
                userId: getSessionUserId(req),
                username: req.session.username || "unknown",
                companyId,
                action: "update",
                tableName: "ledger_accounts",
                recordIdentifier: "account-type-normalization",
                changes: {
                  accountType: {
                    old: fixable.map((account) => ({ id: account.id, type: account.accountType })),
                    new: fixable.map((account) => ({ id: account.id, type: account.canonicalType })),
                  },
                },
              },
              tx
            );
          }
        });
        res.json({ normalized: fixable.length, accounts: fixable });
      } catch (error: unknown) {
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

  // Legacy factory foreign-currency lines (wave 6): the plan is read-only; the
  // apply converts only lines classified from their own voucher, at that
  // voucher's stored rate, and reports everything else.
  app.get("/api/accounting/factory-fx-repair", requireAuth, requireRole("Admin", "Owner"), async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      const useFixedHistoricalRates = req.query.fixedRates === "1";
      res.json(await planFactoryFxLegacyRepair(companyId, db, useFixedHistoricalRates));
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}
