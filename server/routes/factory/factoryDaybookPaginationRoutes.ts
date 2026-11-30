import { normalizeSearchText } from "@shared/searchNormalization";
import type { Express, NextFunction, Request, Response } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { requireAuth } from "../../auth";
import { pool } from "../../db";
import { buildProductionDaybookCtes } from "./factoryProductionDaybookProjection";
import { buildPaginationIntegrityConditions } from "../../services/factory/daybookSourceIntegrity";
import { operationalHistoricalSupplierExclusionSql } from "../../services/accounting/internalHistoricalSupplierRoutineVisibility";
import {
  factoryDaybookRequestStep1,
  sendFactoryDaybookPage,
  wantsPagination,
} from "./factoryDaybookPaginationRoutesHelpers";

export function registerFactoryDaybookPaginationRoutes(app: Express): void {
  app.get("/api/factory/daybook", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    const filterOptionsOnly = req.query.filterOptions === "true";
    const paginated = wantsPagination(req);
    // Preserve the legacy array response while using the identical live projection.
    if (!paginated && !filterOptionsOnly && !req.session.factoryCompanyId && !req.session.currentCompanyId)
      return next();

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
        // Dedicated bonus Daybook rows represent the voucher. Do not display
        // another synthetic voucher row that would bypass the bonus reversal action.
        `NOT EXISTS (SELECT 1 FROM factory_target_bonus_payments p WHERE p.company_id = v.company_id
          AND (p.payment_voucher_id = v.id OR p.reversal_voucher_id = v.id))`,
        `NOT EXISTS (SELECT 1 FROM factory_target_bonus_weekly_payments p WHERE p.company_id = v.company_id
          AND (p.payment_voucher_id = v.id OR p.reversal_voucher_id = v.id))`,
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

      if (!elevatedRole && currentUserId) {
        realConditions.push(`f.created_by = ${bind(currentUserId)}`);
      } else if (ownOnly && currentUserId) {
        const param = bind(currentUserId);
        realConditions.push(`(f.created_by = ${param} OR f.created_by IS NULL)`);
      }

      const canSeeSynthetic = elevatedRole && !ownOnly;
      voucherConditions.push(`${bind(canSeeSynthetic)}::boolean`);
      voucherConditions.push(
        `NOT EXISTS (SELECT 1 FROM factory_daybook_entries captured WHERE captured.company_id = v.company_id AND captured.reference_table = 'vouchers' AND captured.reference_id = v.id)`
      );

      const outerConditions = [`dedup_rank = 1`];
      if (search) {
        const param = bind(`%${search}%`);
        const compactParam = bind(`%${normalizeSearchText(search)}%`);
        outerConditions.push(
          `(
            description ILIKE ${param}
            OR "txType" ILIKE ${param}
            OR regexp_replace(lower(COALESCE(description, '')), '[^[:alnum:]]+', '', 'g') LIKE ${compactParam}
            OR regexp_replace(lower(COALESCE("txType", '')), '[^[:alnum:]]+', '', 'g') LIKE ${compactParam}
          )`
        );
      }
      if (optionalStatus === "exclude") outerConditions.push(`optional = false`);
      else if (optionalStatus === "only") outerConditions.push(`optional = true`);
      if (Number.isFinite(minAmount)) outerConditions.push(`"amountCurrency"::numeric >= ${bind(minAmount)}`);
      if (Number.isFinite(maxAmount)) outerConditions.push(`"amountCurrency"::numeric <= ${bind(maxAmount)}`);

      const includeProduction = (!txType || txType === "BALE_STOCK_ENTRY") && (!currencyCode || currencyCode === "USD");
      const productionCtes = includeProduction
        ? buildProductionDaybookCtes({ companyParam, bind, startDate, endDate, currentUserId, elevatedRole, ownOnly })
        : "";
      const limitParam = bind(paginated ? limit : null);
      const offsetParam = bind(paginated ? offset : 0);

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
            FROM factory_daybook_entries f
            LEFT JOIN vouchers live_voucher
              ON f.reference_table = 'vouchers'
             AND live_voucher.id = f.reference_id
             AND live_voucher.deleted_at IS NULL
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
              -- Same values and text as liveVoucherAmounts(): USD rounded to cents, no trailing zeros.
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
          combined AS (
            SELECT * FROM real_rows
            UNION ALL
            SELECT * FROM synthetic_rows
            ${includeProduction ? "UNION ALL SELECT * FROM production_rows" : ""}
          ),
          ranked AS (
            SELECT
              combined.*,
              CASE
                WHEN "txType" IN ('INVOICE','INVOICE_REVERTED','ORDER_VERIFIED','ORDER_CANCELLED') AND "referenceId" IS NOT NULL
                  THEN ROW_NUMBER() OVER (PARTITION BY "txType", "referenceId" ORDER BY ABS(id) DESC)
                ELSE 1
              END AS dedup_rank
            FROM combined
          ),
          filtered AS (
            SELECT * FROM ranked WHERE ${outerConditions.join(" AND ")}
          ),
          page_rows AS (
            SELECT
              id, "companyId", "txDate", "txType", "referenceId", "referenceTable", description,
              "metaJson", "currencyCode", "amountCurrency", "fxRateToUsd", "amountUsd", "effectiveDate",
              "createdAt", "createdBy", optional, "voucherNumber", sort_date
            FROM filtered
            ORDER BY sort_date ${sortDirection}, ABS(id) ${sortDirection}, id ${sortDirection}
            LIMIT ${limitParam} OFFSET ${offsetParam}
          )
          ${
            filterOptionsOnly
              ? `SELECT DISTINCT "txType" FROM filtered WHERE "txType" <> 'WORKER_EDITED' ORDER BY "txType"`
              : `SELECT
            (SELECT COUNT(*)::int FROM filtered) AS total,
            COALESCE(
              (
                SELECT jsonb_agg(to_jsonb(page_rows) - 'sort_date' ORDER BY sort_date ${sortDirection}, ABS(id) ${sortDirection}, id ${sortDirection})
                FROM page_rows
              ),
              '[]'::jsonb
            ) AS items`
          }
        `;

      const result = await pool.query(query, values);
      // Lightweight filter metadata: same company, date, permissions and source
      // integrity rules as the paginated Daybook, without returning full rows.
      if (filterOptionsOnly) {
        return res.json({ types: result.rows.map((row: { txType: string }) => row.txType) });
      }
      if (!paginated) return res.json(Array.isArray(result.rows[0]?.items) ? result.rows[0].items : []);
      return await sendFactoryDaybookPage(res, result.rows, { companyId, page, limit });
    } catch (error: unknown) {
      return res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}
