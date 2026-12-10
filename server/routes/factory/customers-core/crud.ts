/**
 * factoryCustomersRoutes: FactoryCustomerCrud endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { sendBoundedList } from "../../../lib/sqlListPage";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { customers, insertCustomerSchema, ledgerAccounts } from "@shared/schema";
import { eq, and, asc, count, desc, sql } from "drizzle-orm";
import { getCustomerLedgerAndMemo, splitBalanceFields } from "./customerLedgerSplit";
import { customerService } from "../../customers/customerService";
import { getCustomerAuditActor } from "../../customers/customerRequestContext";
import { registerFactoryDaybookRoutes } from "./factoryDaybookRoutes";
import { getMonetaryFxValuation } from "../../../services/accounting/monetary-fx/monetaryFxValuationService";
import { applyCurrentCustomerFxOverlay } from "../../../services/accounting/monetary-fx-report-overlay/monetaryFxReportOverlay";
import { z } from "zod";
import {
  emptyBody,
  emptyQuery,
  stringIdParams,
  validateRequest,
  type RequestSchemas,
} from "../../../lib/validateRequest";

// The handlers still re-parse with insertCustomerSchema; these schemas only
// add unknown-field rejection. companyId comes from the session on create.
const createCustomerInput = {
  query: emptyQuery,
  body: insertCustomerSchema.omit({ companyId: true }).strict(),
} satisfies RequestSchemas;

// Ids are read with parseInt, so the params stay strings. The update handler
// reads `code` for its duplicate check (insertCustomerSchema drops it). A body
// companyId is still accepted but ignored: a customer never changes company.
const updateCustomerInput = {
  params: stringIdParams,
  query: emptyQuery,
  body: insertCustomerSchema.partial().extend({ code: z.string().nullable().optional() }).strict(),
} satisfies RequestSchemas;

const customerActionInput = {
  params: stringIdParams,
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;

export function registerFactoryCustomerCrudRoutes(app: Express) {
  registerFactoryDaybookRoutes(app);
  app.get("/api/factory/customers", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });

      const scope = and(eq(customers.companyId, companyId), sql`${customers.deletedAt} IS NULL`);
      // Balances are worked out for the rows being sent only.
      const withBalances = async (page: (typeof customers.$inferSelect)[]) => {
        if (page.length === 0) return [];
        // Ledger balance from the one balance engine, plus the amounts that are
        // not yet in the ledger (unposted factory invoices, factory POS credit
        // sales, cache-only rows) as a separate memo total. `balance` keeps its
        // meaning on this page — what the customer owes including those amounts
        // — and is now explicitly ledger + not-in-ledger (`balanceBasis`).
        const figures = await getCustomerLedgerAndMemo(
          companyId,
          page.map((c) => c.id)
        );
        const customersWithBalances = page.map((customer) => ({
          ...customer,
          ...splitBalanceFields(figures.get(customer.id)),
        }));

        // Only the active company's verified posted customer balance may be
        // translated. Factory operational memo/held charges have no single
        // proven original currency and remain at their current USD book basis.
        if (Number(req.session?.currentCompanyId) === companyId) {
          try {
            const valuation = await getMonetaryFxValuation(companyId);
            return applyCurrentCustomerFxOverlay(customersWithBalances, valuation);
          } catch (error) {
            logger.error("[factory/customers] USD valuation unavailable; preserving book balances", {
              companyId,
              error,
            });
          }
        }
        return customersWithBalances;
      };
      return await sendBoundedList(req, res, {
        rows: async (limit, offset) =>
          withBalances(
            await db
              .select()
              .from(customers)
              .where(scope)
              .orderBy(asc(customers.legalName), asc(customers.id))
              .limit(limit)
              .offset(offset)
          ),
        count: async () => (await db.select({ n: count() }).from(customers).where(scope))[0]?.n ?? 0,
      });
    } catch (error: unknown) {
      logger.error("Error fetching factory customers:", { error: error });
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  app.post(
    "/api/factory/customers",
    requireAuth,
    validateRequest(createCustomerInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });

        const customer = await customerService.create(companyId, req.body, getCustomerAuditActor(req));
        res.status(201).json(customer);
      } catch (error: unknown) {
        logger.error("Error creating factory customer:", { error: error });
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );

  app.put(
    "/api/factory/customers/:id",
    requireAuth,
    validateRequest(updateCustomerInput),
    async (req: Request, res: Response) => {
      try {
        const customerId = parseInt(req.params.id);
        if (isNaN(customerId)) return res.status(400).json({ message: "Invalid customer ID" });

        const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });

        // Another company's customer answers exactly like a missing one.
        const [existing] = await db
          .select()
          .from(customers)
          .where(and(eq(customers.id, customerId), eq(customers.companyId, companyId)));
        if (!existing) return res.status(404).json({ message: "Customer not found" });

        if (req.body.code && req.body.code !== existing.code) {
          const [dup] = await db
            .select()
            .from(customers)
            .where(and(eq(customers.code, req.body.code), eq(customers.companyId, companyId)));
          if (dup) return res.status(400).json({ message: "Customer code already exists" });
        }

        const parsed = insertCustomerSchema.partial().omit({ companyId: true }).parse(req.body);
        if (parsed.ledgerAccountId !== undefined) {
          const [linkedLedger] = await db
            .select({ id: ledgerAccounts.id })
            .from(ledgerAccounts)
            .where(and(eq(ledgerAccounts.id, parsed.ledgerAccountId), eq(ledgerAccounts.companyId, companyId)))
            .limit(1);
          if (!linkedLedger) {
            return res.status(400).json({ message: "Linked ledger account must belong to the customer company" });
          }
        }
        const [updated] = await db
          .update(customers)
          .set(parsed)
          .where(and(eq(customers.id, customerId), eq(customers.companyId, companyId)))
          .returning();

        res.json(updated);
      } catch (error: unknown) {
        logger.error("Error updating factory customer:", { error: error });
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );

  app.delete(
    "/api/factory/customers/:id",
    requireAuth,
    validateRequest(customerActionInput),
    async (req: Request, res: Response) => {
      try {
        const customerId = parseInt(req.params.id);
        if (isNaN(customerId)) return res.status(400).json({ message: "Invalid customer ID" });

        const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });

        // Another company's customer answers exactly like a missing one.
        const [existing] = await db
          .select()
          .from(customers)
          .where(and(eq(customers.id, customerId), eq(customers.companyId, companyId)));
        if (!existing) return res.status(404).json({ message: "Customer not found" });

        const [deleted] = await db
          .update(customers)
          .set({ deletedAt: new Date() })
          .where(and(eq(customers.id, customerId), eq(customers.companyId, companyId)))
          .returning();

        res.json(deleted);
      } catch (error: unknown) {
        logger.error("Error deleting factory customer:", { error: error });
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );

  // RESTORE DELETED CUSTOMER
  app.post(
    "/api/factory/customers/:id/restore",
    requireAuth,
    validateRequest(customerActionInput),
    async (req: Request, res: Response) => {
      try {
        const customerId = parseInt(req.params.id);
        if (isNaN(customerId)) return res.status(400).json({ message: "Invalid customer ID" });
        const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });

        // Another company's customer answers exactly like a missing one.
        const [existing] = await db
          .select()
          .from(customers)
          .where(and(eq(customers.id, customerId), eq(customers.companyId, companyId)));
        if (!existing) return res.status(404).json({ message: "Customer not found" });

        const [restored] = await db
          .update(customers)
          .set({ deletedAt: null })
          .where(and(eq(customers.id, customerId), eq(customers.companyId, companyId)))
          .returning();

        res.json(restored);
      } catch (error: unknown) {
        logger.error("Error restoring factory customer:", { error: error });
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );

  // LIST DELETED CUSTOMERS
  app.get("/api/factory/customers/deleted", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });

      const deletedScope = and(eq(customers.companyId, companyId), sql`${customers.deletedAt} IS NOT NULL`);
      return await sendBoundedList(req, res, {
        rows: (limit, offset) =>
          db
            .select()
            .from(customers)
            .where(deletedScope)
            .orderBy(desc(customers.deletedAt), desc(customers.id))
            .limit(limit)
            .offset(offset),
        count: async () => (await db.select({ n: count() }).from(customers).where(deletedScope))[0]?.n ?? 0,
      });
    } catch (error: unknown) {
      logger.error("Error fetching deleted factory customers:", { error: error });
      res.status(400).json({ message: getErrorMessage(error) });
    }
  });
}
