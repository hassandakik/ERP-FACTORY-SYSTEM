/**
 * client/src/lib/api: the typed request pipeline. Reads go through the default
 * query function's GET, writes through apiRequest, and both reject with the
 * shared error shape. These tests run the real modules against the fake fetch.
 */
import { API } from "@/lib/api/endpoints";
import { apiGet, apiGetEndpoint, apiSend, apiUrl, isApiError } from "@/lib/api/request";
import { getQueryFn, queryClient, resetCsrfToken } from "@/lib/queryClient";
import { installFakeApi, respond } from "./fakeApi";

beforeEach(() => {
  queryClient.clear();
  resetCsrfToken();
});

function initOf(api: ReturnType<typeof installFakeApi>, method: string, path: string): RequestInit {
  const index = api.calls.findIndex((call) => call.method === method && call.path === path);
  expect(index).toBeGreaterThanOrEqual(0);
  return (api.fetch.mock.calls[index][1] ?? {}) as RequestInit;
}

describe("apiUrl", () => {
  it("appends set query values and leaves out empty ones", () => {
    expect(apiUrl("/api/suppliers", { search: "acme", limit: 50, archived: false, page: null, q: "" })).toBe(
      "/api/suppliers?search=acme&limit=50&archived=false"
    );
    expect(apiUrl(API.ledgerAccounts.picker.path, { companyId: 3 })).toBe(
      "/api/ledger-accounts?profile=picker&companyId=3"
    );
    expect(apiUrl("/api/locations", {})).toBe("/api/locations");
  });
});

describe("reads", () => {
  it("GETs with the session cookie and app date, and returns the parsed body", async () => {
    const api = installFakeApi();
    api.get("/api/locations", [{ id: 4, name: "Main Store" }]);

    const locations = await apiGetEndpoint(API.locations.list, { query: { companyId: 2 } });

    expect(locations).toEqual([{ id: 4, name: "Main Store" }]);
    expect(api.callsTo("GET", "/api/locations")[0].query.get("companyId")).toBe("2");
    const init = initOf(api, "GET", "/api/locations");
    expect(init.credentials).toBe("include");
    expect(new Headers(init.headers).get("X-Client-Date")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("reads exactly what the default query function reads for the same key", async () => {
    const api = installFakeApi();
    api.get("/api/auth/me", { id: 7, username: "amina" });
    const viaQueryFn = await getQueryFn({ on401: "throw" })({
      queryKey: [API.auth.me.path],
      signal: new AbortController().signal,
      meta: undefined,
      client: queryClient,
    } as never);
    expect(await apiGet(API.auth.me.path)).toEqual(viaQueryFn);
  });

  it("rejects a failed read with the server message, status and code", async () => {
    const api = installFakeApi();
    api.get("/api/stock-items/light", respond(409, { message: "Company changed", code: "COMPANY_SCOPE" }));

    const error = await apiGetEndpoint(API.stockItems.light).catch((caught: unknown) => caught);

    expect(isApiError(error)).toBe(true);
    expect(error).toMatchObject({ message: "Company changed", status: 409, code: "COMPANY_SCOPE" });
  });
});

describe("writes", () => {
  it("sends JSON with the CSRF token and the session cookie, and parses the answer", async () => {
    const api = installFakeApi();
    api.post("/api/suppliers", ({ body }) => respond(201, { id: 12, ...(body as object) }));

    const created = await apiSend<{ id: number; name: string }>("POST", API.suppliers.list.path, { name: "Acme" });

    expect(created).toEqual({ id: 12, name: "Acme" });
    const [request] = api.callsTo("POST", "/api/suppliers");
    expect(request.body).toEqual({ name: "Acme" });
    expect(request.headers.get("X-CSRF-Token")).toBe("test-csrf-token");
    expect(request.headers.get("Content-Type")).toBe("application/json");
    expect(initOf(api, "POST", "/api/suppliers").credentials).toBe("include");
  });

  it("refreshes a stale CSRF token once and resends", async () => {
    const api = installFakeApi();
    let tokens = 0;
    api.get("/api/csrf-token", () => ({ csrfToken: `token-${++tokens}` }));
    api.delete("/api/suppliers/12", ({ headers }) =>
      headers.get("X-CSRF-Token") === "token-1"
        ? respond(403, { code: "CSRF_TOKEN_MISMATCH", message: "stale" })
        : respond(204)
    );

    await expect(apiSend("DELETE", "/api/suppliers/12")).resolves.toBeUndefined();
    expect(api.callsTo("DELETE", "/api/suppliers/12").map((call) => call.headers.get("X-CSRF-Token"))).toEqual([
      "token-1",
      "token-2",
    ]);
  });

  it("rejects a refused write with the structured fields the server sent", async () => {
    const api = installFakeApi();
    api.post("/api/vouchers", respond(422, { message: "Confirm the balance", requiresConfirmation: true }));

    const error = await apiSend("POST", API.vouchers.root.path, { amount: "10.00" }).catch((caught: unknown) => caught);

    expect(isApiError(error)).toBe(true);
    expect(error).toMatchObject({ status: 422, message: "Confirm the balance", requiresConfirmation: true });
  });
});
