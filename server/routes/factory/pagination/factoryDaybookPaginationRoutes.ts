import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { wantsListPagination } from "../../../lib/listPagination";
import type { Express, NextFunction, Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { factoryDaybookEntriesRelation } from "../../../services/factory/ledgerDerivedDaybook";
import { requireAuth } from "../../../auth";
import { pool } from "../../../db";
import { daybookRowFilters, factoryDaybookResultSql } from "./factoryDaybookResultSql";
import { buildProductionDaybookCtes } from "./factoryProductionDaybookProjection";
import { BONUS_VOUCHER_EXCLUSIONS_SQL_TEXT } from "../shared/bonusDaybookVoucherExclusion";
import { buildPaginationIntegrityConditions } from "../../../services/factory/daybook-source-integrity/daybookSourceIntegrity";
import { LIST_PAGE_DEFAULT_LIMIT, sendLegacyListPage } from "../../../lib/sqlListPage";
import { operationalHistoricalSupplierExclusionSql } from "../../../services/accounting/internalHistoricalSupplierRoutineVisibility";
import { factoryDaybookRequestStep1, sendFactoryDaybookPage } from "./factoryDaybookPaginationRoutesHelpers";

export function registerFactoryDaybookPaginationRoutes(app: Express): void {
  app.get("/api/factory/daybook", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    const optionsOnly = req.query.filterOptions === "true";
    const paginated = wantsListPagination(req.query);
    // Preserve the legacy array response while using the identical live projection.
    if (isUnscopedLegacyRequest(req, paginated, optionsOnly)) return next();

    try {
      const step1 = await factoryDaybookRequestStep1(req, res);
      if (step1.done) return step1.value;
      const { companyId, currentUserId, elevatedRole, ownOnly, startDate, endDate, txType, currencyCode } = step1;
      const { search, optionalStatus, minAmount, maxAmount, page, limit, offset } = step1;
      const sortDirection = req.query.sortOrder === "asc" ? "ASC" : "DESC";

      const values: unknown[] = [];
      const bind = (value: unknown): string => {
        values.push(value);
        return `$${values.length}`;
      };

      const companyParam = bind(companyId);
      const realConditions = [
        `f.company_id = ${companyParam}`,
        `f.tx_type <> 'BALE_STOCK_ENTRY'`,
        `f.tx_type NOT LIKE '%_VOIDED'`,
        `f.tx_type NOT LIKE '%_DELETED'`,
        `f.tx_type NOT IN ('LOADING_SUBMITTED','ORDER_VERIFIED','INVOICE_REVERTED','SUPPLIER_FX_TRANSFER_DELETE','WORKER_CREATED','ORDER_CANCELLED','CONTRACT_SETTLED','CONTRACT_REACTIVATED','CONTRACT_ENDED')`,
        `NOT (f.tx_type = 'PAYROLL_PAYMENT' AND COALESCE(f.amount_currency, 0) = 0)`,
        `(f.reference_table IS DISTINCT FROM 'vouchers' OR f.reference_id IS NULL OR live_voucher.id IS NOT NULL)`,
        // A Daybook delete reverses and retains the payment claim. Active view
        // excludes both sides of reversed bonuses so Daybook totals remain net zero.
        `NOT (f.tx_type IN ('PRODUCTION_TARGET_BONUS_PAYMENT','PRODUCTION_TARGET_BONUS_REVERSAL') AND EXISTS (
          SELECT 1 FROM factory_target_bonus_payments p
          WHERE p.company_id = f.company_id AND p.id = f.reference_id AND p.status = 'REVERSED'))`,
        `NOT (f.tx_type IN ('PRODUCTION_TARGET_WEEKLY_BONUS_PAYMENT','PRODUCTION_TARGET_WEEKLY_BONUS_REVERSAL') AND EXISTS (
          SELECT 1 FROM factory_target_bonus_weekly_payments p
          WHERE p.company_id = f.company_id AND p.id = f.reference_id AND p.status = 'REVERSED'))`,
        `NOT (f.tx_type IN ('PRODUCTION_TARGET_MANUAL_BONUS_PAYMENT','PRODUCTION_TARGET_MANUAL_BONUS_REVERSAL') AND EXISTS (
          SELECT 1 FROM factory_target_bonus_manual_payments p
          WHERE p.company_id = f.company_id AND p.id = f.reference_id AND p.status = 'REVERSED'))`,
        // Shared source-integrity conditions — generated from the central registry.
        // Covers all source-backed txTypes (payrolls, advances, repayments, containers,
        // mix batches, customer orders, commissions, raw stock, etc.).
        ...buildPaginationIntegrityConditions(companyParam),
      ];
      const voucherConditions = [
        `v.company_id = ${companyParam}`,
        `v.deleted_at IS NULL`,
        `v.voucher_type IN ('Payment','Receipt','Journal')`,
        operationalHistoricalSupplierExclusionSql(companyId, "v"),
        // Dedicated bonus Daybook rows represent the voucher.
        ...BONUS_VOUCHER_EXCLUSIONS_SQL_TEXT,
      ];

      if (startDate) {
        const param = bind(startDate);
        // Restrict the source table BEFORE expensive integrity joins. Its existing
        // (company_id, tx_date) index makes a single-day view inexpensive.
        // Filtering by COALESCE(live_voucher.effective_date, ...) here forced
        // a full scan and 30s statement timeouts on production.
        realConditions.push(`f.tx_date >= ${param}::date`);
        voucherConditions.push(`COALESCE(v.effective_date, v.voucher_date) >= ${param}::date`);
      }
      if (endDate) {
        const param = bind(endDate);
        realConditions.push(`f.tx_date <= ${param}::date`);
        voucherConditions.push(`COALESCE(v.effective_date, v.voucher_date) <= ${param}::date`);
      }
      if (txType) {
        const param = bind(txType);
        realConditions.push(`f.tx_type = ${param}`);
        voucherConditions.push(
          `(CASE v.voucher_type WHEN 'Payment' THEN 'PAYMENT' WHEN 'Receipt' THEN 'RECEIPT' ELSE 'JOURNAL' END) = ${param}`
        );
      }
      if (currencyCode) {
        const param = bind(currencyCode);
        realConditions.push(`f.currency_code = ${param}`);
        voucherConditions.push(`v.currency = ${param}`);
      }

      restrictDaybookScope();

      const canSeeSynthetic = elevatedRole && !ownOnly;
      voucherConditions.push(`${bind(canSeeSynthetic)}::boolean`);
      voucherConditions.push(
        `NOT EXISTS (SELECT 1 FROM factory_daybook_entries captured WHERE captured.company_id = v.company_id AND captured.reference_table = 'vouchers' AND captured.reference_id = v.id)`
      );

      const outerConditions = daybookRowFilters({ search, optionalStatus, minAmount, maxAmount }, bind);

      // Without a post-deduplication filter, keeping the newest invoice per
      // reference cannot add or remove a transaction type.
      const typesOnly = optionsOnly && outerConditions.length === 1;
      const includeProduction = resolveIncludeProduction(txType, currencyCode);
      const productionCtes = includeProduction
        ? buildProductionDaybookCtes(
            { companyParam, bind, startDate, endDate, currentUserId, elevatedRole, ownOnly },
            typesOnly
          )
        : "";
      // A legacy caller (no pagination parameter) gets the first page as a plain
      // array, cut in SQL rather than after loading every row.
      const pageBounds = daybookPageBounds(paginated, limit, offset);
      const limitParam = optionsOnly ? null : bind(pageBounds.limit);
      const offsetParam = optionsOnly ? null : bind(pageBounds.offset);

      // Ledger-derived families come from their vouchers (audit 4.6); see ledgerDerivedDaybook.ts.
      const daybookEntries = factoryDaybookEntriesRelation();
      const query = `
          WITH ${productionCtes ? `${productionCtes},` : ""}
          real_rows AS (
            SELECT
              f.id,
              f.company_id AS "companyId",
              f.tx_date::text AS "txDate",
              f.tx_type AS "txType",
              f.reference_id AS "referenceId",
              f.reference_table AS "referenceTable",
              CASE
                WHEN f.reference_table = 'vouchers' AND live_voucher.id IS NOT NULL
                  THEN COALESCE(live_voucher.description, live_voucher.voucher_type || ' voucher #' || live_voucher.voucher_number)
                WHEN f.tx_type = 'OFFLOAD_RAW_STOCK'
                  AND offload_container.id IS NOT NULL
                  AND NULLIF(BTRIM(offload_supplier.name), '') IS NOT NULL
                  AND POSITION(':' IN f.description) > 0
                  THEN
                    'Offloaded container ' || offload_container.container_number ||
                    ' - ' || BTRIM(offload_supplier.name) ||
                    SUBSTRING(f.description FROM POSITION(':' IN f.description))
                ELSE f.description
              END AS description,
              f.meta_json AS "metaJson",
              f.currency_code AS "currencyCode",
              CASE
                WHEN f.reference_table = 'vouchers' AND live_voucher.id IS NOT NULL THEN trim_scale(live_voucher.total_amount)::text
                ELSE f.amount_currency::text
              END AS "amountCurrency",
              CASE
                WHEN f.reference_table = 'vouchers' AND live_voucher.id IS NOT NULL
                  THEN trim_scale(COALESCE(NULLIF(live_voucher.exchange_rate, 0), 1))::text
                ELSE f.fx_rate_to_usd::text
              END AS "fxRateToUsd",
              CASE
                WHEN f.reference_table = 'vouchers' AND live_voucher.id IS NOT NULL THEN
                  CASE
                    WHEN COALESCE(live_voucher.currency, 'USD') = 'USD' THEN trim_scale(live_voucher.total_amount)::text
                    ELSE trim_scale(ROUND(live_voucher.total_amount * COALESCE(NULLIF(live_voucher.exchange_rate, 0), 1), 2))::text
                  END
                ELSE f.amount_usd::text
              END AS "amountUsd",
              CASE
                WHEN f.reference_table = 'vouchers' AND live_voucher.id IS NOT NULL
                  THEN COALESCE(live_voucher.effective_date, f.effective_date)::text
                ELSE f.effective_date::text
              END AS "effectiveDate",
              f.created_at AS "createdAt",
              f.created_by AS "createdBy",
              CASE
                WHEN f.reference_table = 'vouchers' AND live_voucher.id IS NOT NULL THEN COALESCE(live_voucher.optional, false)
                ELSE false
              END AS optional,
              CASE
                WHEN f.reference_table = 'vouchers' AND live_voucher.id IS NOT NULL THEN live_voucher.voucher_number
                ELSE NULL
              END AS "voucherNumber",
              COALESCE(
                CASE WHEN f.reference_table = 'vouchers' AND live_voucher.id IS NOT NULL THEN live_voucher.effective_date ELSE f.effective_date END,
                f.tx_date
              ) AS sort_date
            FROM ${daybookEntries} f
            -- Limit the lookup to its unique voucher key. With the many source
            -- integrity predicates, a plain outer join can rescan all vouchers
            -- for each entry when the planner underestimates the surviving rows.
            LEFT JOIN LATERAL (
              SELECT v.* FROM vouchers v
              WHERE f.reference_table = 'vouchers' AND v.id = f.reference_id
                AND v.company_id = f.company_id AND v.deleted_at IS NULL
              LIMIT 1
            ) live_voucher ON TRUE
            LEFT JOIN factory_raw_stock offload_raw_stock
              ON f.tx_type = 'OFFLOAD_RAW_STOCK'
             AND offload_raw_stock.id = f.reference_id
             AND offload_raw_stock.company_id = f.company_id
            LEFT JOIN factory_containers offload_container
              ON offload_container.id = offload_raw_stock.container_id
             AND offload_container.company_id = f.company_id
            LEFT JOIN factory_suppliers offload_supplier
              ON offload_supplier.id = offload_container.supplier_id
             AND offload_supplier.company_id = f.company_id
            WHERE ${realConditions.join(" AND ")}
          ),
          synthetic_rows AS (
            SELECT
              -v.id AS id,
              v.company_id AS "companyId",
              COALESCE(v.effective_date, v.voucher_date)::text AS "txDate",
              CASE v.voucher_type WHEN 'Payment' THEN 'PAYMENT' WHEN 'Receipt' THEN 'RECEIPT' ELSE 'JOURNAL' END AS "txType",
              v.id AS "referenceId",
              'vouchers'::text AS "referenceTable",
              COALESCE(v.description, v.voucher_type || ' voucher #' || v.voucher_number) AS description,
              NULL::text AS "metaJson",
              v.currency AS "currencyCode",
              trim_scale(v.total_amount)::text AS "amountCurrency",
              trim_scale(COALESCE(NULLIF(v.exchange_rate, 0), 1))::text AS "fxRateToUsd",
              CASE
                WHEN COALESCE(v.currency, 'USD') = 'USD' THEN trim_scale(v.total_amount)::text
                ELSE trim_scale(ROUND(v.total_amount * COALESCE(NULLIF(v.exchange_rate, 0), 1), 2))::text
              END AS "amountUsd",
              v.effective_date::text AS "effectiveDate",
              v.created_at AS "createdAt",
              NULL::text AS "createdBy",
              COALESCE(v.optional, false) AS optional,
              v.voucher_number AS "voucherNumber",
              COALESCE(v.effective_date, v.voucher_date) AS sort_date
            FROM vouchers v
            WHERE ${voucherConditions.join(" AND ")}
          ),
          ${factoryDaybookResultSql({ companyParam, typesOnly, optionsOnly, includeProduction, outerConditions, sortDirection, limitParam, offsetParam })}
        `;

      const result = await pool.query(query, values);
      return await sendDaybookResults(res, result.rows, { companyId, page, limit, optionsOnly, paginated });

      function restrictDaybookScope() {
        if (!elevatedRole && currentUserId) {
          realConditions.push(`f.created_by = ${bind(currentUserId)}`);
        } else if (ownOnly && currentUserId) {
          const param = bind(currentUserId);
          realConditions.push(`(f.created_by = ${param} OR f.created_by IS NULL)`);
        }
      }
    } catch (error: unknown) {
      return sendHttpError(res, error);
    }
  });
}

function resolveIncludeProduction(txType: string | undefined, currencyCode: string | undefined) {
  return (!txType || txType === "BALE_STOCK_ENTRY") && (!currencyCode || currencyCode === "USD");
}

function isUnscopedLegacyRequest(req: Request, paginated: boolean, optionsOnly: boolean) {
  return !paginated && !optionsOnly && !resolveActiveCompanyId(req);
}
function daybookPageBounds(paginated: boolean, limit: number, offset: number) {
  return paginated ? { limit, offset } : { limit: LIST_PAGE_DEFAULT_LIMIT, offset: 0 };
}

async function sendDaybookResults(
  res: Response,
  rows: Array<{ txType?: string; items?: unknown; total?: unknown }>,
  {
    companyId,
    page,
    limit,
    optionsOnly,
    paginated,
  }: { companyId: number; page: number; limit: number; optionsOnly: boolean; paginated: boolean }
) {
  // Lightweight filter metadata: same company, date, permissions and source
  // integrity rules as the paginated Daybook, without returning full rows.
  if (optionsOnly) {
    return res.json({ types: rows.map((row) => row.txType) });
  }
  if (!paginated) {
    return sendLegacyListPage(res, Array.isArray(rows[0]?.items) ? rows[0].items : [], {
      limit: LIST_PAGE_DEFAULT_LIMIT,
      total: Number(rows[0]?.total || 0),
    });
  }
  return await sendFactoryDaybookPage(res, rows, { companyId, page, limit });
}
