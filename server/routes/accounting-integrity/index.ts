/**
 * Accounting integrity routes (2026-10 accounting audit).
 *
 * The integrity diagnostic and the trial balance are read-only: the diagnostic
 * runs the audit's ledger checks for the current company, and the trial balance
 * reports every posted line and opening balance with any difference shown
 * explicitly, never plugged. The system-account and account-type routes report
 * by GET and change the chart of accounts only by an explicit, audited POST that
 * never alters an existing account's history.
 */

import type { Express } from "express";

import { z } from "zod";

import { requireAuth, requireRole } from "../../auth";
import { db } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import { emptyBody, emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { logAudit } from "../helpers/_helpers";
import {
  FactoryFxRepairPlanChangedError,
  applyFactoryFxLegacyRepair,
} from "../../services/factory/factory-fx-legacy-repair/factoryFxLegacyRepair";
import {
  OpeningJournalRefusal,
  applyOpeningInventoryJournal,
  planOpeningInventoryJournal,
} from "../../services/accounting/perpetualInventory/openingJournal";
import { syncFactoryStockJournalTx } from "../../services/accounting/perpetualInventory/factoryStockJournal";
import { listUnpostedFactoryInvoices } from "../../services/accounting/perpetualInventory/factoryInvoice";
import { reconcilePerpetualInventory } from "../../services/accounting/perpetualInventory/reconciliation";
import { registerAccountingIntegrityCheckRoutes, ISO_DATE } from "./registerAccountingIntegrityCheckRoutes";
import { getSessionUserId } from "../../lib/requestContext";

const factoryFxRepairApplyInput = {
  query: emptyQuery,
  body: z.strictObject({
    confirm: z.boolean().optional(),
    planHash: z.string().optional(),
    fixedRates: z.boolean().optional(),
  }),
} satisfies RequestSchemas;
const factoryStockJournalInput = { query: emptyQuery, body: emptyBody } satisfies RequestSchemas;
const perpetualInventoryApplyInput = {
  query: emptyQuery,
  body: z.strictObject({ confirm: z.boolean().optional(), effectiveFrom: z.string().optional() }),
} satisfies RequestSchemas;

export function registerAccountingIntegrityRoutes(app: Express) {
  registerAccountingIntegrityCheckRoutes(app);

  // The apply re-derives the plan in its transaction and audits it there (wave 14);
  // it needs the reviewed `planHash` (400 without it, wave 17 C) and refuses a
  // plan that changed since (409).
  app.post(
    "/api/accounting/factory-fx-repair/apply",
    requireAuth,
    requireRole("Admin", "Owner"),
    validateRequest(factoryFxRepairApplyInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        if (req.body?.confirm !== true) return res.status(400).json({ message: "Confirmation is required" });
        // The reviewed plan's hash is required (wave 17 C, owner decision 4).
        const expectedPlanHash = typeof req.body?.planHash === "string" ? req.body.planHash.trim() : "";
        if (!expectedPlanHash) {
          return res.status(400).json({
            message: "The reviewed plan's planHash is required to apply the repair",
            code: "FACTORY_FX_REPAIR_PLAN_HASH_REQUIRED",
          });
        }
        // The fixed rates are an explicit, auditable choice, never a default
        // applied to unrelated companies or current ordinary accounting.
        const useFixedHistoricalRates = req.body?.fixedRates === true;
        const plan = await applyFactoryFxLegacyRepair(companyId, {
          actor: { userId: getSessionUserId(req), username: req.session.username || "unknown" },
          expectedPlanHash,
          useFixedHistoricalRates,
        });
        res.json(plan);
      } catch (error: unknown) {
        if (error instanceof FactoryFxRepairPlanChangedError) {
          return res.status(409).json({ message: error.message, code: error.code });
        }
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

  // Perpetual-inventory cut-over (wave 8): the opening inventory journal is
  // planned read-only and applied once per company by an Owner, only when every
  // posting path is converted (PERPETUAL_INVENTORY_POSTING_READY).
  app.get(
    "/api/accounting/perpetual-inventory/opening-plan",
    requireAuth,
    requireRole("Admin", "Owner"),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const effectiveFrom = typeof req.query.effectiveFrom === "string" ? req.query.effectiveFrom : undefined;
        if (effectiveFrom !== undefined && !ISO_DATE.test(effectiveFrom)) {
          return res.status(400).json({ message: "Invalid date" });
        }
        res.json(await planOpeningInventoryJournal(companyId, effectiveFrom));
      } catch (error: unknown) {
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

  // Perpetual inventory (wave 8.4): today's factory stock journal, run now
  // (the scheduler runs it every evening).
  app.post(
    "/api/accounting/perpetual-inventory/factory-stock-journal",
    requireAuth,
    requireRole("Admin", "Owner"),
    validateRequest(factoryStockJournalInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const result = await db.transaction((tx) => syncFactoryStockJournalTx(tx, companyId));
        res.json(result);
      } catch (error: unknown) {
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

  // Perpetual inventory (wave 8.5): ledger against stock sub-ledgers, account by account.
  app.get(
    "/api/accounting/perpetual-inventory/reconciliation",
    requireAuth,
    requireRole("Admin", "Owner"),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        res.json(await reconcilePerpetualInventory(db, companyId));
      } catch (error: unknown) {
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

  // Factory invoices on or after the cut-over that carry no ledger journal
  // (a currency other than USD has no exchange rate to post at).
  app.get(
    "/api/accounting/perpetual-inventory/unposted-factory-invoices",
    requireAuth,
    requireRole("Admin", "Owner"),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        res.json(await listUnpostedFactoryInvoices(db, companyId));
      } catch (error: unknown) {
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

  app.post(
    "/api/accounting/perpetual-inventory/apply",
    requireAuth,
    requireRole("Owner"),
    validateRequest(perpetualInventoryApplyInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        if (req.body?.confirm !== true) return res.status(400).json({ message: "Confirmation is required" });
        const effectiveFrom = req.body?.effectiveFrom;
        if (typeof effectiveFrom !== "string" || !ISO_DATE.test(effectiveFrom)) {
          return res.status(400).json({ message: "Invalid date" });
        }
        // Phase 21 (B): the cut-over audit is written on the cut-over's transaction.
        const result = await applyOpeningInventoryJournal(companyId, effectiveFrom, req.session.username || "unknown", {
          auditTx: async (tx, applied) => {
            await logAudit(
              {
                userId: getSessionUserId(req),
                username: req.session.username || "unknown",
                companyId,
                action: "create",
                tableName: "gl_inventory_cutovers",
                recordIdentifier: "perpetual-inventory-cutover",
                changes: {
                  cutover: { new: { effectiveFrom, voucherId: applied.voucherId, total: applied.plan.total } },
                },
              },
              tx
            );
          },
        });
        res.json(result);
      } catch (error: unknown) {
        if (error instanceof OpeningJournalRefusal) {
          return res
            .status(error.code === "INVALID_DATE" ? 400 : 409)
            .json({ message: error.message, code: error.code });
        }
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );
}
