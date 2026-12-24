/**
 * Factory container tracking through the carriers' own sites: the CMA chain
 * (official API, public page, 17track), Maersk's public page and MSC. The
 * sites are a stub `fetch`; no browser is found, so none is started.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { trackOneFactoryContainerById } from "../server/services/factory-container-tracking/capacity-api";
import { getFactoryTrackingProgress } from "../server/services/factory-container-tracking/progress-quota";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

type Reply = { status?: number; body?: unknown; type?: string };

/** Answer by the first site whose address matches; any other address is an error. */
function sites(replies: Record<string, Reply>) {
  vi.stubGlobal("fetch", async (input: string | URL) => {
    const url = String(input);
    const key = Object.keys(replies).find((name) => url.includes(name));
    if (!key) throw new Error(`unexpected address ${url}`);
    const { status = 200, body = {}, type = "application/json" } = replies[key];
    const text = typeof body === "string" ? body : JSON.stringify(body);
    return new Response(text, { status, headers: { "content-type": type } });
  });
}

let seq = 1_000_000;
async function track(w: FactoryWorld, prefix: string, extra: object = {}) {
  seq += 1;
  const number = `${prefix}${seq}`;
  const id = await rowInserter(w.one)("factory_containers", {
    company_id: w.companyId,
    container_number: number,
    status: "PENDING",
    ...extra,
  });
  const result = await trackOneFactoryContainerById(id);
  const [saved] = await w.q(
    `SELECT arrival_date::text AS eta, tracking_provider AS provider, tracking_last_status AS status
       FROM factory_containers WHERE id = $1`,
    [id]
  );
  const steps = getFactoryTrackingProgress(id).map((step) => `${step.provider}: ${step.status}`);
  return { result, saved, steps, id };
}

const event = (code: "ACT" | "PLN", label: string | undefined, eventDateTime: string, type?: string) => ({
  eventType: "TRANSPORT",
  eventClassifierCode: code,
  eventDateTime,
  transportEventTypeCode: type,
  carrierSpecificData: { internalEventLabel: label, shipmentLocationType: "POD" },
  transportCall: { location: { locationName: "Beira" } },
});

beforeEach(() => {
  for (const key of ["PARCELSAPP_API_KEY", "JSONCARGO_API_KEY", "CMA_CGM_API_KEY", "SEVENTEENTRACK_API_KEY"])
    vi.stubEnv(key, "");
  // Nothing on the path and no configured browser: the Maersk browser step is skipped.
  vi.stubEnv("PATH", "");
  vi.stubEnv("PUPPETEER_EXECUTABLE_PATH", "");
  vi.stubEnv("PUPPETEER_CACHE_DIR", "/nonexistent");
  const later = globalThis.setTimeout;
  vi.stubGlobal("setTimeout", (run: () => void, ms?: number) => later(run, ms === 5_000 ? 0 : ms));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const useCmaSites = () => {
  vi.stubEnv("CMA_CGM_API_KEY", "key");
  vi.stubEnv("SEVENTEENTRACK_API_KEY", "key");
  vi.stubEnv("PUBLIC_CARRIER_TRACKING_ENABLED", "true");
  vi.stubEnv("CMA_PUBLIC_TRACKING_ENABLED", "true");
};

describe("CMA containers", () => {
  it("take status and arrival date from the official API, and keep an arrival date it does not give", async () => {
    await withFactoryWorld(async (w) => {
      useCmaSites();
      const planned = event("PLN", undefined, "2026-11-20T00:00:00Z", "ARRI");
      sites({ "apis.cma-cgm.net": { body: [event("ACT", "Loaded", "2026-10-01T00:00:00Z"), planned] } });
      const loaded = await track(w, "CMAU");
      expect(loaded.result).toMatchObject({ success: true, lastStatus: "Loaded", lastLocation: "Beira" });
      expect(loaded.saved).toEqual({ eta: "2026-11-20", provider: "cma_cgm_api", status: "Loaded" });
      sites({ "apis.cma-cgm.net": { body: [event("ACT", "Discharged", "2026-10-02T00:00:00Z")] } });
      expect((await track(w, "CMAU", { arrival_date: "2026-12-01" })).saved).toMatchObject({ eta: "2026-12-01" });
      expect((await track(w, "CMAU")).saved).toMatchObject({ eta: null, status: "Discharged" });
    });
  });

  it("go on to the public page, then to 17track, and say what each answered", async () => {
    await withFactoryWorld(async (w) => {
      useCmaSites();
      const nothing = { body: [] };
      sites({
        "apis.cma-cgm.net": nothing,
        "www.cma-cgm.com": {
          body: { shipment: { eta: "2026-11-05", events: [{ status: "Sailed", date: "2026-10-03" }] } },
        },
      });
      const open = await track(w, "CMDU");
      expect(open.saved).toEqual({ eta: "2026-11-05", provider: "cma_public", status: "Sailed" });
      expect(open.steps).toEqual(["HTTP scraper: skip", "CMA CGM API: skip", "CMA public HTTP: success"]);

      const info = (track_info: object) => ({
        body: { code: 0, data: { accepted: [{ number: `CGMU${seq + 1}`, track_info }] } },
      });
      const last = {
        latest_status: { status: "InTransit" },
        latest_event: { location: "Durban", time_iso: "2026-10-04T00:00:00Z", description: "At sea" },
        time_metrics: { estimated_delivery_date: { to: "2026-11-09" } },
      };
      const seventeen = (reply: Reply) =>
        sites({
          "apis.cma-cgm.net": { status: 500 },
          "www.cma-cgm.com": { status: 403 },
          "17track.net/track/v2.2/register": { body: { code: 0, data: {} } },
          "17track.net": reply,
        });
      seventeen(info(last));
      const third = await track(w, "CGMU");
      expect(third.steps).toEqual([
        "HTTP scraper: skip",
        "CMA CGM API: fail",
        "CMA public HTTP: blocked",
        "17track API (CMA): success",
      ]);
      expect(third.saved).toEqual({ eta: "2026-11-09", provider: "17track", status: "InTransit" });
      seventeen(info({}));
      expect((await track(w, "CGMU")).saved).toEqual({ eta: null, provider: "17track", status: null });
      seventeen({ body: { code: 0, data: { rejected: [] } } });
      const none = await track(w, "CGMU");
      expect(none.steps.at(-1)).toBe("17track API (CMA): fail");
      expect(none.result).toMatchObject({ success: false, error: "No tracking provider configured" });
      const checks = await w.q(
        "SELECT provider, status, error_message FROM factory_container_tracking_checks WHERE container_id = $1 ORDER BY id",
        [none.id]
      );
      expect(checks).toEqual([
        { provider: "cma_cgm_api", status: "error", error_message: "http_500" },
        { provider: "cma_public", status: "blocked", error_message: "blocked_http_403" },
        { provider: "17track", status: "no_data", error_message: "No tracking data returned by 17track" },
      ]);
    });
  });
});

describe("Maersk and MSC containers", () => {
  it("read Maersk's public page, with or without a status or an arrival date", async () => {
    await withFactoryWorld(async (w) => {
      const maersk = (reply: Reply) => sites({ "parcelsapp.com": { status: 500 }, "www.maersk.com": reply });
      maersk({ body: { eta: "2026-11-11", events: [{ status: "Gate in", date: "2026-10-05", location: "Beira" }] } });
      const moving = await track(w, "MSKU");
      expect(moving.saved).toEqual({ eta: "2026-11-11", provider: "maersk_public", status: "Gate in" });
      expect(moving.steps).toContain("Maersk Puppeteer: skip");
      maersk({ body: { events: [{ date: "2026-10-05" }] } });
      expect((await track(w, "MSKU")).saved).toEqual({ eta: null, provider: "maersk_public", status: null });
      maersk({ body: { eta: "2026-11-11" } });
      const onlyEta = await track(w, "MSKU");
      expect(onlyEta.steps).toContain("Maersk public HTTP: fail");
      for (const [reply, status, error] of [
        [{ status: 403 }, "blocked", "blocked_http_403"],
        [{ status: 500 }, "error", "http_500"],
        [{ body: "captcha", type: "text/html" }, "blocked", "captcha_challenge"],
      ] as const) {
        maersk(reply);
        const { id, result } = await track(w, "MRKU");
        expect(result.success).toBe(false);
        expect(
          await w.q(
            "SELECT status, error_message FROM factory_container_tracking_checks WHERE container_id = $1 AND provider = 'maersk_public'",
            [id]
          )
        ).toEqual([{ status, error_message: error }]);
      }
      // The same container is not asked for again within six hours.
      await w.q("UPDATE factory_containers SET tracking_last_checked_at = NULL WHERE company_id = $1", [w.companyId]);
      expect((await trackOneFactoryContainerById(onlyEta.id)).success).toBe(false);
      expect(getFactoryTrackingProgress(onlyEta.id).map((step) => `${step.provider}: ${step.status}`)).toContain(
        "Maersk public HTTP: skip"
      );
    });
  });

  it("accept an MSC answer without a status", async () => {
    await withFactoryWorld(async (w) => {
      sites({ "msc.com": { body: { TrackingDetails: { TrackingActivities: [{ Location: "Beira" }] } } } });
      const { saved, steps } = await track(w, "MSCU");
      expect(saved).toMatchObject({ provider: "http_scraper", eta: null });
      expect(steps).toEqual(["HTTP scraper: success"]);
    });
  });
});
