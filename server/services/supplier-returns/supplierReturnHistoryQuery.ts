/**
 * The supplier-return batch history read: the 200 newest batches of the
 * company. Column rules run in SQL before that cap, so a rule reaches every
 * batch, and the filtered answer reports how many matched. Header fields read
 * fixed text columns of `history_rows`; every user value is a bound parameter.
 */
import { sql } from "drizzle-orm";
import type { Response } from "express";
import {
  supplierReturnHistoryHeaderContract,
  supplierReturnHistoryHeaderFields,
  supplierReturnHistoryHeaderKinds,
  type SupplierReturnHistoryHeaderField,
} from "@shared/supplierReturnHistoryHeaders";
import { db } from "../../db";
import type { HeaderSqlColumns } from "../../lib/columnHeaderSql";
import { resultRows } from "../../lib/queryResult";
import {
  baleListFacet,
  baleListFilteredPage,
  parseBaleListHeaderRequest,
  type BaleListHeaderRequest,
} from "../factory/baleListHeaderSql";

export const SUPPLIER_RETURN_HISTORY_LIMIT = 200;

const columns: HeaderSqlColumns<SupplierReturnHistoryHeaderField> = {
  fields: supplierReturnHistoryHeaderFields,
  kinds: supplierReturnHistoryHeaderKinds,
  expressions: {
    batch: "h_batch",
    date: "h_date",
    file: "h_file",
    reason: "h_reason",
    by: "h_by",
    lines: "h_lines",
    bales: "h_bales",
  },
};

export type SupplierReturnHistoryHeaderRequest = BaleListHeaderRequest<SupplierReturnHistoryHeaderField>;

/** The parsed rules, or null (answer 400) for malformed rules, unknown fields or a header sort. */
export function parseSupplierReturnHistoryHeaders(query: Record<string, unknown>) {
  const request = parseBaleListHeaderRequest(query, supplierReturnHistoryHeaderContract);
  return request && !request.headers.sort ? request : null;
}

/** Every batch of the company with the text each header field matches (as the history shows it). */
function historyRows(companyId: number) {
  return sql`SELECT b.id, b.return_date::text AS "returnDate", b.file_name AS "fileName",
           b.reason, b.created_by_name AS "createdBy", b.created_at AS "createdAt",
           b.total_quantity::text AS "totalQty", b.supplier_credit_usd::text AS "supplierCreditUsd",
           b.inventory_reduction_usd::text AS "inventoryReductionUsd",
           COUNT(l.id)::int AS "lineCount",
           '#' || b.id::text AS h_batch,
           b.return_date::text AS h_date,
           NULLIF(b.file_name, '') AS h_file,
           NULLIF(b.reason, '') AS h_reason,
           NULLIF(b.created_by_name, '') AS h_by,
           COUNT(l.id)::text AS h_lines,
           b.total_quantity::text AS h_bales
      FROM erp_supplier_return_batches b
      LEFT JOIN erp_supplier_return_lines l ON l.batch_id=b.id
     WHERE b.company_id=${companyId}
     GROUP BY b.id`;
}

type HistoryRow = Record<string, unknown>;
const shown = (row: HistoryRow) => Object.fromEntries(Object.entries(row).filter(([key]) => !key.startsWith("h_")));

/** Without rules: `{ rows }` (the 200 newest). With rules: `{ rows, total, unfilteredTotal }`. */
export async function readSupplierReturnHistory(
  companyId: number,
  header: SupplierReturnHistoryHeaderRequest,
  tablesReady: boolean
) {
  if (header.facet) {
    if (!tablesReady) return { values: [], nextOffset: null };
    return baleListFacet(historyRows(companyId), columns, { ...header, facet: header.facet });
  }
  if (!tablesReady) return header.active ? { rows: [], total: 0, unfilteredTotal: 0 } : { rows: [] };
  if (!header.active) {
    const found = await db.execute(
      sql`WITH history_rows AS (${historyRows(companyId)})
        SELECT * FROM history_rows ORDER BY id DESC LIMIT ${SUPPLIER_RETURN_HISTORY_LIMIT}`
    );
    return { rows: resultRows<HistoryRow>(found).map(shown) };
  }
  const page = await baleListFilteredPage<SupplierReturnHistoryHeaderField, HistoryRow>(
    historyRows(companyId),
    columns,
    {
      headers: header.headers,
      fallback: sql`id DESC`,
      limit: SUPPLIER_RETURN_HISTORY_LIMIT,
      offset: 0,
    }
  );
  return { rows: page.rows.map(shown), total: page.total, unfilteredTotal: page.unfilteredTotal };
}

/**
 * Answers one history request: 400 for malformed rules, otherwise the history
 * (no-store while rules or a facet list are requested). `ready` reports whether
 * the controlled return tables exist; without them there is no history.
 */
export async function sendSupplierReturnHistory(
  res: Response,
  request: { companyId: number; query: Record<string, unknown>; ready: () => Promise<boolean> }
) {
  const header = parseSupplierReturnHistoryHeaders(request.query);
  if (!header) return res.status(400).json({ message: "Invalid column filters" });
  if (header.active || header.facet) res.set("Cache-Control", "private, no-store");
  return res.json(await readSupplierReturnHistory(request.companyId, header, await request.ready()));
}
