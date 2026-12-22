import { describe, expect, it, vi } from "vitest";
import { makeRequest, makeResponse, storeJson } from "../../../tests/helpers/readMicrocacheFakes";
import { createReadMicrocacheMiddleware } from "./readMicrocache";

const PATHS = ["/api/factory/accounts/list", "/api/factory/agents/accounts"] as const;

function read(path: string, session: Record<string, unknown>) {
  return makeRequest({ path, originalUrl: path, session });
}

function write(middleware: ReturnType<typeof createReadMicrocacheMiddleware>, path: string, session: object) {
  const response = makeResponse(200);
  middleware(makeRequest({ method: "POST", path, originalUrl: path, session }), response, vi.fn());
  response.emit("finish");
}

describe("Factory account list read cache", () => {
  for (const path of PATHS) {
    it(`${path} is served per Factory company and evicted by voucher and Factory writes`, () => {
      const middleware = createReadMicrocacheMiddleware({ ttlMs: 30_000 });
      const session = { userId: 7, currentCompanyId: 5, factoryCompanyId: 5, currentRole: "Admin" };
      storeJson(middleware, read(path, session), makeResponse(), { accounts: [{ id: 1, balance: 100 }] });

      const hit = makeResponse();
      middleware(read(path, session), hit, vi.fn());
      expect(hit.headers["X-ERP-Read-Cache"]).toBe("HIT");

      // Another Factory company never receives this company's list.
      const otherCompany = vi.fn();
      middleware(read(path, { ...session, factoryCompanyId: 6 }), makeResponse(), otherCompany);
      expect(otherCompany).toHaveBeenCalledOnce();

      // A write for another company leaves this list warm.
      write(middleware, "/api/vouchers", { ...session, currentCompanyId: 3, factoryCompanyId: 3 });
      const stillWarm = makeResponse();
      middleware(read(path, session), stillWarm, vi.fn());
      expect(stillWarm.headers["X-ERP-Read-Cache"]).toBe("HIT");

      write(middleware, "/api/vouchers", session);
      const afterVoucher = vi.fn();
      middleware(read(path, session), makeResponse(), afterVoucher);
      expect(afterVoucher).toHaveBeenCalledOnce();

      storeJson(middleware, read(path, session), makeResponse(), { accounts: [{ id: 1, balance: 50 }] });
      write(middleware, "/api/factory/customer-orders", session);
      const afterFactoryWrite = vi.fn();
      middleware(read(path, session), makeResponse(), afterFactoryWrite);
      expect(afterFactoryWrite).toHaveBeenCalledOnce();
    });
  }
});
