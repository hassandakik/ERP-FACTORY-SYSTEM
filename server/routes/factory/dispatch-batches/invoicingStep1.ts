// Extracted from ./invoicing.ts
import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../../db";
import { acquireProformaCapacityTransactionLock } from "../customer-orders/proformaCapacityConcurrency";
import { resultRows } from "../../../lib/queryResult";
import type { RawProformaLineRow } from "./invoicingTypes";

/**
 * Steps 1–4 of the generate-invoice transaction: take the proforma and batch
 * locks, validate the batch, its proforma and its rides, and load the active
 * scans. Runs inside the caller's transaction; a failed check throws.
 */
export async function generateDispatchInvoiceStep1(tx: DbTransaction, companyId: number, batchId: number) {
  // Invoicing consumes this batch's proforma capacity, so it serializes
  // against scanners and imports on the same proforma. Take the proforma
  // lock before the batch row lock, the ordering every protected path
  // follows, using an unlocked read for the id. The authoritative id from
  // the locked row is re-locked below in case it changed in between;
  // pg_advisory_xact_lock is re-entrant, so locking the same one twice is
  // free.
  const preBatchRows = await tx.execute(sql`
          SELECT proforma_id FROM customer_dispatch_batches
          WHERE id = ${batchId} AND company_id = ${companyId}
        `);
  const preBatchProformaId = resultRows(preBatchRows)[0]?.proforma_id;
  if (preBatchProformaId) {
    await acquireProformaCapacityTransactionLock(tx, {
      companyId,
      proformaId: Number(preBatchProformaId),
    });
  }

  // 1. Lock and validate batch
  const batchRows = await tx.execute(sql`
          SELECT * FROM customer_dispatch_batches
          WHERE id = ${batchId} AND company_id = ${companyId} FOR UPDATE
        `);
  const batch = resultRows(batchRows)[0];
  if (!batch) throw new Error("Dispatch batch not found");
  if (batch.status === "INVOICED") throw new Error("Batch already invoiced");
  if (batch.status === "CANCELLED") throw new Error("Batch is cancelled");

  if (batch.proforma_id && Number(batch.proforma_id) !== Number(preBatchProformaId)) {
    await acquireProformaCapacityTransactionLock(tx, {
      companyId,
      proformaId: Number(batch.proforma_id),
    });
  }

  // 2. Check proforma status
  let proforma = null;
  let proformaLines: RawProformaLineRow[] = [];
  if (batch.proforma_id) {
    const pfRows = await tx.execute(sql`SELECT * FROM customer_proformas WHERE id = ${batch.proforma_id} FOR UPDATE`);
    proforma = resultRows(pfRows)[0];
    if (!proforma) throw new Error("Linked proforma not found");
    if (proforma.status === "CANCELLED") throw new Error("Linked proforma is CANCELLED — cannot generate invoice");
    if (proforma.status === "FULLY_INVOICED")
      throw new Error("Linked proforma is FULLY_INVOICED — cannot generate another invoice");
    const plRows = await tx.execute(
      sql`SELECT * FROM customer_proforma_lines WHERE proforma_id = ${batch.proforma_id}`
    );
    proformaLines = resultRows<RawProformaLineRow>(plRows);
  }

  // 3. Check all rides are DISPATCHED
  const rideRows = await tx.execute(sql`
          SELECT id, status FROM customer_dispatch_truck_rides
          WHERE batch_id = ${batchId} AND company_id = ${companyId}
        `);
  const rides = resultRows(rideRows);
  const loadingRides = rides.filter((r) => r.status === "LOADING" || r.status === "DRAFT");
  if (loadingRides.length > 0)
    throw new Error(`${loadingRides.length} ride(s) are still in LOADING status. All rides must be DISPATCHED first.`);

  // 4. Load all active bale scans
  const scanRows = await tx.execute(sql`
          SELECT * FROM customer_dispatch_bale_scans
          WHERE batch_id = ${batchId} AND company_id = ${companyId} AND removed_at IS NULL
        `);
  const scans = resultRows<{
    bale_id: number;
    bale_reference: string | null;
    scanned_by: string | null;
    article_code: string | null;
    product_name: string | null;
    weight_kg: string | null;
    price_used: string | null;
    amount: string | null;
  }>(scanRows);
  if (scans.length === 0) throw new Error("No scanned bales found in this batch");

  return { batch, proforma, proformaLines, scans };
}

export type DispatchInvoiceStep1 = Awaited<ReturnType<typeof generateDispatchInvoiceStep1>>;
