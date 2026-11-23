// Extracted from ./registerFactoryAnalyticsRoutesPart3.ts
import { sql } from "drizzle-orm";
import type { handleGetFactoryAnalyticsCustomerOrderItemsStep1 } from "./handleGetFactoryAnalyticsCustomerOrderItemsStep1";

export function handleGetFactoryAnalyticsCustomerOrderItemsStep2({
  page,
  pageSize,
  companyId,
  status,
  startDate,
  endDate,
  customer,
  destination,
  location,
  item,
}: Pick<
  Extract<ReturnType<typeof handleGetFactoryAnalyticsCustomerOrderItemsStep1>, { done: false }>,
  | "page"
  | "pageSize"
  | "companyId"
  | "status"
  | "startDate"
  | "endDate"
  | "customer"
  | "destination"
  | "location"
  | "item"
>) {
  const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
  const safePageSize = Math.min(250, Math.max(25, Number.parseInt(pageSize, 10) || 100));
  const offset = (safePage - 1) * safePageSize;

  const orderFilters = [
    sql`co.company_id = ${companyId}`,
    sql`co.deleted_at IS NULL`,
    status === "all" ? sql`co.status IN ('VERIFIED', 'FINALIZED')` : sql`co.status = ${status}`,
  ];
  if (startDate) orderFilters.push(sql`co.order_date >= ${startDate}`);
  if (endDate) orderFilters.push(sql`co.order_date <= ${endDate}`);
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
  const lineFilter = itemSearch
    ? sql`regexp_replace(
            lower(COALESCE(col.article_code, '') || COALESCE(col.bale_name, '')),
            '[.\\s-]+',
            '',
            'g'
          ) LIKE ${`%${itemSearch}%`}`
    : sql`TRUE`;
  return { safePage, safePageSize, offset, orderFilters, lineFilter };
}
