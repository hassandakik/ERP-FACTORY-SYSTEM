/**
 * Optimistic concurrency for edits of vouchers and purchase orders.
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
 * A credit or debit note, a stock transfer and a purchase also keep item lines
 * of their own; those are part of the digest of the vouchers that have them.
 * A purchase order may have no voucher, so it has its own digest
 * (readPurchaseOrderEditVersion), returned by GET /api/purchase-orders/:id.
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
        ) ||
        COALESCE(
          (SELECT jsonb_agg(to_jsonb(n) ORDER BY n.id)::text FROM credit_note_items n
            WHERE v.voucher_type IN ('Credit Note', 'Debit Note') AND n.voucher_id = v.id),
          ''
        ) ||
        COALESCE(
          (SELECT jsonb_agg(to_jsonb(t) || jsonb_build_object('items',
                    (SELECT jsonb_agg(to_jsonb(i) ORDER BY i.id) FROM stock_transfer_items i WHERE i.transfer_id = t.id))
                  ORDER BY t.id)::text
             FROM stock_transfer_vouchers t
            WHERE v.voucher_type IN ('Stock Transfer', 'StockTransfer', 'Transfer') AND t.voucher_id = v.id),
          ''
        ) ||
        COALESCE(
          (SELECT jsonb_agg(to_jsonb(p) || jsonb_build_object('items',
                    (SELECT jsonb_agg(to_jsonb(l) ORDER BY l.id) FROM po_line_items l WHERE l.po_id = p.id))
                  ORDER BY p.id)::text
             FROM purchase_orders p WHERE v.voucher_type = 'Purchase' AND p.voucher_id = v.id),
          ''
        )
      ) AS version
      FROM vouchers v
      WHERE v.id = ${voucherId} AND v.company_id = ${companyId}
    `)
  );
  return row?.version ?? null;
}

/** The current edit version of a purchase order of `companyId` and its lines, or null when there is none. */
export async function readPurchaseOrderEditVersion(
  executor: Pick<DbTransaction, "execute">,
  purchaseOrderId: number,
  companyId: number
): Promise<string | null> {
  const [row] = resultRows<{ version: string }>(
    await executor.execute(sql`
      SELECT md5(
        to_jsonb(p)::text || '|' ||
        COALESCE((SELECT jsonb_agg(to_jsonb(l) ORDER BY l.id)::text FROM po_line_items l WHERE l.po_id = p.id), '')
      ) AS version
      FROM purchase_orders p
      WHERE p.id = ${purchaseOrderId} AND p.company_id = ${companyId}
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

/** The same for a client that loads a purchase order for editing; null for one of another company. */
export function readPurchaseOrderEditVersionForClient(
  purchaseOrderId: number,
  companyId: number
): Promise<string | null> {
  return readPurchaseOrderEditVersion(db, purchaseOrderId, companyId);
}
