/**
 * Optimistic concurrency for voucher edits (payment, receipt, journal).
 *
 * The edit routes replace the whole voucher from the form. Two people editing
 * the same voucher used to both get 200, and the second save silently undid
 * the first. The voucher detail (GET /api/vouchers/:id) now returns an
 * `editVersion`: a digest of the voucher row and all its lines as stored. The
 * edit form sends back the version it loaded as `expectedVersion`; the edit,
 * after locking the voucher, recomputes it and refuses a stale edit with 409
 * STALE_DOCUMENT (assertVoucherEditableTx).
 *
 * A digest needs no new column and changes with any write to the voucher or
 * its lines, whichever code path made it (counterpart rescale, repairs, ...).
 * An edit that sends no version is still accepted (older clients) and logged.
 */
import { sql } from "drizzle-orm";
import { db, type DbTransaction } from "../../../db";
import { resultRows } from "../../../lib/queryResult";
import { SERVER_MESSAGES, type ServerMessageCode } from "@shared/i18n/serverMessages";

export const STALE_DOCUMENT_CODE = "STALE_DOCUMENT" satisfies ServerMessageCode;
/** English text of the 409; the browser shows the catalogue text for STALE_DOCUMENT in the user's language. */
export const STALE_DOCUMENT_MESSAGE = SERVER_MESSAGES.STALE_DOCUMENT.en;

/** The current edit version of a voucher of `companyId`, or null when there is none. */
export async function readVoucherEditVersion(
  executor: Pick<DbTransaction, "execute">,
  voucherId: number,
  companyId: number
): Promise<string | null> {
  const [row] = resultRows<{ version: string }>(
    await executor.execute(sql`
      SELECT md5(
        to_jsonb(v)::text || '|' ||
        COALESCE(
          (SELECT jsonb_agg(to_jsonb(e) ORDER BY e.id)::text FROM voucher_entries e WHERE e.voucher_id = v.id),
          ''
        )
      ) AS version
      FROM vouchers v
      WHERE v.id = ${voucherId} AND v.company_id = ${companyId}
    `)
  );
  return row?.version ?? null;
}

/** The edit version to hand to a client that loads the voucher to edit it. */
export function readVoucherEditVersionForClient(voucherId: number, companyId: number): Promise<string | null> {
  return readVoucherEditVersion(db, voucherId, companyId);
}

/**
 * The version an edit request says it was made against: `expectedVersion` in
 * the body. Undefined when the client sent none (older clients).
 */
export function expectedVoucherVersion(body: unknown): string | undefined {
  if (!body || typeof body !== "object") return undefined;
  const value = (body as { expectedVersion?: unknown }).expectedVersion;
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}
