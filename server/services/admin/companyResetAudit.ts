import { HttpError } from "../../lib/httpHandlers";
import type { DbTransaction } from "../../db";
import { fiscalPeriodClosures } from "@shared/schema";
import { inArray } from "drizzle-orm";

// ── Wave 9 (ledger safety) ───────────────────────────────────────────────────
// The three reset routes rewrite a company's accounting history, so they are
// Owner-only, act on the session's company only, run in one transaction and
// leave an audit_log row that records what they removed or zeroed.

/** audit_log.table_name of every reset / undo record. */
export const RESET_AUDIT_TABLE = "company_data_reset";

/** record_identifier of the hard reset (POST /api/admin/reset-company-data). */
export const HARD_RESET_IDENTIFIER = "reset-company-data";

/** record_identifier of the soft reset (POST /api/admin/company-data-reset) that undo reverses. */
export const SOFT_RESET_IDENTIFIER = "company-data-reset";

export const UNDO_RESET_IDENTIFIER = "undo-company-reset";

export const RESET_OTHER_COMPANY_MESSAGE = "You can only reset the company you are currently working in";

export const NO_RESET_TO_UNDO_MESSAGE = "There is no company data reset to undo for this company";

const CLOSING_VOUCHER_MESSAGE = "A fiscal-period closing voucher cannot be deleted";

/** The audit sanitizer keeps 100 items per array; nest pages of 100 so up to 10,000 rows survive. */
const AUDIT_PAGE_SIZE = 100;

export const AUDIT_MAX_ROWS = AUDIT_PAGE_SIZE * AUDIT_PAGE_SIZE;

/** Keeps every IN (...) list far below PostgreSQL's bind-parameter limit. */
export const ID_CHUNK_SIZE = 5_000;

export function chunk<T>(rows: readonly T[], size: number): T[][] {
  const pages: T[][] = [];
  for (let index = 0; index < rows.length; index += size) pages.push(rows.slice(index, index + size));
  return pages;
}

export function auditPages<T>(rows: readonly T[]): T[][] {
  return chunk(rows, AUDIT_PAGE_SIZE);
}

/** Refuses (409) when any of the vouchers is the closing journal of a fiscal period. */
export async function refuseClosingVouchers(tx: DbTransaction, voucherIds: readonly number[]): Promise<void> {
  for (const ids of chunk(voucherIds, ID_CHUNK_SIZE)) {
    const [closing] = await tx
      .select({ id: fiscalPeriodClosures.id })
      .from(fiscalPeriodClosures)
      .where(inArray(fiscalPeriodClosures.closingVoucherId, ids))
      .limit(1);
    if (closing) throw new HttpError(409, CLOSING_VOUCHER_MESSAGE);
  }
}
