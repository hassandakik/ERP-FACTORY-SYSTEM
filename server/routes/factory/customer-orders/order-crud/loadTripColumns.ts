// Extracted from ./registerOrderListAndCustomerChangeRoutes.ts
import type { Request } from "express";
import { db } from "../../../../db";
import { customerOrders } from "@shared/schema";
import { type SQL, sql } from "drizzle-orm";
import { parseListPagination } from "../../../../lib/listPagination";
import { authorizeFactoryTabAccess } from "../../../../lib/factoryAccessControl";
import { resultRows } from "../../../../lib/queryResult";

// Match the dispatch dashboard's finance scope. Older installations may
// still be running physical loading without the optional financial tables.
async function invoiceTripColumns(req: Request, companyId: number): Promise<Record<string, SQL<string>>> {
  if (req.query.includeTripExtras !== "1") return {};
  const access = await authorizeFactoryTabAccess(req, "factory/invoicing", "hide_invoicing_loadings_tab");
  if (!access.allowed || !access.state.privileged || access.state.companyId !== companyId) return {};
  const [schema] = resultRows<{ ready: boolean }>(
    await db.execute(sql`
    SELECT to_regclass('public.factory_dispatch_trip_financials') IS NOT NULL
       AND to_regclass('public.factory_loading_dispatches') IS NOT NULL AS ready
  `)
  );
  if (!schema?.ready) return {};

  return {
    tripChargesTotal: sql<string>`(
      SELECT COALESCE(SUM(f.billable_charges_total), 0)::text
      FROM factory_dispatch_trip_financials f
      JOIN factory_loading_dispatches d ON d.id = f.dispatch_id
        AND d.company_id = f.company_id AND d.order_id = f.order_id
      WHERE f.company_id = ${customerOrders.companyId} AND f.order_id = ${customerOrders.id}
        AND f.status IN ('POSTED', 'CONSOLIDATED') AND d.status <> 'CANCELLED'
    )`,
  };
}

export async function loadTripColumns(req: import("express").Request, companyId: number) {
  const pagination = parseListPagination(req.query, {
    defaultPageSize: 100,
    maxPageSize: 250,
    force: req.query.profile === "summary",
  });

  const liveMasterPlan = sql`(
        ${customerOrders.status} IN ('LOADING', 'PENDING_VERIFICATION')
        AND EXISTS (
          SELECT 1 FROM factory_daybook_entries e
          WHERE e.company_id = ${customerOrders.companyId}
            AND e.reference_table = 'customer_orders'
            AND e.reference_id = ${customerOrders.id}
            AND e.tx_type = 'LOADING_CREATED'
            AND e.description LIKE 'Loading started for customer:%'
        )
      )`;

  const tripColumns = await invoiceTripColumns(req, companyId);
  return { tripColumns, liveMasterPlan, pagination };
}
