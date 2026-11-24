// Extracted from ./retailCustomerRoutes.ts
import type { Express } from "express";
import { and, desc, eq, isNull, or } from "drizzle-orm";
import { z } from "zod";
import { customers } from "@shared/schema";
import { requireAuth } from "../../auth";
import { db } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import { emptyQuery, validateRequest, validatedInput, type RequestSchemas } from "../../lib/validateRequest";
import { punctuationInsensitiveSearch } from "../../lib/searchNormalization";
import { getCustomerBalance } from "../../storage/accounting/customer-balances";
import { customerService } from "../customers/customerService";
import { getCustomerAuditActor } from "../customers/customerRequestContext";
import { requireRetailCompany } from "./retailPosContext";

const customerCreateInput = {
  query: emptyQuery,
  body: z.strictObject({
    legalName: z.string().trim().min(1).max(240),
    phone: z.string().trim().max(60).optional(),
  }),
} satisfies RequestSchemas;

export function registerRetailCustomerLookupRoutes(app: Express) {
  /** Search customers by name, phone or code (empty search lists the most recent ones). */
  app.get("/api/pos/retail/customers", requireAuth, async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      const search = String(req.query.search ?? "").trim();
      const limit = Math.min(Math.max(Number(req.query.limit) || 25, 1), 50);
      const rows = await db
        .select({
          id: customers.id,
          code: customers.code,
          legalName: customers.legalName,
          phone: customers.phone,
          active: customers.active,
        })
        .from(customers)
        .where(
          and(
            eq(customers.companyId, companyId),
            isNull(customers.deletedAt),
            search
              ? or(
                  punctuationInsensitiveSearch(customers.legalName, search),
                  punctuationInsensitiveSearch(customers.phone, search),
                  punctuationInsensitiveSearch(customers.code, search)
                )
              : undefined
          )
        )
        .orderBy(desc(customers.createdAt))
        .limit(limit);
      res.json(rows);
    } catch (error) {
      res.status(400).json({ message: getErrorMessage(error) });
    }
  });

  /** Signed balance from the canonical ERP customer ledger (debit = amount owed). */
  app.get("/api/pos/retail/customers/:id/balance", requireAuth, async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      const customerId = Number(req.params.id);
      if (!Number.isInteger(customerId) || customerId <= 0) {
        return res.status(400).json({ message: "Invalid customer" });
      }
      const [owned] = await db
        .select({ id: customers.id })
        .from(customers)
        .where(and(eq(customers.id, customerId), eq(customers.companyId, companyId), isNull(customers.deletedAt)))
        .limit(1);
      if (!owned) return res.status(404).json({ message: "Customer not found" });
      res.json({ customerId, balance: await getCustomerBalance(customerId, companyId) });
    } catch (error) {
      res.status(400).json({ message: getErrorMessage(error) });
    }
  });

  /** Quick-create a customer from the POS (name required, phone optional). */
  app.post("/api/pos/retail/customers", requireAuth, validateRequest(customerCreateInput), async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      const body = validatedInput(req, customerCreateInput).body;
      // Use the canonical ERP creation path so the customer and their
      // Accounts Receivable ledger are created and linked atomically.
      // Retail POS users are authorized here by requireRetailCompany; they
      // do not need access to Accounting -> Parties to add a customer.
      const customer = await customerService.create(
        companyId,
        {
          legalName: body.legalName,
          phone: body.phone?.trim() || null,
          openingBalance: "0",
          openingBalanceSide: "Dr",
          active: true,
        },
        getCustomerAuditActor(req)
      );
      res.status(201).json({
        id: customer.id,
        code: customer.code,
        legalName: customer.legalName,
        phone: customer.phone,
        active: customer.active,
      });
    } catch (error) {
      res.status(400).json({ message: getErrorMessage(error) });
    }
  });
}
