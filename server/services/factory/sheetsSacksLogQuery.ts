/**
 * The Sheets & Sacks movement log read. The toolbar (period, direction, item)
 * and any column rules run in SQL before the row limit, so a rule finds every
 * matching movement of the period, not only the latest rows. Every user value
 * is a bound parameter; header fields read fixed text columns of `log_rows`.
 */
import { and, eq, gte, lt, sql, type SQL } from "drizzle-orm";
import {
  sheetsSacksLogHeaderContract,
  sheetsSacksLogHeaderFields,
  sheetsSacksLogHeaderKinds,
  type SheetsSacksLogHeaderField,
} from "@shared/sheetsSacksLogHeaders";
import { db } from "../../db";
import type { HeaderSqlColumns } from "../../lib/columnHeaderSql";
import { resultRows } from "../../lib/queryResult";
import {
  baleListFacet,
  baleListFilteredPage,
  parseBaleListHeaderRequest,
  type BaleListHeaderRequest,
} from "./baleListHeaderSql";

const DEFAULT_LIMIT = 500;
const MAX_LIMIT = 2000;

const columns: HeaderSqlColumns<SheetsSacksLogHeaderField> = {
  fields: sheetsSacksLogHeaderFields,
  kinds: sheetsSacksLogHeaderKinds,
  expressions: {
    item: "h_item",
    type: "h_type",
    action: "h_action",
    packs: "h_packs",
    pieces: "h_pieces",
    notes: "h_notes",
  },
};

export type SheetsSacksLogRequest = {
  companyId: number;
  from?: string;
  to?: string;
  action?: string;
  itemId?: number;
  limit: number;
  header: BaleListHeaderRequest<SheetsSacksLogHeaderField>;
};

const text = (value: unknown) => (typeof value === "string" && value ? value : undefined);

/** The toolbar request, or null (400) for malformed column rules or a header sort. */
export function parseSheetsSacksLogRequest(
  companyId: number,
  query: Record<string, unknown>
): SheetsSacksLogRequest | null {
  const header = parseBaleListHeaderRequest(query, sheetsSacksLogHeaderContract);
  if (!header || header.headers.sort) return null;
  const itemId = Number.parseInt(String(query.itemId ?? ""), 10);
  const action = text(query.action);
  return {
    companyId,
    from: text(query.from),
    to: text(query.to),
    action: action === "all" ? undefined : action,
    itemId: Number.isNaN(itemId) ? undefined : itemId,
    limit: Math.min(Math.max(Number.parseInt(text(query.limit) ?? "") || DEFAULT_LIMIT, 1), MAX_LIMIT),
    header,
  };
}

const col = (name: string) => sql.identifier(name);

function toolbarConditions(request: SheetsSacksLogRequest): SQL[] {
  const conditions: SQL[] = [eq(col("company_id"), request.companyId)];
  if (request.from) conditions.push(gte(col("created_at"), sql`${request.from}::date`));
  if (request.to) conditions.push(lt(col("created_at"), sql`(${request.to}::date + interval '1 day')`));
  if (request.action) conditions.push(eq(col("action"), request.action));
  if (request.itemId !== undefined) conditions.push(eq(col("item_id"), request.itemId));
  return conditions;
}

/** The toolbar-scoped movements with the text each header field matches (as the log shows it). */
function logRows(request: SheetsSacksLogRequest): SQL {
  return sql`SELECT id, company_id AS "companyId", item_id AS "itemId",
      item_name AS "itemName", item_type AS "itemType",
      action, pieces, packs,
      unit_price AS "unitPrice", total_value AS "totalValue",
      notes, created_at AS "createdAt",
      NULLIF(item_name, '') AS h_item,
      NULLIF(item_type, '') AS h_type,
      CASE action WHEN 'IN' THEN 'IN' WHEN 'OUT' THEN 'OUT' ELSE 'ADJ' END AS h_action,
      packs::text AS h_packs,
      pieces::text AS h_pieces,
      NULLIF(notes, '') AS h_notes
    FROM factory_sheets_sacks_log
    WHERE ${and(...toolbarConditions(request))}`;
}

type LogRow = Record<string, unknown>;
const withoutHeaderText = (row: LogRow) =>
  Object.fromEntries(Object.entries(row).filter(([key]) => !key.startsWith("h_")));

/**
 * The newest movements first. Without rules this is the legacy array; with
 * rules it is `{ rows, total, unfilteredTotal }` so the log can say how many
 * movements matched; a facet request returns one page of distinct values.
 */
export async function readSheetsSacksLog(request: SheetsSacksLogRequest) {
  const { header } = request;
  if (header.facet) return baleListFacet(logRows(request), columns, { ...header, facet: header.facet });
  if (!header.active) {
    const found = await db.execute(
      sql`WITH log_rows AS (${logRows(request)}) SELECT * FROM log_rows ORDER BY "createdAt" DESC, id DESC LIMIT ${request.limit}`
    );
    return resultRows<LogRow>(found).map(withoutHeaderText);
  }
  const page = await baleListFilteredPage<SheetsSacksLogHeaderField, LogRow>(logRows(request), columns, {
    headers: header.headers,
    fallback: sql`"createdAt" DESC, id DESC`,
    limit: request.limit,
    offset: 0,
  });
  return { rows: page.rows.map(withoutHeaderText), total: page.total, unfilteredTotal: page.unfilteredTotal };
}
