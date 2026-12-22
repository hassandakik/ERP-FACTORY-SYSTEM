/**
 * Accounting writes carry a stable request identity so an uncertain commit is
 * replayed by the server instead of posted twice. While the browser is offline
 * (offline mode built in), local capture seals its own identity instead, so a
 * write must not be keyed by its plaintext form, and a write whose earlier
 * live attempt never got a final answer must not be saved again until the
 * person has reconnected and checked it.
 *
 * A Factory loading scan allocates a physical bale from live stock, so a scan
 * the transport queued for later is withdrawn and reported as needing the
 * connection.
 *
 * The offline build flag comes from the environment, so the real modules are
 * re-imported with it set; the transport (`apiRequest`) is spied on its real
 * module namespace.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const JOURNAL = "/api/vouchers/journal";
const journal = (memo: string) => ({
  voucherDate: "2026-06-15",
  description: memo,
  entries: [
    { ledgerAccountId: 1, debit: "25.00", credit: "0" },
    { ledgerAccountId: 2, debit: "0", credit: "25.00" },
  ],
});

async function loadOfflineBuild() {
  vi.stubEnv("VITE_OFFLINE_MODE_ENABLED", "1");
  vi.resetModules();
  const connectivity = await import("@/lib/offline/connectivityState");
  const queryClientModule = await import("@/lib/queryClient");
  const factoryApi = await import("@/lib/factoryApi");
  const transport = vi.spyOn(queryClientModule, "apiRequest");
  return { factoryApi, transport, setKnownOffline: connectivity.setKnownOffline };
}

function sentBody(transport: { mock: { calls: unknown[][] } }, index: number): Record<string, unknown> {
  const body = transport.mock.calls[index]?.[2];
  if (!body || typeof body !== "object") throw new Error(`call ${index} sent no body`);
  return { ...body };
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("accounting writes while offline", () => {
  it("refuses to save offline a write whose live attempt has no final answer, and replays it with the same identity", async () => {
    const { factoryApi, transport, setKnownOffline } = await loadOfflineBuild();
    const request = factoryApi.getApiRequest("erp");
    const body = journal("rent June");
    setKnownOffline(false);
    transport.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await expect(request("POST", JOURNAL, body)).rejects.toThrow("Failed to fetch");
    const firstIdentity = sentBody(transport, 0).clientRequestId;
    expect(firstIdentity).toEqual(expect.any(String));

    setKnownOffline(true);
    await expect(request("POST", JOURNAL, body)).rejects.toThrow(
      "An earlier save is unconfirmed. Reconnect and verify it before trying again."
    );
    expect(transport).toHaveBeenCalledTimes(1);

    // Back online, the retry carries the original identity so the server can replay it.
    setKnownOffline(false);
    transport.mockResolvedValueOnce(new Response("{}", { status: 201 }));
    await request("POST", JOURNAL, body);
    expect(sentBody(transport, 1).clientRequestId).toBe(firstIdentity);

    // The confirmed outcome released it: offline capture may now take the same form.
    setKnownOffline(true);
    transport.mockResolvedValueOnce(new Response("{}", { status: 202 }));
    await request("POST", JOURNAL, body);
    expect(sentBody(transport, 2)).toEqual(body);
    setKnownOffline(false);
  });

  it("hands an offline write to local capture as entered, without a plaintext request identity", async () => {
    const { factoryApi, transport, setKnownOffline } = await loadOfflineBuild();
    setKnownOffline(true);
    transport.mockResolvedValue(new Response("{}", { status: 202 }));
    const body = journal("fuel");
    await factoryApi.getApiRequest("erp")("POST", JOURNAL, body);
    expect(transport).toHaveBeenCalledWith("POST", JOURNAL, body);
    expect(localStorage.getItem("erp_pending_accounting_request_ids_v2")).toBeNull();
    // Reads never take the offline write path.
    await factoryApi.getApiRequest("erp")("GET", "/api/vouchers");
    expect(transport).toHaveBeenLastCalledWith("GET", "/api/vouchers", undefined);
    setKnownOffline(false);
  });
});

describe("Factory loading scans", () => {
  it("withdraws a loading scan the transport queued and asks for the connection", async () => {
    const { factoryApi, transport } = await loadOfflineBuild();
    localStorage.setItem(
      "erp_offline_queue",
      JSON.stringify([
        { method: "POST", url: "/api/factory/customer-orders/5/bales", body: "{}" },
        { method: "POST", url: "/api/factory/stock-entry", body: "{}" },
      ])
    );
    transport.mockRejectedValueOnce(Object.assign(new Error("Saved offline"), { name: "OfflineQueued" }));
    const scan = factoryApi.getApiRequest("factory")("POST", "/api/factory/customer-orders/5/bales", {
      barcode: "B-1",
    });
    await expect(scan).rejects.toMatchObject({
      name: "OnlineRequired",
      message: "Loading scans require an internet connection. Reconnect and scan this bale again; it was not queued.",
    });
    const remaining: Array<{ url: string }> = JSON.parse(localStorage.getItem("erp_offline_queue") ?? "[]");
    expect(remaining.map((item) => item.url)).toEqual(["/api/factory/stock-entry"]);
  });

  it("passes other queued Factory writes through as queued", async () => {
    const { factoryApi, transport } = await loadOfflineBuild();
    const queued = Object.assign(new Error("Saved offline"), { name: "OfflineQueued" });
    transport.mockRejectedValueOnce(queued);
    await expect(factoryApi.factoryApiRequest("POST", "/api/factory/stock-entry", { qty: 1 })).rejects.toBe(queued);
  });
});
