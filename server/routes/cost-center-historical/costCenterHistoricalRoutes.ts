/**
 * Phase 7: explicitly approved historical cost-center assignments.
 *
 * Preview writes a time-limited ANALYTICAL plan only; apply inserts allocation
 * tags and audit records in one transaction. Neither endpoint creates or edits
 * GL vouchers, cash/bank, supplier balances, containers, factory stock or FX.
 */
import type { Express } from "express";
import { pool } from "../../db";
import { requireAuth } from "../../auth";
import { actor, errorResponse } from "./costCenterHistoricalRoutesSourceSql";
import { HistoryError, sourceSql } from "../../services/cost-center-historical/historicalSourceSql";
import { parseFilters } from "./costCenterHistoricalRoutesHelpers";
import { registerCostCenterHistoricalBatchRoutes } from "./registerCostCenterHistoricalBatchRoutes";
export { HISTORICAL_BATCH_MAX } from "../../services/cost-center-historical/historicalSourceSql";

function registerPrefix(app: Express, prefix: string) {
  // Non-mutating reconciliation of eligible posted expense debits only.
  // This is NOT an entire general-ledger/P&L reconciliation.
  app.get(prefix + "/historical/reconciliation", requireAuth, async (req, res) => {
    try {
      const current = await actor(req);
      const filter = parseFilters(req);
      if (filter.sourceKind === "FACTORY_DAYBOOK" && prefix !== "/api/factory/cost-centers")
        throw new HistoryError(403, "Factory Daybook history is available only in Factory Mode");
      // Keep ALL eligible sources for reconciliation, including assigned and
      // manually cleared ones. Candidate discovery deliberately excludes them;
      // a reconciliation must not. The source SQL is joined with arbitrary
      // whitespace, so match the full predicate rather than raw substrings.
      const sql = sourceSql(filter.sourceKind)
        .replace(
          /\s+AND NOT EXISTS\(SELECT 1 FROM cost_center_allocations a\s+WHERE a\.company_id=(?:ve|f)\.company_id AND a\.(?:voucher_entry_id=ve\.id|factory_daybook_entry_id=f\.id)\)/,
          ""
        )
        .replace(
          /\s+AND NOT EXISTS\(SELECT 1 FROM cost_center_source_overrides o\s+WHERE o\.company_id=(?:ve|f)\.company_id AND o\.(?:voucher_entry_id=ve\.id|factory_daybook_entry_id=f\.id)\)/,
          ""
        )
        .replace(/\s+LIMIT \$5\s*$/, "");
      const response = await pool.query(
        "WITH eligible AS (" +
          sql +
          ') SELECT count(*)::int AS "sourceCount",COALESCE(sum(e."amountUsd"::numeric),0)::text AS "postedUsd", ' +
          'COALESCE(sum(COALESCE(a.allocated,0)),0)::text AS "allocatedUsd",' +
          'COALESCE(sum(GREATEST(e."amountUsd"::numeric-COALESCE(a.allocated,0),0)),0)::text AS "unallocatedUsd",' +
          'count(*) FILTER(WHERE COALESCE(a.allocated,0)>e."amountUsd"::numeric)::int AS "overallocatedSources",' +
          'count(*) FILTER(WHERE COALESCE(a.allocated,0)>0)::int AS "allocatedSources" ' +
          "FROM eligible e LEFT JOIN LATERAL (SELECT sum(cca.amount_base) AS allocated" +
          " FROM cost_center_allocations cca WHERE cca.company_id=$1 AND " +
          (filter.sourceKind === "VOUCHER_ENTRY"
            ? 'cca.voucher_entry_id=e."sourceId"'
            : 'cca.factory_daybook_entry_id=e."sourceId"') +
          ") a ON true",
        [current.companyId, filter.fromDate, filter.toDate, filter.ledgerAccountIds]
      );
      // Native currency controls are independent of the historical USD
      // book-value controls; amounts of different currencies are never summed.
      const native = await pool.query(
        "WITH eligible AS (" +
          sql +
          ") SELECT e.currency," +
          'count(*)::int AS "sourceCount",' +
          'COALESCE(sum(e."amountNative"::numeric),0)::text AS "sourceNative",' +
          'COALESCE(sum(COALESCE(a.allocated_native,0)),0)::text AS "allocatedNative",' +
          'COALESCE(sum(GREATEST(e."amountNative"::numeric-COALESCE(a.allocated_native,0),0)),0)::text AS "unallocatedNative",' +
          'count(*) FILTER (WHERE COALESCE(a.allocated_native,0)>e."amountNative"::numeric)::int AS "overallocatedSources"' +
          " FROM eligible e LEFT JOIN LATERAL (" +
          " SELECT sum(cca.amount_native) AS allocated_native FROM cost_center_allocations cca" +
          " WHERE cca.company_id=$1 AND " +
          (filter.sourceKind === "VOUCHER_ENTRY"
            ? 'cca.voucher_entry_id=e."sourceId"'
            : 'cca.factory_daybook_entry_id=e."sourceId"') +
          ") a ON true GROUP BY e.currency ORDER BY e.currency",
        [current.companyId, filter.fromDate, filter.toDate, filter.ledgerAccountIds]
      );
      res.json({
        kind: filter.sourceKind,
        period: filter,
        basis: "eligible_posted_expense_debits_only",
        ...response.rows[0],
        nativeCurrencies: native.rows,
      });
    } catch (e) {
      errorResponse(res, e);
    }
  });

  return registerCostCenterHistoricalBatchRoutes(app, prefix);
}
export function registerCostCenterHistoricalRoutes(app: Express) {
  registerPrefix(app, "/api/cost-centers");
  registerPrefix(app, "/api/factory/cost-centers");
}
