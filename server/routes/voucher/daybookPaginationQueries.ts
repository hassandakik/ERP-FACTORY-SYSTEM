// Extracted from ./daybookPaginationRoutes
import type { Request, Response } from "express";
import { visibleDaybookChargeSql } from "../../services/intercompany/retiredLocalChargeDaybook";
import { pool } from "../../db";
import {
  filterRoutineCorrection,
  ROUTINE_CORRECTION_VOUCHER_ID,
} from "../../services/accounting/operationalCorrectionVisibility";
import { operationalHistoricalSupplierExclusionSql } from "../../services/accounting/internalHistoricalSupplierRoutineVisibility";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import { parseListPagination } from "../../lib/listPagination";
import { PAGE_SIZES } from "./daybookPaginationRoutesHelpers";
import {
  costCenterFilterId,
  posAssignedLocationIds,
  queryText,
  sendDaybookPage,
} from "./daybookPaginationRoutesRequest";
import { escapeDaybookLikeLiteral } from "./daybookColumnFilterSql";
import { daybookHistoricalOtwFilter, shouldHideDaybookHistoricalOtw } from "./daybookHistoricalOtwFilter";
import { placeholder, type DaybookQueryInput } from "../../services/voucher/runDaybookChunkQuery";
import {
  type DaybookRequestFilters,
  type DaybookScope,
  queryAmount,
  offlineDaybookRow,
} from "./daybookPaginationModels";
import { sha256Hex } from "../../lib/sha256";
import {
  pushVoucherTypeCondition,
  pushStatusCondition,
  pushSearchCondition,
  pushAmountConditions,
  OFFLINE_DAYBOOK_MAX_ROWS,
} from "../../services/voucher/daybookPaginationQueries";

/** Voucher rows every daybook view starts from: $1 company, $2..$3 date range. */
export function daybookVoucherConditions(req: Request, companyId: number): string[] {
  return [
    "v.company_id = $1",
    "v.deleted_at IS NULL",
    visibleDaybookChargeSql,
    "v.voucher_date >= $2::date",
    "v.voucher_date <= $3::date",
    "v.voucher_number NOT LIKE 'SP-OTW-REV-%'",
    "v.voucher_number NOT LIKE 'SP-STOCK-%'",
    "v.voucher_number NOT LIKE 'SP-OPNSTK-%'",
    ...daybookHistoricalOtwFilter(req.query.hideHistoricalOtw),
    ...(filterRoutineCorrection(companyId, req.session.currentRole)
      ? [`v.id <> ${ROUTINE_CORRECTION_VOUCHER_ID}`]
      : []),
    // This is an operational daybook projection, not the official GL.
    // Exclude only the known Oct-14 catchup batch before counting/paging.
    operationalHistoricalSupplierExclusionSql(companyId, "v"),
  ];
}

/** Type, status, search and amount filters from the query string; every value is bound. */
export function applyDaybookRequestFilters(
  req: Request,
  voucherConditions: string[],
  offloadConditions: string[],
  values: unknown[]
): DaybookRequestFilters {
  const voucherType = queryText(req.query.voucherType);
  if (voucherType === "Offload") voucherConditions.push("v.voucher_type = 'Offload'");
  else pushVoucherTypeCondition(voucherConditions, voucherType, values);
  if (voucherType && voucherType !== "all" && voucherType !== "Offload") offloadConditions.push("FALSE");
  const statusFilter = typeof req.query.statusFilter === "string" ? req.query.statusFilter : "all";
  pushStatusCondition(voucherConditions, statusFilter);
  const search = queryText(req.query.search);
  if (search) pushSearchCondition(voucherConditions, search, values);
  const minAmount = queryAmount(req.query.minAmount);
  const maxAmount = queryAmount(req.query.maxAmount);
  pushAmountConditions(voucherConditions, minAmount, maxAmount, values);
  return {
    voucherType,
    statusFilter,
    search,
    minAmount,
    maxAmount,
    hideHistoricalOtw: shouldHideDaybookHistoricalOtw(req.query.hideHistoricalOtw),
  };
}

/**
 * Retail-document, cost-center and POS-location scope. Returns null once a
 * response has been sent (an invalid cost center).
 */
export async function applyDaybookScopeFilters(
  req: Request,
  res: Response,
  companyId: number,
  conditions: { voucherConditions: string[]; offloadConditions: string[] },
  values: unknown[]
): Promise<DaybookScope | null> {
  const retailDocuments = req.query.retailTransfers === "1";
  const current = retailDocuments ? await getActiveCompanyPermissionContext(req) : null;
  const isPos = (current?.role ?? req.session.currentRole) === "POS";
  const ccRaw = req.query.costCenterId;
  if (ccRaw !== undefined && ccRaw !== "all") {
    const ccId = await costCenterFilterId(req, res, ccRaw, current);
    if (ccId === null) return null;
    conditions.voucherConditions.push(`EXISTS (SELECT 1 FROM voucher_entries ve_cc
          JOIN cost_center_allocations cca ON cca.voucher_entry_id = ve_cc.id
          WHERE ve_cc.voucher_id = v.id AND cca.company_id = $1 AND cca.cost_center_id = ${placeholder(values.push(ccId))})`);
  }
  if (retailDocuments) conditions.offloadConditions.push("FALSE");
  let locationIds: number[] = [];
  if (isPos && req.user?.id) {
    locationIds = await posAssignedLocationIds(req.user.id, companyId);
    if (locationIds.length > 0) {
      conditions.voucherConditions.push(
        `(v.location_id IS NULL OR v.location_id = ANY(${placeholder(values.push(locationIds))}::int[]))`
      );
    }
  }
  return { retailDocuments, current, isPos, ccRaw, locationIds };
}

/** One numbered page of the combined daybook. */
export async function runDaybookPageQuery(input: DaybookQueryInput) {
  const { req, res, companyId, values, baseCtes } = input;
  const order = input.direction === "ASC" ? "ASC" : "DESC";
  const { page, limit, offset } = parseListPagination(req.query, PAGE_SIZES);
  const limitParam = placeholder(values.push(limit));
  const offsetParam = placeholder(values.push(offset));
  const headerOrder = input.headerOrder
    ? `${input.headerOrder.expression} ${input.headerOrder.direction} NULLS LAST, `
    : "";
  const query = `
        WITH ${baseCtes},
        page_rows AS (
          SELECT *
          FROM filtered
          ORDER BY ${headerOrder}sort_date ${order}, type_rank ASC, sort_id ${order}
          LIMIT ${limitParam} OFFSET ${offsetParam}
        )
        SELECT
          (SELECT COUNT(*)::int FROM filtered) AS total,
          (
            SELECT jsonb_build_object(
              'total', COUNT(*)::int,
              'active', COUNT(*) FILTER (WHERE COALESCE((payload->>'optional')::boolean, false) = false)::int,
              'optional', COUNT(*) FILTER (WHERE COALESCE((payload->>'optional')::boolean, false) = true)::int,
              'totalAmount', COALESCE(SUM((payload->>'totalAmount')::numeric), 0)
            ) FROM combined WHERE row_type = 'voucher'
          ) AS summary,
          COALESCE(
            (
              SELECT jsonb_agg(
                jsonb_build_object('_type', row_type, 'data', payload)
                ORDER BY ${headerOrder}sort_date ${order}, type_rank ASC, sort_id ${order}
              )
              FROM page_rows
            ),
            '[]'::jsonb
          ) AS items
      `;

  const result = await pool.query(query, values);
  return sendDaybookPage(req, res, { companyId, page, limit, row: result.rows[0] });
}

/**
 * One bounded, atomic Daybook capture used only by Prepare for Offline. The
 * existing request builder has already applied the normal company, date,
 * filter, role and POS-location predicates. A single SQL statement fixes the
 * count, summary and ordered rows at one database snapshot; clients never
 * reconcile independently captured numbered pages.
 */
export async function runOfflineDaybookPagesQuery(input: DaybookQueryInput) {
  const { req, res, companyId, values, baseCtes } = input;
  const order = input.direction === "ASC" ? "ASC" : "DESC";
  const pageSize = Number(req.query.pageSize);
  if (![100, 250].includes(pageSize) || input.headerOrder)
    return res.status(400).json({ message: "Unsupported offline Daybook page scope" });
  const limitParam = placeholder(values.push(OFFLINE_DAYBOOK_MAX_ROWS + 1));
  const query = `
    WITH ${baseCtes}, bounded_rows AS (
      SELECT * FROM filtered
      ORDER BY sort_date ${order}, type_rank ASC, sort_id ${order}
      LIMIT ${limitParam}
    )
    SELECT
      (SELECT COUNT(*)::int FROM filtered) AS total,
      (SELECT jsonb_build_object(
        'total', COUNT(*)::int,
        'active', COUNT(*) FILTER (WHERE COALESCE((payload->>'optional')::boolean, false) = false)::int,
        'optional', COUNT(*) FILTER (WHERE COALESCE((payload->>'optional')::boolean, false) = true)::int,
        'totalAmount', COALESCE(SUM((payload->>'totalAmount')::numeric), 0)
      ) FROM combined WHERE row_type = 'voucher') AS summary,
      COALESCE((SELECT jsonb_agg(
        jsonb_build_object('_type', row_type, 'data', payload)
        ORDER BY sort_date ${order}, type_rank ASC, sort_id ${order}
      ) FROM bounded_rows), '[]'::jsonb) AS items
  `;
  const result = await pool.query<{ total?: unknown; items?: unknown; summary?: unknown }>(query, values);
  const record = result.rows[0] ?? {};
  const total = Number(record.total ?? 0);
  if (!Number.isSafeInteger(total) || total < 0 || total > OFFLINE_DAYBOOK_MAX_ROWS)
    return res.status(413).json({ message: "Daybook scope exceeds the offline preparation limit" });
  const items: Array<Record<string, unknown> | null> = (Array.isArray(record.items) ? record.items : []).map(
    offlineDaybookRow
  );
  if (items.some((row) => row === null) || items.length !== total)
    return res.status(500).json({ message: "Daybook capture is incomplete" });
  const summary = record.summary ?? null;
  const capturedAt = new Date().toISOString();
  const revision = sha256Hex(JSON.stringify({ companyId, capturedAt, items, summary }));
  const totalPages = Math.ceil(total / pageSize);
  const pages = Array.from({ length: Math.max(1, totalPages) }, (_, index) => ({
    page: index + 1,
    limit: pageSize,
    total,
    totalPages,
    summary,
    revision,
    items: items.slice(index * pageSize, (index + 1) * pageSize),
  }));
  return res.json({
    basisVersion: "offline-daybook-pages-v1",
    companyId,
    capturedAt,
    revision,
    complete: true,
    pages,
  });
}

export async function runDaybookFacetQuery(
  input: DaybookQueryInput,
  options: { expression: string; search: string; offset: number }
) {
  const { res, values, baseCtes } = input;
  const searchCondition = options.search
    ? `LOWER(COALESCE(${options.expression}, '(blanks)')) LIKE ${placeholder(
        values.push(`%${escapeDaybookLikeLiteral(options.search.toLocaleLowerCase())}%`)
      )} ESCAPE '\\'`
    : "TRUE";
  const offsetParam = placeholder(values.push(options.offset));
  const query = `
    WITH ${baseCtes},
    distinct_values AS (
      SELECT DISTINCT NULLIF(${options.expression}, '') AS value
      FROM filtered
      WHERE ${searchCondition}
    ), facet_page AS (
      SELECT value FROM distinct_values
      ORDER BY value IS NULL, value
      LIMIT 76 OFFSET ${offsetParam}
    )
    SELECT COALESCE(jsonb_agg(value ORDER BY value IS NULL, value), '[]'::jsonb) AS values FROM facet_page
  `;
  const result = await pool.query(query, values);
  const found = Array.isArray(result.rows[0]?.values) ? result.rows[0].values : [];
  return res.json({ values: found.slice(0, 75), nextOffset: found.length > 75 ? options.offset + 75 : null });
}
