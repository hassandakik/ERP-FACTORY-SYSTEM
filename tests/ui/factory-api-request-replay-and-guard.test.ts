/**
 * factoryApi.ts, beyond the post-offload preview and compact scan cases in
 * factory-api-request-behavior.test.ts: a historical replay apply is rebuilt
 * from the server's prepared state (never the live checkboxes) and is
 * one-shot, empty responses pass through untouched, and a production build
 * only logs an ERP-only endpoint used in Factory mode.
 */
import { factoryApiRequest, getApiRequest } from "@/lib/factoryApi";
import { HISTORICAL_REPLAY_APPLY_PATH } from "@/lib/historicalReplayPreparedRequest";
import { queryClient } from "@/lib/queryClient";
import { installFakeApi, respond } from "./fakeApi";

const CHARGES = "/api/factory/containers/12/post-offload-charges";

const prepared = {
  confirmationToken: "replay-token-1",
  safeSupplierIds: [9, 4, 4],
  frozenOptions: { includeCompletedBatches: true, includeFinalizedBales: false },
  algorithmVersion: "v8",
  fingerprint: "fp-1",
};

beforeEach(() => queryClient.clear());
afterEach(() => vi.unstubAllEnvs());

describe("historical replay apply", () => {
  it("rebuilds the apply from the prepared state, ignoring the live selection, and only once", async () => {
    const api = installFakeApi();
    api.post(HISTORICAL_REPLAY_APPLY_PATH, ({ body }) =>
      (body as { dryRun?: boolean }).dryRun ? prepared : { applied: true }
    );

    await factoryApiRequest("POST", HISTORICAL_REPLAY_APPLY_PATH, { dryRun: true, supplierIds: [4, 9] });
    await factoryApiRequest("POST", HISTORICAL_REPLAY_APPLY_PATH, {
      confirmationToken: "replay-token-1",
      supplierIds: [1, 2, 3],
      includeFinalizedBales: true,
    });
    await factoryApiRequest("POST", HISTORICAL_REPLAY_APPLY_PATH, {
      confirmationToken: "replay-token-1",
      supplierIds: [1, 2, 3],
    });

    const [, apply, retry] = api.callsTo("POST", HISTORICAL_REPLAY_APPLY_PATH).map((call) => call.body);
    expect(apply).toEqual({
      dryRun: false,
      confirmationToken: "replay-token-1",
      supplierIds: [4, 9],
      includeCompletedBatches: true,
      includeFinalizedBales: false,
      algorithmVersion: "v8",
      fingerprint: "fp-1",
    });
    // The prepared state is forgotten after one apply; a retry carries the token only.
    expect(retry).toEqual({ dryRun: false, confirmationToken: "replay-token-1" });
  });

  it("does not remember a preparation the server answered without a body", async () => {
    const api = installFakeApi();
    api.post(HISTORICAL_REPLAY_APPLY_PATH, ({ body }) =>
      (body as { dryRun?: boolean }).dryRun ? respond(204) : { applied: true }
    );

    const response = await getApiRequest("erp")("POST", HISTORICAL_REPLAY_APPLY_PATH, { dryRun: true });
    expect(response.status).toBe(204);
    await getApiRequest("erp")("POST", HISTORICAL_REPLAY_APPLY_PATH, {
      confirmationToken: "unknown-token",
      supplierIds: [1],
    });

    expect(api.callsTo("POST", HISTORICAL_REPLAY_APPLY_PATH)[1].body).toEqual({
      dryRun: false,
      confirmationToken: "unknown-token",
    });
  });
});

describe("responses without a body", () => {
  it("sends a post-offload charge whose body is not an object without a preview", async () => {
    const api = installFakeApi();
    api.post(CHARGES, respond(201, { id: 1 }));

    await factoryApiRequest("POST", CHARGES, ["not", "an", "object"]);

    expect(api.callsTo("POST", `${CHARGES}/preview`)).toHaveLength(0);
    expect(api.callsTo("POST", CHARGES)[0].body).toEqual(["not", "an", "object"]);
  });

  it("refetches no reports when a saved charge answers without a body", async () => {
    const api = installFakeApi();
    api.patch(`${CHARGES}/:id`, respond(204));
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    const response = await factoryApiRequest("PATCH", `${CHARGES}/4`, { amountUsd: "12" });

    expect(response.status).toBe(204);
    expect(invalidate).not.toHaveBeenCalled();
    invalidate.mockRestore();
  });

  it("passes an empty bale-scan answer through without touching the cached order", async () => {
    const api = installFakeApi();
    api.post("/api/factory/customer-orders/:id/bales", respond(204));
    queryClient.setQueryData(["/api/factory/customer-orders", 55], { id: 55, bales: [] });

    const response = await factoryApiRequest("POST", "/api/factory/customer-orders/55/bales", { barcode: "B-1" });

    expect(response.status).toBe(204);
    expect(queryClient.getQueryData(["/api/factory/customer-orders", 55])).toEqual({ id: 55, bales: [] });
  });
});

describe("Factory endpoint guard in a production build", () => {
  it("logs an ERP-only endpoint but still sends the request", async () => {
    vi.stubEnv("DEV", false);
    const api = installFakeApi();
    api.get("/api/retail/products", [{ id: 1 }]);
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const response = await factoryApiRequest("GET", "/api/retail/products");

    await expect(response.json()).resolves.toEqual([{ id: 1 }]);
    expect(error.mock.calls.flat().join(" ")).toContain("BLOCKED");
    error.mockRestore();
  });
});
