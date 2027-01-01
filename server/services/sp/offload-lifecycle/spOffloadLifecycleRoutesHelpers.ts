// Extracted from server/routes/sp/offload-lifecycle/spOffloadLifecycleRoutes.ts
import { companyBusinessDate } from "../../accounting/companyBusinessDate";
import { and, eq, sql } from "drizzle-orm";
import { spStockMovements, voucherEntries } from "@shared/schema";
import { db, type RawQueryRow } from "../../../db";
import { SpLifecycleError } from "../spLifecyclePolicy";
import { SP_RELEASE_CURRENCY, SP_RELEASE_EXCHANGE_RATE } from "../spReleasePolicy";
import {
  mirroredUsdLines,
  postFactoryPartyLineVoucherTx,
} from "../../factory/factory-voucher-posting/factoryVoucherPosting";

type SpLifecycleTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/*
 * Raw rows read by the helpers below. As in the route module, each interface
 * names only the columns that are actually read; `numeric` columns arrive as
 * decimal strings.
 */
interface VoucherTotalRow {
  id: number;
  total_amount: string | null;
}

/** The integrity projection; every column is a COUNT, cast to int in the query. */
interface SpLifecycleIntegrityRow {
  unbalanced_voucher_count: number;
  stock_cost_mismatch_count: number;
  prepaid_mismatch_count: number;
  reversal_voucher_mismatch_count: number;
  container_state_mismatch_count: number;
}

/** The given date, or the company's business day when none is given. */
export async function lifecycleDate(value: unknown, companyId: number): Promise<string> {
  const normalized = String(value ?? "").trim();
  if (!normalized) return companyBusinessDate(companyId);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) {
    throw new SpLifecycleError("The lifecycle date must use YYYY-MM-DD format.", "SP_LIFECYCLE_CONFLICT", 400);
  }
  return normalized;
}

export async function createExactVoucherReversal(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  input: {
    companyId: number;
    originalVoucherId: number;
    reversalDate: string;
    numberPrefix: string;
    description: string;
  }
): Promise<number> {
  const [originalVoucher] = (
    await tx.execute<RawQueryRow<VoucherTotalRow>>(sql`
    SELECT * FROM vouchers
    WHERE id = ${input.originalVoucherId}
      AND company_id = ${input.companyId}
      AND deleted_at IS NULL
    FOR UPDATE
  `)
  ).rows;
  if (!originalVoucher) {
    throw new SpLifecycleError(
      `Voucher #${input.originalVoucherId} is unavailable; no reversal was posted.`,
      "SP_LIFECYCLE_CONFLICT",
      409
    );
  }

  const originalEntries = await tx
    .select()
    .from(voucherEntries)
    .where(eq(voucherEntries.voucherId, input.originalVoucherId));
  if (originalEntries.length === 0) {
    throw new SpLifecycleError(
      `Voucher #${input.originalVoucherId} has no entries; no reversal was posted.`,
      "SP_LIFECYCLE_CONFLICT",
      409
    );
  }

  // Phase 22 (C): the mirror is posted with the original's posting identity
  // (a replay returns it), its family number keeps the prefix with the original
  // voucher id and the posting generation (was Date.now()); the lines may carry
  // a control account with its supplier party, so the party-line writer posts it.
  const { voucherId } = await postFactoryPartyLineVoucherTx(tx, {
    companyId: input.companyId,
    voucherNumber: (generation) => `${input.numberPrefix}-${input.originalVoucherId}-${generation}`,
    voucherDate: input.reversalDate,
    description: input.description,
    currency: SP_RELEASE_CURRENCY,
    fxRateToUsd: SP_RELEASE_EXCHANGE_RATE,
    sourceModule: "SP",
    source: {
      sourceType: "sp-voucher-reversal",
      sourceId: `${input.numberPrefix}:${input.originalVoucherId}`,
      phase: "mirror",
    },
    lines: mirroredUsdLines(originalEntries, input.description),
  });
  return voucherId;
}

/**
 * Reverse-offload guard, run inside the reversal transaction after the offload
 * and its container are locked: refuses when a newer active offload exists for
 * the container, then loads the offload's stock movements and refuses when
 * there are none. Returns the movements.
 */
export async function loadSpOffloadMovementsForReversal(
  tx: SpLifecycleTx,
  args: { companyId: number; offloadId: number; offload: { container_id: number } }
) {
  const { companyId, offloadId, offload } = args;
  const [laterOffload] = (
    await tx.execute<RawQueryRow<{ id: number }>>(sql`
            SELECT id FROM sp_offloads
            WHERE company_id = ${companyId}
              AND container_id = ${offload.container_id}
              AND id > ${offloadId}
              AND NOT EXISTS (
                SELECT 1 FROM sp_offload_reversals r WHERE r.company_id = sp_offloads.company_id AND r.offload_id = sp_offloads.id
              )
            LIMIT 1
          `)
  ).rows;
  if (laterOffload) {
    throw new SpLifecycleError(
      "A newer active offload exists for this container; reverse the newest offload first.",
      "SP_LIFECYCLE_CONFLICT",
      409
    );
  }

  const movements = await tx
    .select()
    .from(spStockMovements)
    .where(and(eq(spStockMovements.companyId, companyId), eq(spStockMovements.offloadId, offloadId)))
    .for("update");
  if (movements.length === 0) {
    throw new SpLifecycleError(
      "The offload has no stock movements and cannot be reversed safely.",
      "SP_LIFECYCLE_CONFLICT",
      409
    );
  }

  return movements;
}

/** Runs the offload-lifecycle integrity projection for one company and returns its single row. */
export async function loadSpLifecycleIntegrityReport(companyId: number) {
  const [report] = (
    await db.execute<RawQueryRow<SpLifecycleIntegrityRow>>(sql`
          WITH voucher_balance AS (
            SELECT v.id,
                   COALESCE(SUM(ve.debit_amount::numeric), 0) AS debit,
                   COALESCE(SUM(ve.credit_amount::numeric), 0) AS credit
            FROM vouchers v
            LEFT JOIN voucher_entries ve ON ve.voucher_id = v.id
            WHERE v.source_module = 'SP'
              AND v.deleted_at IS NULL
              -- This company's vouchers, plus the parent-agent vouchers posted in
              -- the parent company for this company's containers and their
              -- reversals. Other companies' SP-AGENT vouchers never count.
              AND (
                v.company_id = ${companyId}
                OR EXISTS (
                  SELECT 1 FROM sp_containers c
                  WHERE c.company_id = ${companyId}
                    AND v.voucher_number LIKE 'SP-AGENT-' || c.id || '-%'
                )
                OR v.id IN (
                  SELECT jsonb_array_elements_text(r.voucher_ids_reversal)::integer
                  FROM sp_offload_reversals r
                  WHERE r.company_id = ${companyId}
                )
              )
            GROUP BY v.id
          ),
          active_offloads AS (
            SELECT o.* FROM sp_offloads o
            WHERE o.company_id = ${companyId}
              AND NOT EXISTS (SELECT 1 FROM sp_offload_reversals r WHERE r.offload_id = o.id)
          ),
          stock_totals AS (
            SELECT o.id,
                   COALESCE(SUM(sm.qty_in::numeric * sm.final_unit_cost_usd::numeric), 0) AS movement_value,
                   o.total_final_cost_usd::numeric AS offload_value
            FROM active_offloads o
            LEFT JOIN sp_stock_movements sm
              ON sm.offload_id = o.id AND sm.company_id = o.company_id AND sm.source_type <> 'offload_reversed'
            GROUP BY o.id, o.total_final_cost_usd
          )
          SELECT
            (SELECT COUNT(*)::int FROM voucher_balance WHERE ABS(debit - credit) > 0.0001) AS unbalanced_voucher_count,
            (SELECT COUNT(*)::int FROM stock_totals WHERE ABS(movement_value - offload_value) > 0.01) AS stock_cost_mismatch_count,
            (SELECT COUNT(*)::int FROM sp_prepaid_charges
              WHERE company_id = ${companyId}
                AND (amount_used_usd::numeric < -0.0001 OR amount_used_usd::numeric > amount_paid_usd::numeric + 0.0001)
            ) AS prepaid_mismatch_count,
            (SELECT COUNT(*)::int FROM sp_offload_reversals r
              WHERE r.company_id = ${companyId}
                AND jsonb_array_length(r.voucher_ids_original) <> jsonb_array_length(r.voucher_ids_reversal)
            ) AS reversal_voucher_mismatch_count,
            (SELECT COUNT(*)::int FROM sp_containers c
              WHERE c.company_id = ${companyId}
                AND c.status = 'offloaded'
                AND NOT EXISTS (
                  SELECT 1 FROM active_offloads o WHERE o.container_id = c.id
                )
            ) AS container_state_mismatch_count
        `)
  ).rows;

  return report;
}
