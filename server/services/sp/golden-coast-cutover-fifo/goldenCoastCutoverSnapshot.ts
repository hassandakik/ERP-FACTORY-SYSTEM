import { businessToday } from "../../../lib/dateUtils";
import { sql } from "drizzle-orm";
import { releaseDebtEnglish } from "../../../i18n/finalCloseoutEnglish";
import { knownError, knownErrorReply } from "../../../lib/knownErrorReply";
import { resultRows } from "../../../lib/queryResult";
import { privilegedRequestBudget } from "../../../middleware/privilegedEndpointSecurity";
import {
  GOLDEN_COAST_CUTOVER_DATE,
  GOLDEN_COAST_CUTOVER_FIFO_SOURCE,
  GoldenCoastPhase4CutoverError,
  buildGoldenCoastCutoverFifoPlan,
  type GoldenCoastInventorySnapshotRow,
} from "../../accounting/golden-coast/goldenCoastCutoverFifo";
import { goldenCoastExistingPositionCarryForwardVoucherNumber } from "../../accounting/golden-coast/goldenCoastCutoverMarkers";
import { z } from "zod";
import type { RequestSchemas } from "../../../lib/validateRequest";
import { spWriteFields } from "../../../routes/sp/request-schemas/spRequestSchemas";
import type { DbLike } from "./spGoldenCoastCutoverFifoHelpers";

export const phase4RequestBudget = privilegedRequestBudget({ maxBodyBytes: 8 * 1024, maxCollectionItems: 10 });
/**
 * The Phase 3 cutover voucher number is the durable "this company crossed the
 * cutover" marker. Phase 8 reads it too, so both phases agree on one spelling.
 */
export const goldenCoastPhase3VoucherNumber = (companyId: number) => `GC-CUTOVER-20260901-C${companyId}`;
const phase3VoucherNumber = goldenCoastPhase3VoucherNumber;

export async function loadSnapshotState(conn: DbLike, companyId: number) {
  const stockRows = await conn.execute(sql`
    SELECT id
    FROM ledger_accounts
    WHERE company_id = ${companyId}
      AND sub_type = 'sp_stock'
      AND active = true
      AND deleted_at IS NULL
    ORDER BY id
    LIMIT 2
  `);
  const stockAccounts = resultRows(stockRows);
  if (stockAccounts.length !== 1) {
    throw new GoldenCoastPhase4CutoverError(
      stockAccounts.length === 0
        ? "Golden Coast Stock in Hand account is not configured"
        : "Golden Coast Stock in Hand account is ambiguous; repair duplicate canonical accounts first"
    );
  }
  const stockAccountId = Number(stockAccounts[0].id);

  const voucherRows = await conn.execute(sql`
    SELECT v.id,
           COALESCE(SUM(CASE WHEN ve.ledger_account_id = ${stockAccountId}
             THEN CAST(ve.debit_amount AS numeric) - CAST(ve.credit_amount AS numeric)
             ELSE 0 END), 0) AS stock_in_hand_opening
    FROM vouchers v
    LEFT JOIN voucher_entries ve ON ve.voucher_id = v.id
    WHERE v.company_id = ${companyId}
      AND v.voucher_number = ${phase3VoucherNumber(companyId)}
      AND v.deleted_at IS NULL
    GROUP BY v.id
    LIMIT 1
  `);
  const voucherRow = resultRows(voucherRows)[0];
  const carryForwardVoucherRows = await conn.execute(sql`
    SELECT v.id,
           COALESCE(SUM(CASE WHEN ve.ledger_account_id = ${stockAccountId}
             THEN CAST(ve.debit_amount AS numeric) - CAST(ve.credit_amount AS numeric)
             ELSE 0 END), 0) AS stock_in_hand_opening
    FROM vouchers v
    LEFT JOIN voucher_entries ve ON ve.voucher_id = v.id
    WHERE v.company_id = ${companyId}
      AND v.voucher_number = ${goldenCoastExistingPositionCarryForwardVoucherNumber(companyId)}
      AND v.deleted_at IS NULL
    GROUP BY v.id
    LIMIT 1
  `);
  const carryForwardVoucherRow = resultRows(carryForwardVoucherRows)[0];
  const openingVoucherRow = voucherRow ?? carryForwardVoucherRow;

  const inventoryRows = await conn.execute(sql`
    SELECT inv.id AS inventory_id,
           inv.location_id,
           inv.stock_item_id,
           inv.quantity,
           inv.average_rate,
           si.code AS article_code,
           si.name AS description
    FROM inventory inv
    INNER JOIN locations loc ON loc.id = inv.location_id AND loc.company_id = ${companyId}
    INNER JOIN stock_items si ON si.id = inv.stock_item_id
    WHERE inv.company_id = ${companyId}
    ORDER BY inv.location_id, inv.stock_item_id
  `);

  const existingRows = await conn.execute(sql`
    SELECT id, stock_item_id, location_id, qty_in, qty_remaining, final_unit_cost_usd
    FROM sp_stock_movements
    WHERE company_id = ${companyId}
      AND source_type = ${GOLDEN_COAST_CUTOVER_FIFO_SOURCE}
    ORDER BY id
  `);
  const existing = resultRows(existingRows);

  const blockers: string[] = [];
  if (!openingVoucherRow) {
    blockers.push(releaseDebtEnglish("Phase 3 cutover voucher has not been posted yet."));
  }
  if (businessToday() < GOLDEN_COAST_CUTOVER_DATE) {
    blockers.push(releaseDebtEnglish(`Opening FIFO cutover cannot be posted before ${GOLDEN_COAST_CUTOVER_DATE}.`));
  }

  let plan: ReturnType<typeof buildGoldenCoastCutoverFifoPlan> | null = null;
  if (openingVoucherRow) {
    try {
      const inventory: GoldenCoastInventorySnapshotRow[] = resultRows(inventoryRows).map((row) => ({
        inventoryId: Number(row.inventory_id),
        locationId: Number(row.location_id),
        stockItemId: Number(row.stock_item_id),
        articleCode: String(row.article_code ?? ""),
        description: row.description == null ? null : String(row.description),
        quantity: String(row.quantity ?? "0"),
        averageRate: String(row.average_rate ?? "0"),
      }));
      plan = buildGoldenCoastCutoverFifoPlan({
        companyId,
        stockInHandOpeningUsd: String(openingVoucherRow.stock_in_hand_opening ?? "0"),
        inventory,
      });
    } catch (error) {
      blockers.push(error instanceof Error ? error.message : String(error));
    }
  }

  if (existing.length > 0) {
    blockers.push(
      releaseDebtEnglish("Golden Coast cutover FIFO snapshot already exists; rerun is read-only/idempotent.")
    );
  }

  return {
    cutoverDate: GOLDEN_COAST_CUTOVER_DATE,
    phase3VoucherNumber: phase3VoucherNumber(companyId),
    carryForwardVoucherNumber: goldenCoastExistingPositionCarryForwardVoucherNumber(companyId),
    phase3Posted: !!voucherRow,
    carryForwardPosted: !!carryForwardVoucherRow,
    openingPosted: !!openingVoucherRow,
    existing,
    posted: existing.length > 0,
    plan,
    blockers,
    canPost: blockers.length === 0 && !!plan,
  };
}

export const respondKnownError = knownErrorReply([
  knownError(GoldenCoastPhase4CutoverError, { status: 409, code: "GC_PHASE4_CUTOVER_BLOCKED" }),
]);

// handleCutover reads no body field; the access-control fields are for the SP guard.
export const phase4CutoverFifoInput = { body: z.strictObject(spWriteFields) } satisfies RequestSchemas;
