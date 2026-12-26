/**
 * Where a bale is and what holds it, for the message of a refused scan: its
 * status and location, the loading or invoice it is on, and the dispatch batch
 * it was scanned into, with who scanned it and when. Read only when a scan is
 * refused, so an accepted scan costs nothing extra.
 */
import { errorFacts, type ErrorFact } from "@shared/errorFacts";
import { sql, type SQL } from "drizzle-orm";
import { HttpError, refusalBody } from "../../lib/httpError";
import { firstRow } from "../../lib/queryResult";

interface QueryRunner {
  execute(query: SQL): Promise<unknown>;
}

interface BaleWhereabouts extends Record<string, unknown> {
  reference: string;
  article: string | null;
  status: string | null;
  location: string | null;
  orderId: number | null;
  orderStatus: string | null;
  invoice: string | null;
  orderScannedBy: string | null;
  batch: string | null;
  batchScannedBy: string | null;
  batchScannedAt: string | null;
}

async function findBale(runner: QueryRunner, companyId: number, reference: string) {
  return firstRow<BaleWhereabouts>(
    await runner.execute(sql`
      SELECT fb.reference_number AS "reference", fb.article_code AS "article", fb.status, l.name AS "location",
             o.order_id AS "orderId", o.status AS "orderStatus", o.invoice_number AS "invoice",
             o.scanned_by AS "orderScannedBy", d.batch_number AS "batch", d.scanned_by AS "batchScannedBy",
             to_char(d.scanned_at, 'YYYY-MM-DD HH24:MI') AS "batchScannedAt"
      FROM factory_bales fb
      LEFT JOIN locations l ON l.id = fb.erp_location_id
      LEFT JOIN LATERAL (
        SELECT cob.order_id, co.status, co.invoice_number, COALESCE(u.username, cob.scanned_by) AS scanned_by
        FROM customer_order_bales cob
        JOIN customer_orders co ON co.id = cob.order_id
        LEFT JOIN users u ON u.id = cob.scanned_by
        WHERE cob.bale_id = fb.id AND co.company_id = fb.company_id
          AND co.deleted_at IS NULL AND co.status <> 'CANCELLED'
        ORDER BY cob.id DESC LIMIT 1
      ) o ON true
      LEFT JOIN LATERAL (
        SELECT b.batch_number, s.scanned_at, COALESCE(u.username, s.scanned_by) AS scanned_by
        FROM customer_dispatch_bale_scans s
        JOIN customer_dispatch_batches b ON b.id = s.batch_id
        LEFT JOIN users u ON u.id = s.scanned_by
        WHERE s.bale_id = fb.id AND s.company_id = fb.company_id AND s.removed_at IS NULL
        ORDER BY s.id DESC LIMIT 1
      ) d ON true
      WHERE fb.company_id = ${companyId} AND fb.deleted_at IS NULL
        AND (lower(fb.reference_number) = lower(${reference}) OR lower(fb.bale_code) = lower(${reference}))
      ORDER BY (lower(fb.reference_number) = lower(${reference})) DESC, fb.id DESC
      LIMIT 1
    `)
  );
}

function reasonFor(bale: BaleWhereabouts): string {
  const name = `Bale ${bale.reference}`;
  if (bale.orderId) {
    const holder = bale.invoice ? `invoice ${bale.invoice}` : `loading #${bale.orderId}`;
    return `${name} is already in ${holder} (${bale.orderStatus}). Remove it from that order first.`;
  }
  if (bale.batch) return `${name} is already scanned in dispatch batch ${bale.batch}.`;
  if (bale.status !== "IN_STOCK") return `${name} is not available: its status is ${bale.status ?? "not set"}.`;
  if (bale.location) return `${name} is in stock at ${bale.location}. Check that you are scanning at ${bale.location}.`;
  return `${name} is in stock but has no location. Set its location first.`;
}

function factsFor(bale: BaleWhereabouts): ErrorFact[] {
  return errorFacts({
    bale: bale.reference,
    article: bale.article,
    order: bale.orderId,
    invoice: bale.invoice,
    batch: bale.batch,
    status: bale.orderStatus ?? bale.status,
    location: bale.location,
    scannedBy: bale.orderId ? bale.orderScannedBy : bale.batchScannedBy,
    scannedAt: bale.orderId ? null : bale.batchScannedAt,
  });
}

/** The reason a scanned bale cannot be used, naming what holds it. */
export async function explainUnavailableBale(
  runner: QueryRunner,
  companyId: number,
  reference: string
): Promise<{ message: string; facts: ErrorFact[] }> {
  const bale = await findBale(runner, companyId, reference);
  if (!bale) {
    return { message: `Bale ${reference} was not found in this company.`, facts: errorFacts({ bale: reference }) };
  }
  return { message: reasonFor(bale), facts: factsFor(bale) };
}

/** The same reason as an error to throw from inside a transaction. */
export async function unavailableBaleError(
  runner: QueryRunner,
  companyId: number,
  reference: string,
  statusCode = 400
): Promise<HttpError> {
  const { message, facts } = await explainUnavailableBale(runner, companyId, reference);
  return HttpError.about(statusCode, message, facts);
}

/** A bale scanned twice into the same order. */
export function alreadyInThisOrder(
  bale: { referenceNumber: string | null; articleCode?: string | null },
  scanned: string,
  order: number
) {
  const reference = bale.referenceNumber || scanned;
  return refusalBody(`Bale ${reference} is already in this order`, {
    bale: reference,
    article: bale.articleCode,
    order,
  });
}

/** Bales can be exchanged only before the order leaves. */
export function exchangeNotAllowed(order: { id: number; status: string; invoiceNumber?: string | null }): HttpError {
  return HttpError.about(
    400,
    `Bales can only be exchanged on a FINALIZED or VERIFIED order. Order #${order.id} is ${order.status}.`,
    errorFacts({ order: order.id, invoice: order.invoiceNumber, status: order.status })
  );
}

/** Names the bales that already belong to a mix batch, and which batch. */
export function linkedToMixBatch(bales: { reference: string; mixBatchCode: string | null }[]) {
  const shown = bales.slice(0, 10).map((bale) => `${bale.reference} (${bale.mixBatchCode ?? "deleted batch"})`);
  const rest = bales.length > shown.length ? ` and ${bales.length - shown.length} more` : "";
  return refusalBody(`${bales.length} bale(s) are already linked to a mix batch: ${shown.join(", ")}${rest}`, {
    bale: bales.map((bale) => bale.reference).join(", "),
  });
}

export function selectedBalesMissing(selected: number[], found: { id: number }[]) {
  const known = new Set(found.map((bale) => bale.id));
  const missing = selected.filter((id) => !known.has(id));
  const ids = missing.slice(0, 10).join(", ");
  return {
    message: `${missing.length} of the selected bales no longer exist in this company (id ${ids}). Refresh the list and select again.`,
  };
}
