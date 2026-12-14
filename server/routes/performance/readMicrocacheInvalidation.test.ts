import { describe, expect, it, vi } from "vitest";
import { makeRequest, makeResponse, storeJson } from "../../../tests/helpers/readMicrocacheFakes";
import { createReadMicrocacheMiddleware, getReadMicrocacheStats } from "./readMicrocache";

// Split from readMicrocache.test.ts to keep each file under the god-file line cap.
describe("Phase 7C read microcache invalidation", () => {
  it("clears cached reads only after a successful authenticated business request", () => {
    const middleware = createReadMicrocacheMiddleware({ ttlMs: 5_000 });
    const request = makeRequest();
    storeJson(middleware, request, makeResponse(), { ok: true });

    const writeRequest = makeRequest({
      method: "POST",
      path: "/api/vouchers",
      originalUrl: "/api/vouchers",
    });
    const writeResponse = makeResponse(200);
    const writeNext = vi.fn();
    middleware(writeRequest, writeResponse, writeNext);
    expect(writeNext).toHaveBeenCalledOnce();

    const beforeFinishNext = vi.fn();
    middleware(request, makeResponse(), beforeFinishNext);
    expect(beforeFinishNext).not.toHaveBeenCalled();

    writeResponse.emit("finish");
    const afterFinishNext = vi.fn();
    middleware(request, makeResponse(), afterFinishNext);
    expect(afterFinishNext).toHaveBeenCalledOnce();
  });

  it("invalidates cached reads when an authenticated write response closes early", () => {
    const publishInvalidation = vi.fn(async () => undefined);
    const middleware = createReadMicrocacheMiddleware({ ttlMs: 5_000, publishInvalidation });
    const request = makeRequest();
    storeJson(middleware, request, makeResponse(), { ok: true });

    const writeRequest = makeRequest({
      method: "POST",
      path: "/api/vouchers",
      originalUrl: "/api/vouchers",
    });
    const writeResponse = makeResponse(200);
    middleware(writeRequest, writeResponse, vi.fn());
    writeResponse.emit("close");

    expect(publishInvalidation).toHaveBeenCalledOnce();
    expect(publishInvalidation).toHaveBeenCalledWith({
      companyIds: [3],
      topics: ["accounting", "inventory"],
    });
    const readNext = vi.fn();
    middleware(request, makeResponse(), readNext);
    expect(readNext).toHaveBeenCalledOnce();
  });

  it("does not let unauthenticated or failed writes flush the cache", () => {
    const middleware = createReadMicrocacheMiddleware({ ttlMs: 5_000 });
    const request = makeRequest();
    storeJson(middleware, request, makeResponse(), { ok: true });

    const anonymousRequest = makeRequest({
      method: "POST",
      path: "/api/vouchers",
      originalUrl: "/api/vouchers",
      session: {},
    });
    const anonymousResponse = makeResponse(200);
    middleware(anonymousRequest, anonymousResponse, vi.fn());
    anonymousResponse.emit("finish");

    const failedRequest = makeRequest({
      method: "POST",
      path: "/api/vouchers",
      originalUrl: "/api/vouchers",
    });
    const failedResponse = makeResponse(403);
    middleware(failedRequest, failedResponse, vi.fn());
    failedResponse.emit("finish");

    const secondResponse = makeResponse();
    const secondNext = vi.fn();
    middleware(request, secondResponse, secondNext);
    expect(secondNext).not.toHaveBeenCalled();
    expect(secondResponse.headers["X-ERP-Read-Cache"]).toBe("HIT");
  });

  it("preserves business caches across drafts, presence, and realtime telemetry writes", () => {
    const middleware = createReadMicrocacheMiddleware({ ttlMs: 5_000 });
    const request = makeRequest();
    storeJson(middleware, request, makeResponse(), { ok: true });

    const draftRequest = makeRequest({
      method: "PATCH",
      path: "/api/pos/drafts/42",
      originalUrl: "/api/pos/drafts/42",
    });
    const presenceRequest = makeRequest({
      method: "PATCH",
      path: "/api/user-presence",
      originalUrl: "/api/user-presence",
    });
    const screenFeedRequest = makeRequest({
      method: "POST",
      path: "/api/screen-feed",
      originalUrl: "/api/screen-feed",
    });
    const pointerRequest = makeRequest({
      method: "POST",
      path: "/api/screen-feed/pointer",
      originalUrl: "/api/screen-feed/pointer",
    });
    const tabHeartbeatRequest = makeRequest({
      method: "POST",
      path: "/api/screen-feed/control/tab-heartbeat",
      originalUrl: "/api/screen-feed/control/tab-heartbeat",
    });
    middleware(draftRequest, makeResponse(), vi.fn());
    middleware(presenceRequest, makeResponse(), vi.fn());
    middleware(screenFeedRequest, makeResponse(), vi.fn());
    middleware(pointerRequest, makeResponse(), vi.fn());
    middleware(tabHeartbeatRequest, makeResponse(), vi.fn());

    const secondResponse = makeResponse();
    const secondNext = vi.fn();
    middleware(request, secondResponse, secondNext);
    expect(secondNext).not.toHaveBeenCalled();
    expect(secondResponse.headers["X-ERP-Read-Cache"]).toBe("HIT");
    expect(getReadMicrocacheStats().invalidations).toBe(0);
  });

  it("keeps unrelated topic caches warm after a targeted write", () => {
    const middleware = createReadMicrocacheMiddleware({ ttlMs: 5_000 });
    const accountingRequest = makeRequest({
      path: "/api/accounts/all",
      originalUrl: "/api/accounts/all",
    });
    const inventoryRequest = makeRequest({
      path: "/api/stock-items/light",
      originalUrl: "/api/stock-items/light",
    });

    storeJson(middleware, accountingRequest, makeResponse(), { accounts: 4 });
    storeJson(middleware, inventoryRequest, makeResponse(), [{ id: 1 }]);

    const writeResponse = makeResponse(200);
    middleware(
      makeRequest({ method: "POST", path: "/api/vouchers", originalUrl: "/api/vouchers" }),
      writeResponse,
      vi.fn()
    );
    writeResponse.emit("finish");

    const accountingNext = vi.fn();
    middleware(accountingRequest, makeResponse(), accountingNext);
    expect(accountingNext).toHaveBeenCalledOnce();

    const inventoryResponse = makeResponse();
    const inventoryNext = vi.fn();
    middleware(inventoryRequest, inventoryResponse, inventoryNext);
    expect(inventoryNext).not.toHaveBeenCalled();
    expect(inventoryResponse.headers["X-ERP-Read-Cache"]).toBe("HIT");

    expect(getReadMicrocacheStats()).toMatchObject({
      targetedInvalidations: 1,
      blanketInvalidations: 0,
      invalidatedEntries: 1,
    });
  });

  it.each([
    ["POST", "/api/locations"],
    ["PATCH", "/api/locations/3"],
    ["DELETE", "/api/locations/3"],
  ])("evicts the company location list after %s %s", (method, path) => {
    const middleware = createReadMicrocacheMiddleware({ ttlMs: 5_000 });
    const locationsRequest = makeRequest({
      path: "/api/locations",
      originalUrl: "/api/locations",
    });
    const otherCompanyRequest = makeRequest({
      path: "/api/locations",
      originalUrl: "/api/locations",
      session: { userId: 7, currentCompanyId: 8, currentRole: "Admin" },
    });
    storeJson(middleware, locationsRequest, makeResponse(), [{ id: 3, name: "Old name" }]);
    storeJson(middleware, otherCompanyRequest, makeResponse(), [{ id: 8, name: "Other location" }]);

    const writeResponse = makeResponse(200);
    middleware(makeRequest({ method, path, originalUrl: path }), writeResponse, vi.fn());
    writeResponse.emit("finish");

    const next = vi.fn();
    middleware(locationsRequest, makeResponse(), next);
    expect(next).toHaveBeenCalledOnce();

    const otherNext = vi.fn();
    middleware(otherCompanyRequest, makeResponse(), otherNext);
    expect(otherNext).not.toHaveBeenCalled();
  });

  it("keeps the location reference list warm after routine inventory changes", () => {
    const middleware = createReadMicrocacheMiddleware({ ttlMs: 5_000 });
    const locationsRequest = makeRequest({
      path: "/api/locations",
      originalUrl: "/api/locations",
    });
    storeJson(middleware, locationsRequest, makeResponse(), [{ id: 3, name: "Main" }]);

    const path = "/api/locations/3/inventory/adjust";
    const writeResponse = makeResponse(200);
    middleware(makeRequest({ method: "POST", path, originalUrl: path }), writeResponse, vi.fn());
    writeResponse.emit("finish");

    const next = vi.fn();
    middleware(locationsRequest, makeResponse(), next);
    expect(next).not.toHaveBeenCalled();
  });

  it("evicts inventory reads after voucher writes", () => {
    const middleware = createReadMicrocacheMiddleware({ ttlMs: 5_000 });
    const inventoryRequest = makeRequest({
      path: "/api/locations/3/inventory",
      originalUrl: "/api/locations/3/inventory",
      session: { userId: 7, currentCompanyId: 3, currentRole: "Admin" },
    });
    storeJson(middleware, inventoryRequest, makeResponse(), [{ stockItemId: 1, quantity: "8" }]);

    const writeResponse = makeResponse(200);
    middleware(
      makeRequest({
        method: "PATCH",
        path: "/api/vouchers/44",
        originalUrl: "/api/vouchers/44",
        session: { userId: 7, currentCompanyId: 3, currentRole: "Admin" },
      }),
      writeResponse,
      vi.fn()
    );
    writeResponse.emit("finish");

    const next = vi.fn();
    middleware(inventoryRequest, makeResponse(), next);
    expect(next).toHaveBeenCalledOnce();
  });

  it("evicts accounts lists after reference writes", () => {
    const middleware = createReadMicrocacheMiddleware({ ttlMs: 5_000 });
    const accountsRequest = makeRequest({
      path: "/api/accounts/all",
      originalUrl: "/api/accounts/all",
    });
    storeJson(middleware, accountsRequest, makeResponse(), [{ id: 1, name: "Old customer" }]);

    const writeResponse = makeResponse(200);
    middleware(
      makeRequest({
        method: "PATCH",
        path: "/api/customers/1",
        originalUrl: "/api/customers/1",
      }),
      writeResponse,
      vi.fn()
    );
    writeResponse.emit("finish");

    const next = vi.fn();
    middleware(accountsRequest, makeResponse(), next);
    expect(next).toHaveBeenCalledOnce();
  });

  it("evicts sales reports after inventory or reference metadata changes", () => {
    const middleware = createReadMicrocacheMiddleware({ ttlMs: 5_000 });
    const reportRequest = makeRequest({
      path: "/api/sales-report",
      originalUrl: "/api/sales-report",
    });

    storeJson(middleware, reportRequest, makeResponse(), [{ item: "Old" }]);
    const inventoryWrite = makeResponse(200);
    middleware(
      makeRequest({
        method: "PATCH",
        path: "/api/locations/3",
        originalUrl: "/api/locations/3",
      }),
      inventoryWrite,
      vi.fn()
    );
    inventoryWrite.emit("finish");

    const afterInventory = vi.fn();
    middleware(reportRequest, makeResponse(), afterInventory);
    expect(afterInventory).toHaveBeenCalledOnce();

    storeJson(middleware, reportRequest, makeResponse(), [{ item: "Current" }]);
    const referenceWrite = makeResponse(200);
    middleware(
      makeRequest({
        method: "PATCH",
        path: "/api/stock-items/7",
        originalUrl: "/api/stock-items/7",
      }),
      referenceWrite,
      vi.fn()
    );
    referenceWrite.emit("finish");

    const afterReference = vi.fn();
    middleware(reportRequest, makeResponse(), afterReference);
    expect(afterReference).toHaveBeenCalledOnce();
  });

  it("invalidates consolidated sales reports when any represented company writes", () => {
    const middleware = createReadMicrocacheMiddleware({ ttlMs: 5_000 });
    const consolidatedRequest = makeRequest({
      path: "/api/dashboard/sales-report-all",
      originalUrl: "/api/dashboard/sales-report-all",
      session: { userId: 7, currentCompanyId: 3, currentRole: "Admin" },
    });
    storeJson(middleware, consolidatedRequest, makeResponse(), [{ companyId: 3 }, { companyId: 4 }]);

    const company4Write = makeResponse(200);
    middleware(
      makeRequest({
        method: "POST",
        path: "/api/vouchers",
        originalUrl: "/api/vouchers",
        session: { userId: 7, currentCompanyId: 4, currentRole: "Admin" },
      }),
      company4Write,
      vi.fn()
    );
    company4Write.emit("finish");

    const next = vi.fn();
    middleware(consolidatedRequest, makeResponse(), next);
    expect(next).toHaveBeenCalledOnce();
  });

  it("keeps stable reference reads warm across unrelated accounting and Factory workflow writes", () => {
    const middleware = createReadMicrocacheMiddleware({ ttlMs: 5_000 });
    const stockItemsRequest = makeRequest({
      path: "/api/stock-items/light",
      originalUrl: "/api/stock-items/light",
    });
    const ledgerAccountsRequest = makeRequest({
      path: "/api/ledger-accounts",
      originalUrl: "/api/ledger-accounts",
    });
    const factoryCategoriesRequest = makeRequest({
      path: "/api/factory/categories",
      originalUrl: "/api/factory/categories",
      session: {
        userId: 7,
        currentCompanyId: 3,
        factoryCompanyId: 3,
        currentRole: "Admin",
      },
    });

    storeJson(middleware, stockItemsRequest, makeResponse(), [{ id: 1 }]);
    storeJson(middleware, ledgerAccountsRequest, makeResponse(), [{ id: 10 }]);
    storeJson(middleware, factoryCategoriesRequest, makeResponse(), [{ id: 20 }]);

    const voucherResponse = makeResponse(200);
    middleware(
      makeRequest({ method: "POST", path: "/api/vouchers", originalUrl: "/api/vouchers" }),
      voucherResponse,
      vi.fn()
    );
    voucherResponse.emit("finish");

    const orderResponse = makeResponse(200);
    middleware(
      makeRequest({
        method: "PATCH",
        path: "/api/factory/customer-orders/44",
        originalUrl: "/api/factory/customer-orders/44",
        session: {
          userId: 7,
          currentCompanyId: 3,
          factoryCompanyId: 3,
          currentRole: "Admin",
        },
      }),
      orderResponse,
      vi.fn()
    );
    orderResponse.emit("finish");

    for (const request of [stockItemsRequest, ledgerAccountsRequest, factoryCategoriesRequest]) {
      const response = makeResponse();
      const next = vi.fn();
      middleware(request, response, next);
      expect(next).not.toHaveBeenCalled();
      expect(response.headers["X-ERP-Read-Cache"]).toBe("HIT");
    }
  });

  it("evicts Factory reference reads when the reference family changes", () => {
    const middleware = createReadMicrocacheMiddleware({ ttlMs: 5_000 });
    const request = makeRequest({
      path: "/api/factory/categories",
      originalUrl: "/api/factory/categories",
      session: {
        userId: 7,
        currentCompanyId: 3,
        factoryCompanyId: 3,
        currentRole: "Admin",
      },
    });
    storeJson(middleware, request, makeResponse(), [{ id: 20 }]);

    const writeResponse = makeResponse(200);
    middleware(
      makeRequest({
        method: "PATCH",
        path: "/api/factory/categories/20",
        originalUrl: "/api/factory/categories/20",
        session: {
          userId: 7,
          currentCompanyId: 3,
          factoryCompanyId: 3,
          currentRole: "Admin",
        },
      }),
      writeResponse,
      vi.fn()
    );
    writeResponse.emit("finish");

    const next = vi.fn();
    middleware(request, makeResponse(), next);
    expect(next).toHaveBeenCalledOnce();
  });

  it("evicts customer balance lists after a proforma transfer or a voucher, without evicting unrelated references", () => {
    const middleware = createReadMicrocacheMiddleware({ ttlMs: 300_000 });
    const session = { userId: 7, currentCompanyId: 3, factoryCompanyId: 3, currentRole: "Admin" };
    const customerList = makeRequest({
      path: "/api/factory/customers",
      originalUrl: "/api/factory/customers",
      session,
    });
    const stockItems = makeRequest({
      path: "/api/stock-items/light",
      originalUrl: "/api/stock-items/light",
      session,
    });

    storeJson(middleware, customerList, makeResponse(), [{ id: 1, balance: 100 }]);
    storeJson(middleware, stockItems, makeResponse(), [{ id: 2 }]);

    const transfer = makeResponse(200);
    middleware(
      makeRequest({
        method: "PATCH",
        path: "/api/factory/customer-proformas/44/transfer",
        originalUrl: "/api/factory/customer-proformas/44/transfer",
        body: { targetCustomerId: 2 },
        session,
      }),
      transfer,
      vi.fn()
    );
    transfer.emit("finish");

    const afterTransfer = vi.fn();
    middleware(customerList, makeResponse(), afterTransfer);
    expect(afterTransfer).toHaveBeenCalledOnce();
    const unchangedStock = makeResponse();
    middleware(stockItems, unchangedStock, vi.fn());
    expect(unchangedStock.headers["X-ERP-Read-Cache"]).toBe("HIT");

    storeJson(middleware, customerList, makeResponse(), [{ id: 1, balance: 50 }]);
    const voucher = makeResponse(200);
    middleware(
      makeRequest({
        method: "POST",
        path: "/api/vouchers",
        originalUrl: "/api/vouchers",
        session,
      }),
      voucher,
      vi.fn()
    );
    voucher.emit("finish");

    const afterVoucher = vi.fn();
    middleware(customerList, makeResponse(), afterVoucher);
    expect(afterVoucher).toHaveBeenCalledOnce();
  });

  it("keeps other companies warm when one company writes", () => {
    const middleware = createReadMicrocacheMiddleware({ ttlMs: 5_000 });
    const company3 = makeRequest({
      path: "/api/accounts/all",
      originalUrl: "/api/accounts/all",
      session: { userId: 7, currentCompanyId: 3, currentRole: "Admin" },
    });
    const company4 = makeRequest({
      path: "/api/accounts/all",
      originalUrl: "/api/accounts/all",
      session: { userId: 7, currentCompanyId: 4, currentRole: "Admin" },
    });

    storeJson(middleware, company3, makeResponse(), { company: 3 });
    storeJson(middleware, company4, makeResponse(), { company: 4 });

    const writeResponse = makeResponse(200);
    middleware(
      makeRequest({
        method: "POST",
        path: "/api/vouchers",
        originalUrl: "/api/vouchers",
        session: { userId: 7, currentCompanyId: 3, currentRole: "Admin" },
      }),
      writeResponse,
      vi.fn()
    );
    writeResponse.emit("finish");

    const company3Next = vi.fn();
    middleware(company3, makeResponse(), company3Next);
    expect(company3Next).toHaveBeenCalledOnce();

    const company4Response = makeResponse();
    const company4Next = vi.fn();
    middleware(company4, company4Response, company4Next);
    expect(company4Next).not.toHaveBeenCalled();
    expect(company4Response.headers["X-ERP-Read-Cache"]).toBe("HIT");
  });

  it("keeps explicitly different inventory locations warm", () => {
    const middleware = createReadMicrocacheMiddleware({ ttlMs: 5_000 });
    const location3 = makeRequest({
      path: "/api/locations/3/inventory/light",
      originalUrl: "/api/locations/3/inventory/light",
    });
    const location4 = makeRequest({
      path: "/api/locations/4/inventory/light",
      originalUrl: "/api/locations/4/inventory/light",
    });

    storeJson(middleware, location3, makeResponse(), [{ stockItemId: 1, quantity: "2" }]);
    storeJson(middleware, location4, makeResponse(), [{ stockItemId: 1, quantity: "5" }]);

    const writeResponse = makeResponse(200);
    middleware(
      makeRequest({
        method: "POST",
        path: "/api/locations/3/inventory/adjust",
        originalUrl: "/api/locations/3/inventory/adjust",
      }),
      writeResponse,
      vi.fn()
    );
    writeResponse.emit("finish");

    const location3Next = vi.fn();
    middleware(location3, makeResponse(), location3Next);
    expect(location3Next).toHaveBeenCalledOnce();

    const location4Response = makeResponse();
    const location4Next = vi.fn();
    middleware(location4, location4Response, location4Next);
    expect(location4Next).not.toHaveBeenCalled();
    expect(location4Response.headers["X-ERP-Read-Cache"]).toBe("HIT");
  });

  it("keeps unknown write families on the safe blanket fallback", () => {
    const middleware = createReadMicrocacheMiddleware({ ttlMs: 5_000 });
    const company3 = makeRequest({
      path: "/api/accounts/all",
      originalUrl: "/api/accounts/all",
      session: { userId: 7, currentCompanyId: 3, currentRole: "Admin" },
    });
    const company4 = makeRequest({
      path: "/api/accounts/all",
      originalUrl: "/api/accounts/all",
      session: { userId: 7, currentCompanyId: 4, currentRole: "Admin" },
    });

    storeJson(middleware, company3, makeResponse(), { company: 3 });
    storeJson(middleware, company4, makeResponse(), { company: 4 });

    const writeResponse = makeResponse(200);
    middleware(
      makeRequest({
        method: "POST",
        path: "/api/admin/unclassified-write",
        originalUrl: "/api/admin/unclassified-write",
        session: { userId: 7, currentCompanyId: 3, currentRole: "Admin" },
      }),
      writeResponse,
      vi.fn()
    );
    writeResponse.emit("finish");

    const company3Next = vi.fn();
    const company4Next = vi.fn();
    middleware(company3, makeResponse(), company3Next);
    middleware(company4, makeResponse(), company4Next);

    expect(company3Next).toHaveBeenCalledOnce();
    expect(company4Next).toHaveBeenCalledOnce();
    expect(getReadMicrocacheStats()).toMatchObject({
      targetedInvalidations: 0,
      blanketInvalidations: 1,
      invalidatedEntries: 2,
    });
  });
});
