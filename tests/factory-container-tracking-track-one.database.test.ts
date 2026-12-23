/**
 * Factory container tracking against PostgreSQL: one container number through
 * the carrier chain and the ParcelsApp fallback. The tracking sites are a stub
 * `fetch`; the container, its events, and checks are real rows in a
 * rolled-back transaction.
 */
import type { PoolClient } from "pg";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { trackOneFactoryContainerById } from "../server/services/factory-container-tracking/capacity-api";
import { getFactoryTrackingProgress } from "../server/services/factory-container-tracking/progress-quota";
import { withRolledBackPool } from "./helpers/routedPoolClient";

type Reply = { status?: number; body: unknown };
let seq = 0;
let sent: Array<{ url: string; body: Record<string, unknown> }> = [];

/** Answer each request with the next reply of the first site whose address matches. */
function sites(replies: Record<string, Reply[]>) {
  vi.stubGlobal("fetch", async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    sent.push({ url, body: init?.body ? JSON.parse(String(init.body)) : {} });
    const key = Object.keys(replies).find((name) => url.includes(name));
    const list = key ? replies[key] : [];
    const reply = list.length > 1 ? list.shift() : list[0];
    if (!reply) throw new Error(`unexpected address ${url}`);
    return new Response(JSON.stringify(reply.body), {
      status: reply.status ?? 200,
      headers: { "content-type": "application/json" },
    });
  });
}

async function container(client: PoolClient, number: string, extra: Record<string, unknown> = {}) {
  const tag = `FCT${process.pid}${++seq}`;
  const company = await client.query(
    "INSERT INTO companies(code,name,company_type) VALUES($1::varchar,$1::text,'factory') RETURNING id",
    [tag]
  );
  const values = { company_id: company.rows[0].id, container_number: number, status: "PENDING", ...extra };
  const names = Object.keys(values);
  const inserted = await client.query(
    `INSERT INTO factory_containers(${names.join(",")}) VALUES(${names.map((_, i) => `$${i + 1}`).join(",")}) RETURNING id`,
    Object.values(values)
  );
  return Number(inserted.rows[0].id);
}

const row = async (client: PoolClient, id: number) =>
  (
    await client.query(
      `SELECT arrival_date::text AS eta, tracking_provider AS provider, tracking_last_status AS status,
              tracking_error AS error, tracking_detected_carrier AS carrier,
              tracking_next_check_at > now() + interval '23 hours' AS next_day
         FROM factory_containers WHERE id=$1`,
      [id]
    )
  ).rows[0];

beforeEach(() => {
  sent = [];
  for (const key of ["CMA_CGM_API_KEY", "SEVENTEENTRACK_API_KEY", "PUBLIC_CARRIER_TRACKING_ENABLED"])
    vi.stubEnv(key, "");
  vi.stubEnv("PARCELSAPP_API_KEY", "test-key");
  vi.stubEnv("JSONCARGO_API_KEY", "test-key");
  const later = globalThis.setTimeout;
  // The clients wait seconds between polls; run those waits at once.
  vi.stubGlobal("setTimeout", (run: () => void, ms?: number) => later(run, ms === 5_000 || ms === 6_000 ? 0 : ms));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("tracking one factory container", () => {
  it("stores the shipment, its events and the arrival date from ParcelsApp", async () => {
    await withRolledBackPool(async (client) => {
      sites({
        parcelsapp: [
          {
            body: {
              done: true,
              shipments: [
                {
                  trackingId: "CMAU1234567",
                  attributes: { status: "In transit" },
                  estimatedArrival: "2026-11-20",
                  states: [
                    { date: "2026-10-02", status: "Sailed", location: "Antwerp", description: "Vessel departed" },
                    { date: "not a date", status: "Loaded", location: "Antwerp" },
                  ],
                },
              ],
            },
          },
        ],
      });
      const id = await container(client, "CMAU1234567", { destination: "Zambia", arrival_date: "2026-11-01" });
      const tracked = await trackOneFactoryContainerById(id);
      expect(tracked).toMatchObject({
        success: true,
        provider: "parcelsapp",
        lastStatus: "In transit",
        lastLocation: "Antwerp",
        lastDescription: "Vessel departed",
        oldEta: "2026-11-01",
        newEta: "2026-11-20",
        etaChanged: true,
        error: null,
        attempts: [{ provider: "parcelsapp", status: "success", error: null }],
      });
      expect(sent[0].body.shipments).toEqual([
        { trackingId: "CMAU1234567", destinationCountry: "Zambia", carrier: "CMA" },
      ]);
      expect(await row(client, id)).toEqual({
        eta: "2026-11-20",
        provider: "parcelsapp",
        status: "In transit",
        error: null,
        carrier: "CMA",
        next_day: true,
      });
      const events = await client.query(
        "SELECT event_status, event_time IS NOT NULL AS dated FROM factory_container_tracking_events WHERE container_id=$1 ORDER BY id",
        [id]
      );
      expect(events.rows).toEqual([
        { event_status: "Sailed", dated: true },
        { event_status: "Loaded", dated: false },
      ]);
    });
  });

  it("asks again without the carrier after a timeout and keeps the arrival date it had", async () => {
    await withRolledBackPool(async (client) => {
      const waiting = { body: { uuid: "u1", done: false } };
      const pending = Array.from({ length: 18 }, () => ({ body: { done: false, shipments: [] } }));
      const answer = { body: { shipments: [{ trackingId: "CGMU7654321", states: [{ status: "Gate out" }] }] } };
      sites({ parcelsapp: [waiting, ...pending, answer] });
      const id = await container(client, "CGMU7654321", { arrival_date: "2026-12-05", tracking_carrier_hint: "ANL" });
      const tracked = await trackOneFactoryContainerById(id);
      expect(tracked).toMatchObject({
        success: true,
        lastStatus: "Gate out",
        lastLocation: null,
        newEta: "2026-12-05",
        etaChanged: false,
      });
      expect(tracked.attempts).toEqual([
        { provider: "parcelsapp", status: "timeout", error: "Tracking request timed out after polling" },
        { provider: "parcelsapp_retry_no_hint", status: "success", error: null },
      ]);
      expect(sent[0].body.shipments).toMatchObject([{ carrier: "ANL", destinationCountry: "Congo" }]);
      expect(sent.at(-1)?.body.shipments).toEqual([{ trackingId: "CGMU7654321", destinationCountry: "Congo" }]);
    });
  });

  it("names the destination when both attempts time out, and the site's error when it refuses", async () => {
    await withRolledBackPool(async (client) => {
      sites({ parcelsapp: [{ body: { uuid: "u2", done: false } }] });
      const slow = await container(client, "APZU1111111");
      expect(await trackOneFactoryContainerById(slow)).toMatchObject({
        success: false,
        error: "Carrier timed out (dest=Congo)",
      });
      expect(await row(client, slow)).toMatchObject({ error: "Carrier timed out (dest=Congo)", status: null });

      sites({ parcelsapp: [{ status: 401, body: { error: "bad key" } }] });
      const refused = await container(client, "APZU2222222");
      const failed = await trackOneFactoryContainerById(refused);
      expect(failed.error).toMatch(/^ParcelsApp POST failed: 401/);
      expect(failed.attempts).toMatchObject([{ provider: "parcelsapp", status: "error" }]);
    });
  });

  it("says no provider is set up when no key exists", async () => {
    await withRolledBackPool(async (client) => {
      vi.stubEnv("PARCELSAPP_API_KEY", "");
      const id = await container(client, "CMDU1234567");
      expect(await trackOneFactoryContainerById(id)).toMatchObject({
        success: false,
        provider: null,
        attempts: [],
        error: "No tracking provider configured",
      });
      expect(getFactoryTrackingProgress(id).map((step) => [step.provider, step.status])).toEqual([
        ["HTTP scraper", "skip"],
        ["CMA CGM API", "skip"],
        ["CMA public HTTP", "skip"],
      ]);
    });
  });

  it("refreshes the arrival date from JSONCargo before the status chain, and survives its failure", async () => {
    await withRolledBackPool(async (client) => {
      const msc = {
        body: { TrackingDetails: { TrackingActivities: [{ ActivityDescription: "Discharged", Location: "Beira" }] } },
      };
      sites({ jsoncargo: [{ body: { data: { eta_final_destination: "2026-12-24T08:00:00Z" } } }], "msc.com": [msc] });
      const id = await container(client, "MSCU1234567", { tracking_carrier_hint: "MSC", tracking_enabled: true });
      expect(await trackOneFactoryContainerById(id)).toMatchObject({
        success: true,
        provider: "http_scraper",
        lastStatus: "Discharged",
        lastLocation: "Beira",
        oldEta: null,
        newEta: "2026-12-24",
      });

      sites({ jsoncargo: [{ status: 404, body: {} }], "msc.com": [msc] });
      const unknown = await container(client, "MSCU7654321", { tracking_carrier_hint: "MSC", tracking_enabled: true });
      expect(await trackOneFactoryContainerById(unknown)).toMatchObject({ success: true, newEta: null });
      const again = await trackOneFactoryContainerById(unknown);
      expect(again.success).toBe(true);
      expect(sent.filter((call) => call.url.includes("jsoncargo"))).toHaveLength(2);
    });
  });

  it("refuses an invalid number, a closed container and an unknown one", async () => {
    await withRolledBackPool(async (client) => {
      sites({});
      const bad = await container(client, "TBA-1");
      const message = 'Invalid container number format: "TBA-1" (must be 4 letters + 7 digits)';
      expect(await trackOneFactoryContainerById(bad)).toMatchObject({
        success: false,
        error: message,
        attempts: [{ provider: "skipped", status: "invalid_container_number", error: message }],
      });
      const closed = await container(client, "CMAU9999999", { status: "Offloaded" });
      await expect(trackOneFactoryContainerById(closed)).rejects.toThrow("Tracking is disabled for offloaded");
      await expect(trackOneFactoryContainerById(-1)).rejects.toThrow("Container not found");
      expect(sent).toEqual([]);
    });
  });
});
