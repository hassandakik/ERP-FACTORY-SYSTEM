/**
 * Server-side column rules for the paged Stock Entry History list. Each field
 * is one of the list's group keys and reads the same fixed SQL expression the
 * grouped query selects, so a rule keeps or drops whole groups. The rule SQL
 * joins the route's toolbar conditions (bound $n parameters from its `bind`)
 * before COUNT and LIMIT/OFFSET; every user value is a bound parameter.
 */
import {
  stockEntryHistoryHeaderContract,
  stockEntryHistoryHeaderFields,
  stockEntryHistoryHeaderKinds,
  type StockEntryHistoryHeaderField,
} from "@shared/stockEntryHistoryHeaders";
import { pool } from "../../db";
import {
  columnFacetSql,
  columnHeaderWhere,
  facetPage,
  type HeaderBind,
  type HeaderSqlColumns,
} from "../../lib/columnHeaderSql";
import { parseBaleListHeaderRequest, type BaleListHeaderRequest } from "./baleListHeaderSql";

/** The group-key expressions of the history query (aliases fb, l, fw, fbp). */
const groupKeyColumns: HeaderSqlColumns<StockEntryHistoryHeaderField> = {
  fields: stockEntryHistoryHeaderFields,
  kinds: stockEntryHistoryHeaderKinds,
  expressions: {
    date: "COALESCE(fb.stock_entry_date, fb.created_at::date)::text",
    location: "COALESCE(l.name, 'Unknown')",
    worker: "COALESCE(fw.full_name, fb.worker_name)",
    product: "COALESCE(fbp.name, fb.product_name, fb.article_code, 'Unknown')",
    article: "COALESCE(fbp.article_code, fb.article_code)",
  },
};

/** The same fields read from the projected `filtered` rows of a facet query. */
const projectedColumns: HeaderSqlColumns<StockEntryHistoryHeaderField> = {
  fields: stockEntryHistoryHeaderFields,
  kinds: stockEntryHistoryHeaderKinds,
  expressions: {
    date: "h_date",
    location: "h_location",
    worker: "h_worker",
    product: "h_product",
    article: "h_article",
  },
};

export type StockEntryHistoryHeaderRequest = BaleListHeaderRequest<StockEntryHistoryHeaderField>;

/** True when the request carries column rules or asks for a facet list. */
export function hasStockEntryHistoryHeaderParams(query: Record<string, unknown>): boolean {
  return query.headerFilters !== undefined || query.headerField !== undefined;
}

/**
 * The parsed rules and facet request, or null (answer 400) for malformed rules,
 * an unknown field or a header sort: the list keeps its date and worker order.
 */
export function parseStockEntryHistoryHeaders(query: Record<string, unknown>): StockEntryHistoryHeaderRequest | null {
  const request = parseBaleListHeaderRequest(query, stockEntryHistoryHeaderContract);
  return request && !request.headers.sort ? request : null;
}

/**
 * The rule predicate over the history query's joined bale rows. A facet list
 * ignores its own field's rule so every value stays pickable.
 */
export function stockEntryHistoryHeaderWhere(request: StockEntryHistoryHeaderRequest, bind: HeaderBind): string {
  return columnHeaderWhere(groupKeyColumns, request.headers, bind, request.facet?.field);
}

/**
 * One page of distinct values of the requested field over the bales that match
 * the toolbar and every other rule. `conditions` already holds the company
 * predicate and the rule predicate; `values` are their bound parameters.
 */
export async function readStockEntryHistoryFacet(
  conditions: string[],
  values: unknown[],
  bind: HeaderBind,
  options: { companyParam: string; source: string; facet: NonNullable<StockEntryHistoryHeaderRequest["facet"]> }
) {
  const { companyParam, facet, source } = options;
  const keys = groupKeyColumns.expressions;
  const facetSql = columnFacetSql(projectedColumns, { ...facet, source: "filtered" }, bind);
  const query = `WITH filtered AS (
      SELECT ${keys.date} AS h_date, ${keys.location} AS h_location, ${keys.worker} AS h_worker,
        ${keys.product} AS h_product, ${keys.article} AS h_article
      FROM ${source} fb
      LEFT JOIN factory_workers fw ON fb.finalized_by = fw.id AND fw.company_id = ${companyParam}
      LEFT JOIN factory_bale_products fbp ON fb.product_id = fbp.id AND fbp.company_id = ${companyParam}
      LEFT JOIN locations l ON fb.erp_location_id = l.id AND l.company_id = ${companyParam}
      WHERE ${conditions.join(" AND ")}
    ), ${facetSql}`;
  const result = await pool.query(query, values);
  return facetPage(result.rows, facet.offset);
}
