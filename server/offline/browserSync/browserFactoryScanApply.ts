import type { PoolClient } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { and, eq } from "drizzle-orm";
import * as schema from "@shared/schema";
import { parseBrowserFactoryScan, type BrowserFactoryScanInput } from "@shared/browserTransactionInput";
import { Phase9EventConflict } from "../../edge/cloudEventStore.mjs";
import { authorize, replaySession, type Phase9FactoryRequestEvent } from "../../edge/factoryRequestApplyHelpers";
import { getReplayApp, injectRequest } from "../factoryReplay/injectRequest";
import { runWithPinnedDbClient } from "../../lib/pinnedDbClient";
import { DAILY_SCAN_VISIBLE_PRODUCT_SQL } from "../../services/factory/daily-scan/factoryDailyScanPolicy";
import { browserDispatchScanFingerprint } from "./browserDispatchScanFingerprint";

const held = (reason: string) => new Phase9EventConflict("PHASE9_BROWSER_FACTORY_SCAN_REVIEW_REQUIRED", { reason });
function inputOf(event: Phase9FactoryRequestEvent): BrowserFactoryScanInput {
  const p = event.payload;
  const input = parseBrowserFactoryScan(JSON.parse(p.bodyJson));
  const daily = input.scanType === "daily";
  const route = daily ? "/api/factory/daily-bale-scans" : "/api/factory/dispatch-truck-rides/:id/scan-bale";
  const path = daily ? route : `/api/factory/dispatch-truck-rides/${input.rideId}/scan-bale`;
  if (
    input.companyId !== event.companyId ||
    p.factoryCompanyId !== event.companyId ||
    p.companyId !== event.companyId ||
    p.businessDate !== input.businessDate ||
    p.method !== "POST" ||
    p.route !== route ||
    p.path !== path ||
    p.query !== "" ||
    Object.keys(p.headers).length ||
    p.writes.length ||
    p.localRefs.length
  )
    throw held("invalid_browser_scan");
  return input;
}

async function preflight(client: PoolClient, event: Phase9FactoryRequestEvent, input: BrowserFactoryScanInput) {
  if (input.scanType === "daily") {
    const found = await client.query(
      `SELECT fb.id FROM factory_bales fb WHERE fb.company_id=$1 AND fb.id=$2 AND fb.reference_number=$3
         AND fb.stock_entry_date=$4::date AND fb.deleted_at IS NULL AND ${DAILY_SCAN_VISIBLE_PRODUCT_SQL} FOR SHARE`,
      [event.companyId, input.baleId, input.referenceNumber, input.businessDate]
    );
    if (found.rows.length !== 1) throw held("production_bale_changed");
    return;
  }
  const tx = drizzle(client, { schema });
  const [batch] = await tx
    .select()
    .from(schema.customerDispatchBatches)
    .where(
      and(
        eq(schema.customerDispatchBatches.id, input.batchId),
        eq(schema.customerDispatchBatches.companyId, event.companyId)
      )
    )
    .for("update");
  const [ride] = await tx
    .select()
    .from(schema.customerDispatchTruckRides)
    .where(
      and(
        eq(schema.customerDispatchTruckRides.id, input.rideId),
        eq(schema.customerDispatchTruckRides.companyId, event.companyId),
        eq(schema.customerDispatchTruckRides.batchId, input.batchId)
      )
    )
    .for("update");
  if (!batch || !ride) throw held("dispatch_target_changed");
  const customer = await client.query("SELECT id FROM customers WHERE id=$1 AND company_id=$2 FOR SHARE", [
    batch.customerId,
    event.companyId,
  ]);
  if (customer.rows.length !== 1) throw held("dispatch_customer_changed");
  let lines: unknown[] = [];
  if (batch.proformaId) {
    const proforma = await client.query("SELECT id FROM customer_proformas WHERE id=$1 AND company_id=$2 FOR UPDATE", [
      batch.proformaId,
      event.companyId,
    ]);
    if (proforma.rows.length !== 1) throw held("dispatch_proforma_changed");
    lines = await tx
      .select()
      .from(schema.customerProformaLines)
      .where(eq(schema.customerProformaLines.proformaId, batch.proformaId))
      .for("share");
  }
  if (browserDispatchScanFingerprint(batch, ride, lines) !== input.dispatchFingerprint)
    throw held("dispatch_batch_or_price_changed");
  const bale = await client.query(
    "SELECT id FROM factory_bales WHERE company_id=$1 AND reference_number=$2 AND status='IN_STOCK' AND deleted_at IS NULL FOR UPDATE",
    [event.companyId, input.referenceNumber]
  );
  if (bale.rows.length !== 1) throw held("bale_unavailable");
}

interface ScanResult {
  outcome: "cloud-applied";
  cloudRef: number;
  businessDate: string;
}
async function apply(client: PoolClient, event: Phase9FactoryRequestEvent, _context?: unknown): Promise<ScanResult> {
  const input = inputOf(event);
  await preflight(client, event, input);
  const app = getReplayApp();
  if (!app) throw new Error("PHASE9_FACTORY_REPLAY_APP_MISSING");
  const { session, csrfToken } = await replaySession(client, event);
  const daily = input.scanType === "daily";
  const body = daily
    ? { scanDate: input.businessDate, referenceNumber: input.referenceNumber }
    : { barcode: input.referenceNumber };
  const page = daily
    ? "/factory/bale-stock-entry"
    : `/factory/dispatch-batches/${input.batchId}/rides/${input.rideId}/scan`;
  // Never replay the envelope's caller-supplied HTTP data; construct the
  // exact vetted route, headers and body from the strict scan input.
  const response = await runWithPinnedDbClient(client, () =>
    injectRequest(app, {
      method: "POST",
      url: event.payload.path,
      headers: {
        "x-csrf-token": csrfToken,
        "x-app-mode": "factory",
        "x-factory-page": page,
        "x-client-date": input.businessDate,
      },
      body: JSON.stringify(body),
      session,
    })
  );
  if (response.status >= 500 || [408, 425, 429].includes(response.status))
    throw new Error("PHASE9_FACTORY_REPLAY_FAILED");
  if (response.status !== 201) throw held("live_scan_refused");
  let result: { id?: number; scan?: { id?: number } };
  try {
    result = JSON.parse(response.body);
  } catch {
    throw new Error("PHASE9_FACTORY_REPLAY_FAILED");
  }
  const cloudRef = Number(daily ? result.id : result.scan?.id);
  if (!Number.isSafeInteger(cloudRef) || cloudRef <= 0) throw new Error("PHASE9_FACTORY_REPLAY_FAILED");
  return { outcome: "cloud-applied", cloudRef, businessDate: input.businessDate };
}
async function verify(client: PoolClient, event: Phase9FactoryRequestEvent, result: ScanResult): Promise<boolean> {
  const input = inputOf(event);
  if (input.scanType === "daily") {
    const row = await client.query(
      `SELECT 1 FROM factory_daily_bale_scans s JOIN factory_bales b
        ON b.company_id=$1::int AND b.id=$2 AND b.reference_number=s.reference_number
        WHERE s.id=$3 AND s.company_id=$1::int::text AND s.reference_number=$4
         AND s.scan_date=$5::date AND s.scanned_by_user_id=$6`,
      [event.companyId, input.baleId, result.cloudRef, input.referenceNumber, input.businessDate, event.actorUserId]
    );
    return row.rows.length === 1;
  }
  const row = await client.query(
    `SELECT 1 FROM customer_dispatch_bale_scans s JOIN factory_bales b ON b.id=s.bale_id AND b.company_id=s.company_id
       WHERE s.id=$1 AND s.company_id=$2 AND s.batch_id=$3 AND s.truck_ride_id=$4
       AND s.bale_reference=$5 AND s.removed_at IS NULL AND b.reference_number=$5
       AND b.status='RESERVED_FOR_DISPATCH' AND b.deleted_at IS NULL`,
    [result.cloudRef, event.companyId, input.batchId, input.rideId, input.referenceNumber]
  );
  return row.rows.length === 1;
}

export const browserFactoryScanHandler = Object.freeze({ authorize, apply, verify });
