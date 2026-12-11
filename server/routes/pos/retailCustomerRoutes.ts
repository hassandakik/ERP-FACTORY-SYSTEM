/**
 * Retail Wave 2, Track A — customers for the retail POS.
 *
 * Retail staff do not need the ERP `canAccessCustomers` permission: these endpoints
 * are retail-company scoped and reuse the existing ERP customer records where they
 * exist. Walk-in stays the default — a sale only stores a customer when the cashier
 * picked one.
 */
import { requireRetailLocationScope } from "./retailLocationAccess";
import type { Express } from "express";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { customers, retailPosPayments, retailPosSales } from "@shared/schema";
import { requireAuth } from "../../auth";
import { db } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import {
  emptyQuery,
  positiveIntParam,
  validateRequest,
  validatedInput,
  type RequestSchemas,
} from "../../lib/validateRequest";
import { loadSaleResponse } from "../../services/retail/retail-sale/retailSaleService";
import { requireRetailCompany } from "./retailPosContext";
import { registerRetailCustomerLookupRoutes } from "./registerRetailCustomerLookupRoutes";
import { registerRetailCustomerHistoryRoutes } from "./registerRetailCustomerHistoryRoutes";
import { registerRetailSalesHistoryExport } from "./retailSalesHistoryExport";
export { normalizeRetailReceiptNumber } from "./retailSaleSearchParsing";

const saleCustomerInput = {
  params: z.strictObject({ saleId: positiveIntParam }),
  query: emptyQuery,
  body: z.strictObject({ customerId: z.coerce.number().int().positive().nullable() }),
} satisfies RequestSchemas;

export function registerRetailCustomerRoutes(app: Express): void {
  registerRetailSalesHistoryExport(app);
  registerRetailCustomerLookupRoutes(app);

  registerRetailCustomerHistoryRoutes(app);

  /** Attach (or clear) a customer on an existing sale — used to correct a walk-in receipt. */
  app.post(
    "/api/pos/retail/sales/:saleId/customer",
    requireAuth,
    validateRequest(saleCustomerInput),
    async (req, res) => {
      try {
        const companyId = await requireRetailCompany(req, res);
        if (!companyId) return;
        const { params, body } = validatedInput(req, saleCustomerInput);
        const saleId = params.saleId;
        const [sale] = await db
          .select({
            id: retailPosSales.id,
            customerId: retailPosSales.customerId,
            locationId: retailPosSales.locationId,
          })
          .from(retailPosSales)
          .where(and(eq(retailPosSales.id, saleId), eq(retailPosSales.companyId, companyId)))
          .limit(1);
        if (!sale) return res.status(404).json({ message: "Retail sale not found" });
        if (!(await requireRetailLocationScope(req, res, companyId, sale.locationId))) return;
        // Customer receivable journal entries are immutable. Once a sale has posted to the
        // customer's ledger (an on-account tender, or a refund credited to their account),
        // changing its customer needs a supervised reversal/repost, not a name update.
        if (body.customerId !== sale.customerId) {
          const [creditTender] = await db
            .select({ id: retailPosPayments.id })
            .from(retailPosPayments)
            .where(
              and(
                eq(retailPosPayments.companyId, companyId),
                eq(retailPosPayments.saleId, saleId),
                inArray(retailPosPayments.method, ["credit", "store_credit"])
              )
            )
            .limit(1);
          if (creditTender)
            return res.status(409).json({
              code: "RETAIL_CREDIT_CUSTOMER_LOCKED",
              message: "Cannot change the customer on a posted credit sale; use an accounting reversal instead",
            });
        }
        let customerName = "Walk-in";
        if (body.customerId) {
          const [customer] = await db
            .select({ legalName: customers.legalName })
            .from(customers)
            .where(
              and(eq(customers.id, body.customerId), eq(customers.companyId, companyId), isNull(customers.deletedAt))
            )
            .limit(1);
          if (!customer) return res.status(404).json({ message: "Customer not found" });
          customerName = customer.legalName;
        }
        await db
          .update(retailPosSales)
          .set({ customerId: body.customerId, customerName, updatedAt: new Date() })
          .where(and(eq(retailPosSales.id, saleId), eq(retailPosSales.companyId, companyId)));
        res.json(await loadSaleResponse(companyId, saleId));
      } catch (error) {
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );
}
