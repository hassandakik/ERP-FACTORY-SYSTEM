import { normalizeSearchText } from "@shared/searchNormalization";
import type { Express, Request, Response } from "express";
import { and, eq } from "drizzle-orm";
import { requireAuth } from "../auth";
import { db, pool } from "../db";
import {
  ContinuousCursorError,
  continuousCursorScope,
  decodeContinuousCursor,
  encodeContinuousCursor,
} from "../lib/continuousCursor";
import { getErrorMessage } from "../lib/httpHandlers";
import { userLocations } from "@shared/schema";
import { parseMoneyInput } from "../lib/money";
import { parsePositiveInt } from "../lib/listPagination";
import {
  filterRoutineCorrection,
  ROUTINE_CORRECTION_VOUCHER_ID,
} from "../services/accounting/operationalCorrectionVisibility";
import { operationalHistoricalSupplierExclusionSql } from "../services/accounting/internalHistoricalSupplierRoutineVisibility";
import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  type DaybookCursor,
  isDaybookCursor,
  isDaybookSortCursor,
  normalizeDate,
  parsePagination,
  wantsContinuousChunk,
} from "./daybookPaginationRoutesHelpers";
import { daybookBaseCtes } from "./daybookPaginationRoutesSql";
import { retailTransferDaybookCte } from "./retailTransferDaybookSql";
import { registerRetailTransferDaybookRoutes } from "./retailTransferDaybookRoutes";
import { getActiveCompanyPermissionContext } from "../services/security/activeCompanyPermissionContext";
import { hasCostCenterErpPageAccess } from "../middleware/costCenterErpPageAccess";
import { isRetailManagerRole } from "./pos/retailCheckoutPolicy";

export function registerDaybookPaginationRoutes(app: Express): void {
  app.get("/api/daybook", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });

      let startDate = normalizeDate(req.query.startDate);
      let endDate = normalizeDate(req.query.endDate);
      if (!startDate || !endDate) {
        const end = new Date();
        const start = new Date();
        start.setDate(start.getDate() - 90);
        startDate = start.toISOString().slice(0, 10);
        endDate = end.toISOString().slice(0, 10);
      }

      const values: unknown[] = [companyId, startDate, endDate];
      const bind = (value: unknown): string => {
        values.push(value);
        return `$${values.length}`;
      };
      const voucherConditions = [
        "v.company_id = $1",
        "v.deleted_at IS NULL",
        "v.voucher_date >= $2::date",
        "v.voucher_date <= $3::date",
        "v.voucher_number NOT LIKE 'SP-OTW-REV-%'",
        "v.voucher_number NOT LIKE 'SP-STOCK-%'",
        "v.voucher_number NOT LIKE 'SP-OPNSTK-%'",
        ...(filterRoutineCorrection(companyId, req.session.currentRole)
          ? [`v.id <> ${ROUTINE_CORRECTION_VOUCHER_ID}`]
          : []),
        // This is an operational daybook projection, not the official GL.
        // Exclude only the known Oct-14 catchup batch before counting/paging.
        operationalHistoricalSupplierExclusionSql(companyId, "v"),
      ];
      const offloadConditions = [
        "c.company_id = $1",
        "co.offloaded_at >= $2::date",
        "co.offloaded_at < ($3::date + INTERVAL '1 day')",
      ];

      const voucherType = typeof req.query.voucherType === "string" ? req.query.voucherType.trim() : "";
      if (voucherType && voucherType !== "all") {
        if (voucherType === "Stock Transfer" || voucherType === "StockTransfer") {
          voucherConditions.push("v.voucher_type IN ('Stock Transfer', 'StockTransfer', 'Transfer')");
        } else voucherConditions.push(`v.voucher_type = ${bind(voucherType)}`);
      }

      const statusFilter = typeof req.query.statusFilter === "string" ? req.query.statusFilter : "all";
      if (statusFilter === "active") voucherConditions.push("v.optional = false");
      else if (statusFilter === "optional") voucherConditions.push("v.optional = true");

      const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
      if (search) {
        const param = bind(`%${search}%`);
        const compactParam = bind(`%${normalizeSearchText(search)}%`);
        voucherConditions.push(
          `(
            v.voucher_number ILIKE ${param}
            OR COALESCE(v.description, '') ILIKE ${param}
            OR COALESCE(v.location_name, '') ILIKE ${param}
            OR regexp_replace(lower(COALESCE(v.voucher_number, '')), '[^[:alnum:]]+', '', 'g') LIKE ${compactParam}
            OR regexp_replace(lower(COALESCE(v.description, '')), '[^[:alnum:]]+', '', 'g') LIKE ${compactParam}
            OR regexp_replace(lower(COALESCE(v.location_name, '')), '[^[:alnum:]]+', '', 'g') LIKE ${compactParam}
          )`
        );
      }

      const minAmount = parseMoneyInput(String(req.query.minAmount ?? ""))?.toNumber() ?? NaN;
      const maxAmount = parseMoneyInput(String(req.query.maxAmount ?? ""))?.toNumber() ?? NaN;
      if (Number.isFinite(minAmount)) {
        voucherConditions.push(`v.total_amount::numeric >= ${bind(minAmount)}`);
      }
      if (Number.isFinite(maxAmount)) {
        voucherConditions.push(`v.total_amount::numeric <= ${bind(maxAmount)}`);
      }

      const retailDocuments = req.query.retailTransfers === "1";
      const current = retailDocuments ? await getActiveCompanyPermissionContext(req) : null;
      const isPos = (current?.role ?? req.session.currentRole) === "POS";
      const ccRaw = req.query.costCenterId;
      if (ccRaw !== undefined && ccRaw !== "all") {
        const context = current ?? (await getActiveCompanyPermissionContext(req));
        if (
          !["Admin", "Owner", "Developer", "Manager"].includes(context.role) ||
          !(await hasCostCenterErpPageAccess(context.companyId, context.userId, context.role))
        ) {
          return res.status(403).json({ message: "Cost center access required" });
        }
        const ccId = Number(ccRaw);
        if (typeof ccRaw !== "string" || !Number.isSafeInteger(ccId) || ccId < 1) {
          return res.status(400).json({ message: "Invalid cost center filter" });
        }
        voucherConditions.push(`EXISTS (SELECT 1 FROM voucher_entries ve_cc
          JOIN cost_center_allocations cca ON cca.voucher_entry_id = ve_cc.id
          WHERE ve_cc.voucher_id = v.id AND cca.company_id = $1 AND cca.cost_center_id = ${bind(ccId)})`);
      }
      if (retailDocuments) offloadConditions.push("FALSE");
      let locationIds: number[] = [];
      if (isPos && req.user?.id) {
        const assignedLocations = await db
          .select({ locationId: userLocations.locationId })
          .from(userLocations)
          .where(and(eq(userLocations.userId, req.user.id), eq(userLocations.companyId, companyId)));
        locationIds = assignedLocations.map((row) => row.locationId);
        if (locationIds.length > 0) {
          voucherConditions.push(`(v.location_id IS NULL OR v.location_id = ANY(${bind(locationIds)}::int[]))`);
        }
      }

      const hideStockTransferAmountsParam = bind(isPos);
      const direction = req.query.sortOrder === "asc" ? "ASC" : "DESC";

      // Only non-POS Retail users see operational transfer documents. Restricted
      // staff must be assigned to one of the actual transfer locations.
      const retailCte =
        retailDocuments && current && !isPos && (ccRaw === undefined || ccRaw === "all")
          ? retailTransferDaybookCte(
              voucherConditions,
              isRetailManagerRole(current.role)
                ? "TRUE"
                : `EXISTS (SELECT 1 FROM user_locations ul WHERE ul.company_id = o.company_id
              AND ul.user_id = ${bind(current.userId)} AND ul.location_id IN (src.id, dst.id))`
            )
          : undefined;
      const baseCtes = daybookBaseCtes(voucherConditions, offloadConditions, hideStockTransferAmountsParam, retailCte);

      if (wantsContinuousChunk(req)) {
        const limit = Math.min(
          MAX_PAGE_SIZE,
          parsePositiveInt(req.query.limit ?? req.query.pageSize, DEFAULT_PAGE_SIZE)
        );
        const scope = continuousCursorScope("erp-daybook", {
          companyId,
          retailDocuments,
          costCenterId: typeof ccRaw === "string" ? ccRaw : null,
          transferUser: current?.userId ?? null,
          transferRole: current?.role ?? null,
          startDate,
          endDate,
          voucherType,
          statusFilter,
          search,
          minAmount: Number.isFinite(minAmount) ? minAmount : null,
          maxAmount: Number.isFinite(maxAmount) ? maxAmount : null,
          isPos,
          locationIds: [...locationIds].sort((a, b) => a - b),
          direction,
        });

        let cursor: DaybookCursor | null = null;
        if (typeof req.query.cursor === "string" && req.query.cursor.trim()) {
          const decoded = decodeContinuousCursor<unknown>(scope, req.query.cursor.trim());
          if (!isDaybookCursor(decoded)) throw new ContinuousCursorError();
          cursor = decoded;
        }

        let cursorCondition = "TRUE";
        if (cursor) {
          const dateParam = bind(cursor.sortDate);
          const rankParam = bind(cursor.typeRank);
          const idParam = bind(cursor.sortId);
          cursorCondition =
            direction === "ASC"
              ? `(sort_date > ${dateParam}::date OR (sort_date = ${dateParam}::date AND (type_rank > ${rankParam} OR (type_rank = ${rankParam} AND sort_id > ${idParam}))))`
              : `(sort_date < ${dateParam}::date OR (sort_date = ${dateParam}::date AND (type_rank > ${rankParam} OR (type_rank = ${rankParam} AND sort_id < ${idParam}))))`;
        }
        const totalExpression = cursor ? `${bind(cursor.total)}::int` : `(SELECT COUNT(*)::int FROM combined)`;
        const chunkLimitParam = bind(limit + 1);
        const reverseDirection = direction === "ASC" ? "DESC" : "ASC";
        const query = `
          WITH ${baseCtes},
          chunk_rows AS (
            SELECT *
            FROM combined
            WHERE ${cursorCondition}
            ORDER BY sort_date ${direction}, type_rank ASC, sort_id ${direction}
            LIMIT ${chunkLimitParam}
          ),
          visible_rows AS (
            SELECT *
            FROM chunk_rows
            ORDER BY sort_date ${direction}, type_rank ASC, sort_id ${direction}
            LIMIT ${limit}
          )
          SELECT
            ${totalExpression} AS total,
            COALESCE(
              (
                SELECT jsonb_agg(
                  jsonb_build_object('_type', row_type, 'data', payload)
                  ORDER BY sort_date ${direction}, type_rank ASC, sort_id ${direction}
                )
                FROM visible_rows
              ),
              '[]'::jsonb
            ) AS items,
            EXISTS(SELECT 1 FROM chunk_rows OFFSET ${limit}) AS has_more,
            (
              SELECT jsonb_build_object(
                'sortDate', sort_date::text,
                'typeRank', type_rank,
                'sortId', sort_id
              )
              FROM visible_rows
              ORDER BY sort_date ${reverseDirection}, type_rank DESC, sort_id ${reverseDirection}
              LIMIT 1
            ) AS last_cursor
        `;
        const result = await pool.query(query, values);
        const row = result.rows[0] ?? {};
        const total = cursor?.total ?? Number(row.total || 0);
        const items = Array.isArray(row.items) ? row.items : [];
        const hasMore = row.has_more === true;
        const lastCursor = row.last_cursor;
        const nextCursor =
          hasMore && isDaybookSortCursor(lastCursor)
            ? encodeContinuousCursor(scope, { ...lastCursor, total } satisfies DaybookCursor)
            : null;

        res.setHeader("X-Total-Count", String(total));
        res.setHeader("Access-Control-Expose-Headers", "X-Total-Count");
        return res.json({
          items,
          total,
          limit,
          hasMore,
          nextCursor,
          asOf: new Date().toISOString(),
          routineViewFiltered: filterRoutineCorrection(companyId, req.session.currentRole),
        });
      }

      const { page, limit, offset } = parsePagination(req);
      const limitParam = bind(limit);
      const offsetParam = bind(offset);
      const query = `
        WITH ${baseCtes},
        page_rows AS (
          SELECT *
          FROM combined
          ORDER BY sort_date ${direction}, type_rank ASC, sort_id ${direction}
          LIMIT ${limitParam} OFFSET ${offsetParam}
        )
        SELECT
          (SELECT COUNT(*)::int FROM combined) AS total,
          COALESCE(
            (
              SELECT jsonb_agg(
                jsonb_build_object('_type', row_type, 'data', payload)
                ORDER BY sort_date ${direction}, type_rank ASC, sort_id ${direction}
              )
              FROM page_rows
            ),
            '[]'::jsonb
          ) AS items
      `;

      const result = await pool.query(query, values);
      const total = Number(result.rows[0]?.total || 0);
      const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
      const items = Array.isArray(result.rows[0]?.items) ? result.rows[0].items : [];
      res.setHeader("X-Total-Count", String(total));
      res.setHeader("X-Page", String(page));
      res.setHeader("X-Page-Size", String(limit));
      res.setHeader("X-Total-Pages", String(totalPages));
      res.setHeader("Access-Control-Expose-Headers", "X-Total-Count, X-Page, X-Page-Size, X-Total-Pages");
      return res.json({
        items,
        total,
        page,
        limit,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1 && totalPages > 0,
        routineViewFiltered: filterRoutineCorrection(companyId, req.session.currentRole),
      });
    } catch (error: unknown) {
      if (error instanceof ContinuousCursorError) {
        return res.status(400).json({ message: error.message, code: error.code });
      }
      return res.status(500).json({ message: getErrorMessage(error) });
    }
  });
  registerRetailTransferDaybookRoutes(app);
}
