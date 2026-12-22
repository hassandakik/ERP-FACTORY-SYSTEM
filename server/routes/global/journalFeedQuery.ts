import { pool } from "../../db";
import type { ColumnHeaderFilters } from "@shared/columnHeaderFilters";
import {
  globalJournalColumnFields,
  globalJournalColumnKinds,
  type GlobalJournalColumnField,
} from "@shared/globalJournalColumnHeaders";
import {
  columnFacetSql,
  columnHeaderOrder,
  columnHeaderWhere,
  facetPage,
  type HeaderBind,
  type HeaderSqlColumns,
} from "../../lib/columnHeaderSql";

export type JournalInput = {
  targetCompanyIds: number[];
  startDate?: string;
  endDate?: string;
  voucherType?: string;
  currency?: string;
  optional?: string;
  search?: string;
  page: number;
  limit: number;
  /** Header rules, applied after the toolbar scope and before COUNT/LIMIT. */
  headers?: ColumnHeaderFilters<GlobalJournalColumnField>;
  /** When set, return one page of distinct values for this field instead of rows. */
  facet?: { field: GlobalJournalColumnField; search: string; offset: number };
};

/** Header expressions over the `combined` CTE columns; all text-valued. */
const journalColumns: HeaderSqlColumns<GlobalJournalColumnField> = {
  fields: globalJournalColumnFields,
  kinds: globalJournalColumnKinds,
  expressions: {
    company: `"companyName"`,
    voucherNumber: `"voucherNumber"`,
    type: `"voucherType"`,
    date: `to_char("voucherDate", 'YYYY-MM-DD')`,
    currency: "currency",
    description: "description",
  },
};

const JOURNAL_ORDER = `LOWER("companyName") ASC, "companyId" ASC,
      CASE
        WHEN LOWER(TRIM("voucherType")) = 'payment' THEN 0
        WHEN LOWER(TRIM("voucherType")) = 'receipt' THEN 1
        WHEN LOWER(TRIM("voucherType")) = 'journal' THEN 2
        WHEN LOWER(TRIM("voucherType")) IN ('sale', 'sales') THEN 3
        WHEN LOWER(TRIM("voucherType")) = 'purchase' THEN 4
        WHEN LOWER(REPLACE(TRIM("voucherType"), ' ', '')) = 'stocktransfer' THEN 5
        WHEN LOWER(TRIM("voucherType")) = 'offload' THEN 6
        ELSE 7
      END ASC,
      CASE
        WHEN LOWER(TRIM("voucherType")) IN ('sale', 'sales') THEN 'sales'
        WHEN LOWER(REPLACE(TRIM("voucherType"), ' ', '')) = 'stocktransfer' THEN 'stock transfer'
        ELSE LOWER(TRIM("voucherType"))
      END ASC,
      "voucherDate" DESC, id DESC`;

/**
 * Runs the page, count and summary over the scoped `combined` CTE. Header rules
 * narrow only the page and count (`filtered`); the per-company debit/credit
 * summary keeps the toolbar scope, so posted totals never follow a header rule.
 */
export async function runJournalQueries(
  cte: string,
  queryParams: unknown[],
  bindHeader: HeaderBind,
  input: Pick<JournalInput, "page" | "limit" | "headers" | "facet">
) {
  const { page, limit, headers, facet } = input;
  // Positional parameters: the scope binds first, then header rules, then paging.
  const scopeValues = queryParams.slice();
  const where = headers ? columnHeaderWhere(journalColumns, headers, bindHeader, facet?.field) : "TRUE";
  const filteredCte = `${cte},
    display_rows AS (
      SELECT candidate.* FROM combined candidate
      WHERE candidate."entryType" <> 'voucher'
         OR candidate."voucherType" IS DISTINCT FROM 'Journal'
         OR NOT EXISTS (
           SELECT 1 FROM combined receipt
           WHERE receipt."entryType" = 'offload'
             AND receipt."receiptJournalId" = candidate.id
             AND receipt."companyId" = candidate."companyId"
         )
    ),
    filtered AS (SELECT * FROM display_rows WHERE ${where})`;
  if (facet) {
    const sql = `${filteredCte}, ${columnFacetSql(journalColumns, { ...facet, source: "filtered" }, bindHeader)}`;
    return facetPage((await pool.query(sql, queryParams)).rows, facet.offset);
  }
  const filteredValues = queryParams.slice();
  const pageSql = `${filteredCte}
    SELECT id, "entryType", "offloadId", "containerId", "companyId", "companyName",
      "voucherNumber", "voucherType", "isImportedPo", "voucherDate", "totalAmount",
      currency, optional, description, "deletedAt", narration
    FROM filtered
    -- Group globally before LIMIT/OFFSET, so a voucher type is not intermixed
    -- with other types from the same company across consecutive pages.
    ORDER BY ${columnHeaderOrder(journalColumns, headers)}${JOURNAL_ORDER}
    LIMIT ${bindHeader(limit)} OFFSET ${bindHeader((page - 1) * limit)}`;
  const [pageResult, countResult, summaryResult] = await Promise.all([
    pool.query(pageSql, queryParams),
    pool.query(`${filteredCte} SELECT COUNT(*)::integer AS total FROM filtered`, filteredValues),
    pool.query(
      `${cte}
      SELECT
        j."companyId" AS "companyId",
        j."companyName" AS "companyName",
        j.currency AS currency,
        COUNT(DISTINCT (j."entryType", j.id))::integer AS "voucherCount",
        COALESCE(SUM(CASE WHEN ve.debit_amount > 0 THEN ve.debit_amount ELSE 0 END), 0)::text AS "totalDebits",
        COALESCE(SUM(CASE WHEN ve.credit_amount > 0 THEN ve.credit_amount ELSE 0 END), 0)::text AS "totalCredits"
      FROM combined j
      LEFT JOIN voucher_entries ve
        ON j."entryType" = 'voucher' AND ve.voucher_id = j.id
      GROUP BY j."companyId", j."companyName", j.currency
      ORDER BY j."companyName"`,
      scopeValues
    ),
  ]);

  const total = Number(countResult.rows[0]?.total ?? 0);
  return {
    vouchers: pageResult.rows,
    total,
    page,
    totalPages: Math.ceil(total / limit),
    summary: summaryResult.rows,
  };
}

export type JournalFeedResult = Awaited<ReturnType<typeof runJournalQueries>>;

export type JournalPage = Extract<JournalFeedResult, { vouchers: unknown }>;
