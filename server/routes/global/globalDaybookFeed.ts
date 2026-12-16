/**
 * Cross-company All Daybook feed. Like the company Daybook, this is a display
 * union of posted vouchers and container offload events. An offload is NOT a
 * voucher and must not create accounting entries or inflate journal debits.
 *
 * The union happens before counting/pagination, so dates, filters and page
 * totals represent the same rows as the table. Negative IDs are display-only
 * identifiers for offloads; positive IDs continue to identify vouchers.
 */
import { pool } from "../../db";
import { hasLinkedOffloadReadSchema } from "../../services/intercompany/linked-offload-read-model/linkedOffloadReadModel";
import { linkedReceiptEffectiveSql } from "../../services/intercompany/linkedReceiptEffectiveSql";
import { normalizeSearchText } from "@shared/searchNormalization";
import { operationalHistoricalSupplierGlobalExclusionSql } from "../../services/accounting/internalHistoricalSupplierRoutineVisibility";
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

type JournalInput = {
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
async function runJournalQueries(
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

type JournalFeedResult = Awaited<ReturnType<typeof runJournalQueries>>;
type JournalPage = Extract<JournalFeedResult, { vouchers: unknown }>;

/** Without a facet the feed returns one journal page; with one, a page of values. */
export async function getGlobalDaybookFeed(
  input: Omit<JournalInput, "facet"> & { facet?: undefined }
): Promise<JournalPage>;
export async function getGlobalDaybookFeed(input: JournalInput): Promise<JournalFeedResult>;
export async function getGlobalDaybookFeed(input: JournalInput): Promise<JournalFeedResult> {
  const { targetCompanyIds, startDate, endDate, voucherType, currency, optional, search } = input;

  const values: unknown[] = [targetCompanyIds];
  const bind = (value: unknown) => {
    values.push(value);
    return `$${values.length}`;
  };
  const voucherWhere: string[] = [
    "v.company_id = ANY($1::integer[])",
    "v.deleted_at IS NULL",
    // Multi-company operational All Daybook only. Do not remove posted
    // accounting rows or supplier/creditor statement entries.
    operationalHistoricalSupplierGlobalExclusionSql("v"),
  ];
  const offloadWhere: string[] = ["c.company_id = ANY($1::integer[])"];
  // Use the same receipt lifecycle and ownership rules as the company Daybook.
  const linkedDate = "COALESCE(effective.posting_date, effective.held_posting_date)";
  const linkedWhere: string[] = [
    "r.destination_company_id = ANY($1::integer[])",
    "public.ic_linked_receipt_is_active(r.id)",
    "(effective.state = 'active' OR effective.hold)",
    "NOT EXISTS (SELECT 1 FROM container_offloads existing WHERE existing.container_id = c.id)",
  ];
  // A PO import already has a posted purchase voucher. Identify it via its
  // actual company-scoped PO link, rather than inventing another transaction.
  const importedPo = `v.voucher_type IN ('Purchase', 'PurchaseOrder') AND EXISTS (
    SELECT 1 FROM purchase_orders po
    WHERE po.voucher_id = v.id AND po.company_id = v.company_id AND po.container_id IS NOT NULL
  )`;

  if (startDate) {
    const placeholder = bind(startDate);
    voucherWhere.push(`v.voucher_date >= ${placeholder}::date`);
    offloadWhere.push(`co.offloaded_at >= ${placeholder}::date`);
    linkedWhere.push(`${linkedDate} >= ${placeholder}::date`);
  }
  if (endDate) {
    const placeholder = bind(endDate);
    voucherWhere.push(`v.voucher_date <= ${placeholder}::date`);
    offloadWhere.push(`co.offloaded_at < (${placeholder}::date + INTERVAL '1 day')`);
    linkedWhere.push(`${linkedDate} <= ${placeholder}::date`);
  }
  if (voucherType && voucherType !== "all") {
    if (voucherType === "Offload" || voucherType === "Offload PO") {
      voucherWhere.push("FALSE");
    } else if (voucherType === "Import PO") {
      voucherWhere.push(importedPo);
      offloadWhere.push("FALSE");
    } else if (voucherType === "Stock Transfer" || voucherType === "StockTransfer") {
      voucherWhere.push("v.voucher_type IN ('Stock Transfer', 'StockTransfer')");
      offloadWhere.push("FALSE");
    } else {
      voucherWhere.push(`v.voucher_type = ${bind(voucherType)}`);
      offloadWhere.push("FALSE");
    }
  }
  if (currency && currency !== "all") {
    voucherWhere.push(`v.currency = ${bind(currency)}`);
    if (currency !== "USD") offloadWhere.push("FALSE");
  }
  if (optional === "active") {
    voucherWhere.push("v.optional = FALSE");
    offloadWhere.push("co.optional = FALSE");
    linkedWhere.push("effective.state = 'active'");
  } else if (optional === "optional") {
    voucherWhere.push("v.optional = TRUE");
    offloadWhere.push("co.optional = TRUE");
    linkedWhere.push("effective.state = 'suspended'");
  }
  if (search?.trim()) {
    const pattern = bind(`%${search.trim()}%`);
    const compactPattern = bind(`%${normalizeSearchText(search.trim())}%`);
    voucherWhere.push(`(
      v.voucher_number ILIKE ${pattern} OR v.description ILIKE ${pattern}
      OR REGEXP_REPLACE(LOWER(COALESCE(v.voucher_number,'')), '[^[:alnum:]]+', '', 'g') LIKE ${compactPattern}
      OR REGEXP_REPLACE(LOWER(COALESCE(v.description,'')), '[^[:alnum:]]+', '', 'g') LIKE ${compactPattern}
      OR EXISTS (
        SELECT 1 FROM purchase_orders po_search
        WHERE po_search.voucher_id = v.id AND po_search.company_id = v.company_id
        AND (po_search.po_number ILIKE ${pattern}
          OR REGEXP_REPLACE(LOWER(COALESCE(po_search.po_number,'')), '[^[:alnum:]]+', '', 'g') LIKE ${compactPattern})
      )
      OR EXISTS (
        SELECT 1 FROM voucher_entries ve_search WHERE ve_search.voucher_id = v.id
        AND (ve_search.narration ILIKE ${pattern}
          OR REGEXP_REPLACE(LOWER(COALESCE(ve_search.narration,'')), '[^[:alnum:]]+', '', 'g') LIKE ${compactPattern})
      )
    )`);
    offloadWhere.push(`(
      c.container_number ILIKE ${pattern} OR l.name ILIKE ${pattern}
      OR REGEXP_REPLACE(LOWER(COALESCE(c.container_number,'')), '[^[:alnum:]]+', '', 'g') LIKE ${compactPattern}
      OR REGEXP_REPLACE(LOWER(COALESCE(l.name,'')), '[^[:alnum:]]+', '', 'g') LIKE ${compactPattern}
      OR EXISTS (
        SELECT 1 FROM purchase_orders po_search
        WHERE po_search.container_id = c.id AND po_search.company_id = c.company_id
          AND (po_search.po_number ILIKE ${pattern}
            OR REGEXP_REPLACE(LOWER(COALESCE(po_search.po_number,'')), '[^[:alnum:]]+', '', 'g') LIKE ${compactPattern})
      )
    )`);
    linkedWhere.push(`(
      c.container_number ILIKE ${pattern} OR l.name ILIKE ${pattern}
      OR REGEXP_REPLACE(LOWER(COALESCE(c.container_number,'')), '[^[:alnum:]]+', '', 'g') LIKE ${compactPattern}
      OR REGEXP_REPLACE(LOWER(COALESCE(l.name,'')), '[^[:alnum:]]+', '', 'g') LIKE ${compactPattern}
      OR EXISTS (
        SELECT 1 FROM purchase_orders po_search
        WHERE po_search.id = t.destination_po_id AND po_search.company_id = r.destination_company_id
          AND (po_search.po_number ILIKE ${pattern}
            OR REGEXP_REPLACE(LOWER(COALESCE(po_search.po_number,'')), '[^[:alnum:]]+', '', 'g') LIKE ${compactPattern})
      )
    )`);
  }

  // Internal Supplier Partner operational reversals are not user-facing
  // Daybook transactions (the normal /api/daybook feed also excludes these).
  voucherWhere.push(
    "v.voucher_number NOT LIKE 'SP-OTW-REV-%'",
    "v.voucher_number NOT LIKE 'SP-STOCK-%'",
    "v.voucher_number NOT LIKE 'SP-OPNSTK-%'"
  );

  const includeLinkedOffloads = !offloadWhere.includes("FALSE") && (await hasLinkedOffloadReadSchema());
  const cte = `
    WITH combined AS (
      SELECT
        v.id::integer AS id,
        'voucher'::text AS "entryType",
        NULL::integer AS "offloadId",
        NULL::integer AS "receiptJournalId",
        NULL::integer AS "containerId",
        v.company_id AS "companyId",
        comp.name::text AS "companyName",
        v.voucher_number::text AS "voucherNumber",
        v.voucher_type::text AS "voucherType",
        (${importedPo}) AS "isImportedPo",
        v.voucher_date::date AS "voucherDate",
        v.total_amount::text AS "totalAmount",
        v.currency::text AS currency,
        v.optional AS optional,
        v.description::text AS description,
        v.deleted_at AS "deletedAt",
        (
          SELECT ve.narration FROM voucher_entries ve
          WHERE ve.voucher_id = v.id
            AND ve.narration IS NOT NULL AND ve.narration != ''
          ORDER BY ve.id LIMIT 1
        )::text AS narration
      FROM vouchers v
      INNER JOIN companies comp ON comp.id = v.company_id
      WHERE ${voucherWhere.join(" AND ")}
      UNION ALL
      SELECT
        (-co.id)::integer AS id,
        'offload'::text AS "entryType",
        co.id AS "offloadId",
        NULL::integer AS "receiptJournalId",
        co.container_id AS "containerId",
        c.company_id AS "companyId",
        comp.name::text AS "companyName",
        ('OFFLOAD-' || co.id)::text AS "voucherNumber",
        'Offload'::text AS "voucherType",
        FALSE AS "isImportedPo",
        co.offloaded_at::date AS "voucherDate",
        COALESCE((
          SELECT SUM(coi.total_value) FROM container_offload_items coi
          WHERE coi.offload_id = co.id
        ), 0)::text AS "totalAmount",
        'USD'::text AS currency,
        co.optional AS optional,
        (c.container_number ||
          CASE WHEN l.name IS NOT NULL AND l.name <> '' THEN ' — ' || l.name ELSE '' END)::text AS description,
        NULL::timestamp AS "deletedAt",
        NULL::text AS narration
      FROM container_offloads co
      INNER JOIN containers c ON c.id = co.container_id
      INNER JOIN companies comp ON comp.id = c.company_id
      LEFT JOIN locations l ON l.id = co.location_id
      WHERE ${offloadWhere.join(" AND ")}
      ${
        includeLinkedOffloads
          ? `
      UNION ALL
      SELECT
        (-2147483648::double precision - r.id::double precision) AS id,
        'offload'::text AS "entryType",
        (-r.id)::double precision AS "offloadId",
        r.receipt_voucher_id AS "receiptJournalId",
        c.id AS "containerId",
        r.destination_company_id AS "companyId",
        comp.name::text AS "companyName",
        ('LINKED-OFFLOAD-' || r.id)::text AS "voucherNumber",
        'Offload'::text AS "voucherType",
        FALSE AS "isImportedPo",
        ${linkedDate}::date AS "voucherDate",
        totals.value::text AS "totalAmount",
        'USD'::text AS currency,
        (effective.state = 'suspended') AS optional,
        (c.container_number || CASE WHEN l.name <> '' THEN ' — ' || l.name ELSE '' END)::text AS description,
        NULL::timestamp AS "deletedAt",
        NULL::text AS narration
      FROM intercompany_destination_receipts r
      JOIN intercompany_trades t ON t.id = r.trade_id AND t.state = 'active'
        AND t.destination_company_id = r.destination_company_id AND t.relationship_id = r.relationship_id
      JOIN containers c ON c.id = t.physical_container_id AND c.company_id = t.source_company_id
      JOIN companies comp ON comp.id = r.destination_company_id
      CROSS JOIN LATERAL (${linkedReceiptEffectiveSql}) effective
      JOIN locations l ON l.id = r.location_id AND l.company_id = r.destination_company_id
      JOIN LATERAL (
        SELECT SUM(ri.quantity) AS bales, SUM(ri.value_moved) AS value
        FROM intercompany_destination_receipt_items ri WHERE ri.receipt_id = r.id
      ) totals ON totals.bales > 0
      WHERE ${linkedWhere.join(" AND ")}
      `
          : ""
      }
    )`;

  return runJournalQueries(cte, values, bind, input);
}
