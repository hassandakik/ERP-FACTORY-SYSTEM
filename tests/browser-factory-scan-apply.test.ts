import express from "express";
import { describe, expect, it } from "vitest";
import type { PoolClient } from "pg";
import { getTableColumns, type Table } from "drizzle-orm";
import * as schema from "@shared/schema";
import { browserFactoryScanHandler } from "../server/offline/browserSync/browserFactoryScanApply";
import { browserDispatchScanFingerprint } from "../server/offline/browserSync/browserDispatchScanFingerprint";
import type { Phase9FactoryRequestEvent } from "../server/edge/factoryRequestApplyHelpers";
import { setReplayApp } from "../server/offline/factoryReplay/injectRequest";

const DAILY_ROUTE = "/api/factory/daily-bale-scans";
const DISPATCH_ROUTE = "/api/factory/dispatch-truck-rides/:id/scan-bale";

type Payload = Phase9FactoryRequestEvent["payload"];
const daily = { scanType: "daily", companyId: 3, businessDate: "2026-05-01", baleId: 8, referenceNumber: "REF-8" };
const dispatchInput = (fingerprint: string) => ({
  scanType: "dispatch",
  companyId: 3,
  businessDate: "2026-05-01",
  batchId: 4,
  rideId: 5,
  referenceNumber: "REF-9",
  dispatchFingerprint: fingerprint,
});

function event(body: object, over: Partial<Payload> = {}): Phase9FactoryRequestEvent {
  const isDaily = "baleId" in body;
  return {
    sequence: "1",
    operationId: "op",
    companyId: 3,
    actorUserId: "u1",
    kind: "factory.request.v1",
    localRef: 1,
    payloadSha256: "sha",
    payload: {
      kind: "factory.request.v1",
      requestId: "r",
      companyId: 3,
      factoryCompanyId: 3,
      actorUserId: "u1",
      actorUsername: "clerk",
      businessDate: "2026-05-01",
      method: "POST",
      route: isDaily ? DAILY_ROUTE : DISPATCH_ROUTE,
      path: isDaily ? DAILY_ROUTE : "/api/factory/dispatch-truck-rides/5/scan-bale",
      query: "",
      headers: {},
      bodyJson: JSON.stringify(body),
      localRef: 1,
      localRefs: [],
      writes: [],
      ...over,
    },
  };
}

/** A drizzle array-mode row for `table` from the named fields (others null). */
function arrayRow(table: Table, values: Record<string, unknown>): unknown[] {
  return Object.keys(getTableColumns(table)).map((key) => values[key] ?? null);
}

type Rows = { rows: unknown[] };
function client(answer: (text: string, params: unknown[]) => Rows) {
  const seen: string[] = [];
  const fake = {
    query: async (config: string | { text: string }, params?: unknown[]) => {
      const text = typeof config === "string" ? config : config.text;
      seen.push(text);
      return answer(text, params ?? []);
    },
  } as PoolClient;
  return { fake, seen };
}

const held = (reason: string) => ({ message: "PHASE9_BROWSER_FACTORY_SCAN_REVIEW_REQUIRED", detail: { reason } });

describe("browser factory scan envelope checks", () => {
  it.each([
    ["another company in the input", event({ ...daily, companyId: 4 })],
    ["another factory company", event(daily, { factoryCompanyId: 9 })],
    ["another payload company", event(daily, { companyId: 9 })],
    ["another business date", event(daily, { businessDate: "2026-05-02" })],
    ["a non-POST method", event(daily, { method: "PUT" })],
    ["another route", event(daily, { route: DISPATCH_ROUTE })],
    ["another path", event(daily, { path: "/api/other" })],
    ["a query string", event(daily, { query: "?x=1" })],
    ["custom headers", event(daily, { headers: { a: "b" } })],
    ["captured writes", event(daily, { writes: [{ table: "t", op: "I", key: { id: 1 }, before: null }] })],
    ["local references", event(daily, { localRefs: [2] })],
    [
      "a dispatch path for another ride",
      event(dispatchInput("a".repeat(64)), { path: "/api/factory/dispatch-truck-rides/6/scan-bale" }),
    ],
  ])("holds %s for review", async (_label, scan) => {
    const { fake, seen } = client(() => ({ rows: [] }));
    await expect(browserFactoryScanHandler.apply(fake, scan)).rejects.toMatchObject(held("invalid_browser_scan"));
    expect(seen).toEqual([]);
  });
});

describe("daily scan preflight", () => {
  it("holds a bale that no longer matches the production entry", async () => {
    const { fake } = client(() => ({ rows: [] }));
    await expect(browserFactoryScanHandler.apply(fake, event(daily))).rejects.toMatchObject(
      held("production_bale_changed")
    );
  });

  it("needs the replay application once the bale is confirmed", async () => {
    const { fake } = client(() => ({ rows: [{ id: 8 }] }));
    await expect(browserFactoryScanHandler.apply(fake, event(daily))).rejects.toThrow(
      "PHASE9_FACTORY_REPLAY_APP_MISSING"
    );
  });
});

describe("dispatch scan preflight", () => {
  const batch = {
    id: 4,
    companyId: 3,
    customerId: 6,
    status: "LOADING",
    finalOrderId: null,
    cancelledAt: null,
    priceMode: "PER_BALE",
    currency: "USD",
    proformaId: 7,
    batchNumber: "B-4",
    destination: "Kinshasa",
  };
  const ride = { id: 5, companyId: 3, batchId: 4, status: "LOADING", rideNumber: 1, truckPlate: "T", driverName: "D" };
  const line = { id: 11, proformaId: 7, articleCode: "ART", quantity: 3, pricePerBale: "10.00" };
  const fingerprint = browserDispatchScanFingerprint(batch, ride, [line]) ?? "";

  function world(
    over: { batch?: boolean; ride?: boolean; customer?: boolean; proforma?: boolean; bale?: boolean } = {}
  ) {
    const on = { batch: true, ride: true, customer: true, proforma: true, bale: true, ...over };
    return client((text) => {
      if (text.includes('from "customer_dispatch_batches"'))
        return { rows: on.batch ? [arrayRow(schema.customerDispatchBatches, batch)] : [] };
      if (text.includes('from "customer_dispatch_truck_rides"'))
        return { rows: on.ride ? [arrayRow(schema.customerDispatchTruckRides, ride)] : [] };
      if (text.includes('from "customer_proforma_lines"'))
        return { rows: [arrayRow(schema.customerProformaLines, line)] };
      if (text.includes("FROM customers")) return { rows: on.customer ? [{ id: 6 }] : [] };
      if (text.includes("FROM customer_proformas")) return { rows: on.proforma ? [{ id: 7 }] : [] };
      if (text.includes("FROM factory_bales")) return { rows: on.bale ? [{ id: 9 }] : [] };
      return { rows: [] };
    });
  }

  it.each([
    ["missing batch", { batch: false }, "dispatch_target_changed"],
    ["missing ride", { ride: false }, "dispatch_target_changed"],
    ["missing customer", { customer: false }, "dispatch_customer_changed"],
    ["missing proforma", { proforma: false }, "dispatch_proforma_changed"],
    ["unavailable bale", { bale: false }, "bale_unavailable"],
  ])("holds a %s", async (_label, over, reason) => {
    const { fake } = world(over);
    await expect(browserFactoryScanHandler.apply(fake, event(dispatchInput(fingerprint)))).rejects.toMatchObject(
      held(reason)
    );
  });

  it("holds a changed batch or price and otherwise reaches the replay application", async () => {
    await expect(
      browserFactoryScanHandler.apply(world().fake, event(dispatchInput("b".repeat(64))))
    ).rejects.toMatchObject(held("dispatch_batch_or_price_changed"));
    await expect(browserFactoryScanHandler.apply(world().fake, event(dispatchInput(fingerprint)))).rejects.toThrow(
      "PHASE9_FACTORY_REPLAY_APP_MISSING"
    );
  });
});

describe("verify", () => {
  const result = { outcome: "cloud-applied" as const, cloudRef: 77, businessDate: "2026-05-01" };
  it.each([
    ["daily", event(daily), "factory_daily_bale_scans"],
    ["dispatch", event(dispatchInput("a".repeat(64))), "customer_dispatch_bale_scans"],
  ])("checks the %s scan row it committed", async (_label, scan, table) => {
    const found = client(() => ({ rows: [{ "?column?": 1 }] }));
    expect(await browserFactoryScanHandler.verify(found.fake, scan, result)).toBe(true);
    expect(found.seen[0]).toContain(table);
    expect(await browserFactoryScanHandler.verify(client(() => ({ rows: [] })).fake, scan, result)).toBe(false);
  });
});

describe("replay through the live route (runs last: installs the replay app)", () => {
  const reply = { status: 201, body: "{}" };
  const seen: Array<{ url: string; page: string | undefined; body: unknown }> = [];
  const app = express();
  app.use(express.json());
  app.post(/.*/, (req, res) => {
    seen.push({ url: req.url, page: req.get("x-factory-page"), body: req.body });
    res.status(reply.status).type("application/json").send(reply.body);
  });

  const actor = () =>
    client((text) => {
      if (text.includes("FROM users u")) return { rows: [{ active: true, username: "clerk", role: "Admin" }] };
      if (text.includes("user_credential_versions")) return { rows: [{ credential_version: 2 }] };
      return { rows: [{ id: 8 }] };
    });

  it.each([
    [201, JSON.stringify({ id: 41 }), { outcome: "cloud-applied", cloudRef: 41, businessDate: "2026-05-01" }],
    [201, "not json", "PHASE9_FACTORY_REPLAY_FAILED"],
    [201, JSON.stringify({ id: 0 }), "PHASE9_FACTORY_REPLAY_FAILED"],
    [500, "{}", "PHASE9_FACTORY_REPLAY_FAILED"],
    [429, "{}", "PHASE9_FACTORY_REPLAY_FAILED"],
    [409, "{}", "live_scan_refused"],
  ])("maps a daily replay answering %i %s", async (status, body, expected) => {
    setReplayApp(app);
    Object.assign(reply, { status, body });
    const run = browserFactoryScanHandler.apply(actor().fake, event(daily));
    if (typeof expected === "object") await expect(run).resolves.toEqual(expected);
    else if (expected === "live_scan_refused") await expect(run).rejects.toMatchObject(held(expected));
    else await expect(run).rejects.toThrow(expected);
    expect(seen.at(-1)).toEqual({
      url: DAILY_ROUTE,
      page: "/factory/bale-stock-entry",
      body: { scanDate: "2026-05-01", referenceNumber: "REF-8" },
    });
  });
});
