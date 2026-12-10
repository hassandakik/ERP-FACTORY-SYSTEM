/**
 * Stuck idempotency claims (audit S-03).
 *
 * The Phase 4 (`operational_voucher_requests`) and Phase 5/6
 * (`voucher_path_request_guards`) middleware claim a request identity in its own
 * autocommit insert before the handler runs and record the response when the
 * response finishes. A crash or restart in between, or (Phase 5/6) any 5xx,
 * leaves the claim `processing` for ever: every retry of that identity waits five
 * seconds and is refused with ACCOUNTING_REQUEST_OUTCOME_UNCERTAIN, and the
 * browser keeps that identity for ever.
 *
 * Nothing here can prove whether the original request committed, so a stale
 * claim is never deleted (a delete would let the retry run a possibly committed
 * posting a second time). It is resolved to a recorded 409
 * ACCOUNTING_REQUEST_ABANDONED answer instead: a retry is told at once that the
 * original did not finish and must be checked before it is entered again, and
 * the browser, seeing a definite answer, stops reusing the identity. The row is
 * kept for the admin listing. If the original request does finish later, its
 * own completion still overwrites the marker with the real answer.
 *
 * `financial_operation_requests` claims live inside the business transaction, so
 * a visible `processing` row there is a caller bug: it is listed, never touched.
 */
import { sql } from "drizzle-orm";

import { db } from "../../db";
import { logger } from "../../lib/logger";

export const ABANDONED_REQUEST_CODE = "ACCOUNTING_REQUEST_ABANDONED";
export const DEFAULT_STALE_CLAIM_MINUTES = 30;
const MIN_STALE_CLAIM_MINUTES = 10;
const LIST_LIMIT = 200;

export const ABANDONED_REQUEST_MESSAGE =
  "The original request did not finish: the server stopped or failed before recording its result. " +
  "It may or may not have been saved. Check the records before entering it again.";

export type IdempotencyClaimTable =
  "operational_voucher_requests" | "voucher_path_request_guards" | "financial_operation_requests";

export type IdempotencyClaimRow = {
  table: IdempotencyClaimTable;
  id: number;
  companyId: number;
  idempotencyKey: string;
  requestPath: string;
  createdAt: string;
  resolvedAt: string | null;
};

export type IdempotencyClaimListing = {
  staleAfterMinutes: number;
  stuck: IdempotencyClaimRow[];
  abandoned: IdempotencyClaimRow[];
};

export type ReapResult = { staleAfterMinutes: number; resolved: IdempotencyClaimRow[] };

function staleMinutes(value: number | undefined): number {
  const minutes = Math.floor(Number(value ?? DEFAULT_STALE_CLAIM_MINUTES));
  if (!Number.isFinite(minutes)) return DEFAULT_STALE_CLAIM_MINUTES;
  return Math.max(MIN_STALE_CLAIM_MINUTES, minutes);
}

function abandonedBody(): string {
  return JSON.stringify({ code: ABANDONED_REQUEST_CODE, message: ABANDONED_REQUEST_MESSAGE });
}

function toRows(result: { rows: unknown[] }): IdempotencyClaimRow[] {
  return (result.rows as Array<Record<string, unknown>>).map((row) => ({
    table: row.table as IdempotencyClaimTable,
    id: Number(row.id),
    companyId: Number(row.company_id),
    idempotencyKey: String(row.idempotency_key),
    requestPath: String(row.request_path),
    createdAt: new Date(row.created_at as string).toISOString(),
    resolvedAt: row.resolved_at ? new Date(row.resolved_at as string).toISOString() : null,
  }));
}

/** Read-only: claims still `processing` past the threshold, and claims already resolved as abandoned. */
export async function listIdempotencyClaims(
  companyId: number,
  options: { staleAfterMinutes?: number } = {}
): Promise<IdempotencyClaimListing> {
  const minutes = staleMinutes(options.staleAfterMinutes);
  const stuck = await db.execute(sql`
    SELECT * FROM (
      SELECT 'operational_voucher_requests' AS "table", id, company_id, idempotency_key, request_path,
             created_at, NULL::timestamptz AS resolved_at
        FROM operational_voucher_requests
       WHERE company_id = ${companyId} AND state = 'processing'
         AND created_at < NOW() - make_interval(mins => ${minutes})
      UNION ALL
      SELECT 'voucher_path_request_guards', id, company_id, idempotency_key, request_path, created_at, NULL
        FROM voucher_path_request_guards
       WHERE company_id = ${companyId} AND state = 'processing'
         AND created_at < NOW() - make_interval(mins => ${minutes})
      UNION ALL
      SELECT 'financial_operation_requests', id, company_id, idempotency_key, operation_name, created_at, NULL
        FROM financial_operation_requests
       WHERE company_id = ${companyId} AND state = 'processing'
         AND created_at < NOW() - make_interval(mins => ${minutes})
    ) claims
    ORDER BY created_at ASC
    LIMIT ${LIST_LIMIT}
  `);
  const abandoned = await db.execute(sql`
    SELECT * FROM (
      SELECT 'operational_voucher_requests' AS "table", id, company_id, idempotency_key, request_path,
             created_at, completed_at AS resolved_at
        FROM operational_voucher_requests
       WHERE company_id = ${companyId} AND state = 'completed'
         AND response_body->>'code' = ${ABANDONED_REQUEST_CODE}
      UNION ALL
      SELECT 'voucher_path_request_guards', id, company_id, idempotency_key, request_path, created_at, updated_at
        FROM voucher_path_request_guards
       WHERE company_id = ${companyId} AND state = 'completed'
         AND response_body->>'code' = ${ABANDONED_REQUEST_CODE}
    ) claims
    ORDER BY resolved_at DESC
    LIMIT ${LIST_LIMIT}
  `);
  return { staleAfterMinutes: minutes, stuck: toRows(stuck), abandoned: toRows(abandoned) };
}

/**
 * Resolves middleware claims left `processing` longer than the threshold as
 * abandoned. One company when `companyId` is given (the admin action), every
 * company otherwise (the scheduled sweep). Idempotent: a resolved claim is no
 * longer `processing`.
 */
export async function reapStaleIdempotencyClaims(
  options: { companyId?: number; staleAfterMinutes?: number } = {}
): Promise<ReapResult> {
  const minutes = staleMinutes(options.staleAfterMinutes);
  const companyId = options.companyId ?? null;
  const body = abandonedBody();
  const operational = await db.execute(sql`
    UPDATE operational_voucher_requests
       SET state = 'completed', response_status = 409, response_body = CAST(${body} AS jsonb), completed_at = NOW()
     WHERE state = 'processing'
       AND created_at < NOW() - make_interval(mins => ${minutes})
       AND (${companyId}::int IS NULL OR company_id = ${companyId}::int)
    RETURNING 'operational_voucher_requests' AS "table", id, company_id, idempotency_key, request_path,
              created_at, completed_at AS resolved_at
  `);
  const guards = await db.execute(sql`
    UPDATE voucher_path_request_guards
       SET state = 'completed', response_status = 409, response_body = CAST(${body} AS jsonb), updated_at = NOW()
     WHERE state = 'processing'
       AND created_at < NOW() - make_interval(mins => ${minutes})
       AND (${companyId}::int IS NULL OR company_id = ${companyId}::int)
    RETURNING 'voucher_path_request_guards' AS "table", id, company_id, idempotency_key, request_path,
              created_at, updated_at AS resolved_at
  `);
  const resolved = [...toRows(operational), ...toRows(guards)];
  for (const row of resolved) {
    logger.warn("Resolved a stuck idempotency claim as abandoned", {
      module: "idempotency-claim-reaper",
      table: row.table,
      companyId: row.companyId,
      claimId: row.id,
      path: row.requestPath,
      createdAt: row.createdAt,
    });
  }
  return { staleAfterMinutes: minutes, resolved };
}
