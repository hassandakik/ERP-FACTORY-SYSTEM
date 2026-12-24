// Extracted from ./registerCustomerOrdersAnalyticsRoute.ts
import type { Request, Response } from "express";
import { sql } from "drizzle-orm";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";

export function buildCustomerOrdersAnalyticsQuery(req: Request, res: Response) {
  const companyId = resolveActiveCompanyId(req);
  if (!companyId) return { done: true as const, value: sendNoCompanySelected(res) };

  const {
    startDate,
    endDate,
    item,
    customer,
    destination,
    destinationExact,
    location,
    status = "all",
    includeCharges = "false",
    page = "1",
    pageSize = "50",
  } = req.query as Record<string, string>;

  if (!["LOADING", "VERIFIED", "FINALIZED", "VERIFIED_FINALIZED", "all"].includes(status)) {
    return { done: true as const, value: res.status(400).json({ message: "Invalid status filter" }) };
  }
  if (!["true", "false"].includes(includeCharges)) {
    return { done: true as const, value: res.status(400).json({ message: "Invalid includeCharges filter" }) };
  }

  const includeOrderCharges = includeCharges === "true";
  const orderChargesSql = includeOrderCharges
    ? sql`COALESCE(MAX(co.freight_amount::numeric), 0) + COALESCE(MAX(co.other_charges_total::numeric), 0)`
    : sql`0`;
  const resolveIntPage10 = () => Number.parseInt(page, 10) || 1;
  const safePage = Math.max(1, resolveIntPage10());
  const resolveMax10IntPage = () => Math.max(10, Number.parseInt(pageSize, 10) || 50);
  const safePageSize = Math.min(100, resolveMax10IntPage());
  const offset = (safePage - 1) * safePageSize;
  const orderFilters = [
    sql`co.company_id = ${companyId}`,
    sql`co.deleted_at IS NULL`,
    status === "all"
      ? sql`co.status IN ('LOADING', 'VERIFIED', 'FINALIZED')`
      : status === "VERIFIED_FINALIZED"
        ? sql`co.status IN ('VERIFIED', 'FINALIZED')`
        : sql`co.status = ${status}`,
  ];
  // The date selected at Validate Loading is the authoritative completion date.
  // Status changes and later accounting/verification entries must not move
  // this order into a different analytics period. Preserve the legacy
  // fallback for direct (non-loading) invoices without a loading date.
  const officialOrderDate = sql`CASE
        WHEN co.loading_finalized_at IS NOT NULL THEN co.loading_finalized_at::date
        WHEN co.status = 'FINALIZED' THEN COALESCE((
          SELECT fde.tx_date::date
          FROM factory_daybook_entries fde
          WHERE fde.company_id = co.company_id
            AND fde.reference_table = 'customer_orders'
            AND fde.reference_id = co.id
            AND fde.tx_type = 'ORDER_VERIFIED'
          ORDER BY fde.created_at DESC
          LIMIT 1
        ), co.finalized_at::date, co.verified_at::date, co.order_date)
        WHEN co.status = 'VERIFIED' THEN COALESCE((
          SELECT fde.tx_date::date
          FROM factory_daybook_entries fde
          WHERE fde.company_id = co.company_id
            AND fde.reference_table = 'customer_orders'
            AND fde.reference_id = co.id
            AND fde.tx_type = 'ORDER_VERIFIED'
          ORDER BY fde.created_at DESC
          LIMIT 1
        ), co.verified_at::date, co.order_date)
        ELSE co.order_date
      END`;
  if (startDate) orderFilters.push(sql`${officialOrderDate} >= ${startDate}`);
  if (endDate) orderFilters.push(sql`${officialOrderDate} <= ${endDate}`);
  if (customer?.trim()) {
    orderFilters.push(
      sql`lower(COALESCE(c.legal_name, '')) LIKE ${`%${customer.trim().toLowerCase().slice(0, 100)}%`}`
    );
  }
  if (destination?.trim()) {
    orderFilters.push(
      sql`lower(COALESCE(co.destination, '')) LIKE ${`%${destination.trim().toLowerCase().slice(0, 100)}%`}`
    );
  }
  if (location?.trim()) {
    orderFilters.push(sql`lower(COALESCE(l.name, '')) LIKE ${`%${location.trim().toLowerCase().slice(0, 100)}%`}`);
  }

  const normalizeSearch = (value: string) =>
    value
      .toLowerCase()
      .replace(/[.\s-]+/g, "")
      .slice(0, 100);
  const itemSearch = item ? normalizeSearch(item) : "";
  if (itemSearch) {
    orderFilters.push(sql`EXISTS (
          SELECT 1
          FROM customer_order_lines col_filter
          WHERE col_filter.order_id = co.id
            AND regexp_replace(
              lower(COALESCE(col_filter.article_code, '') || COALESCE(col_filter.bale_name, '')),
              '[.\\s-]+',
              '',
              'g'
            ) LIKE ${`%${itemSearch}%`}
        )`);
  }
  return {
    done: false as const,
    destinationExact,
    includeOrderCharges,
    orderChargesSql,
    safePage,
    safePageSize,
    offset,
    orderFilters,
    officialOrderDate,
  };
}
