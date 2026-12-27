/**
 * The broker visual statement values containers and totals per currency
 * exactly: 1.3 kg at 0.35 is 0.455 of goods (the float product was
 * 0.45499999999999996), and payments of 0.10 and 0.20 are 0.30 paid.
 */
import { describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";

const results: unknown[][] = [];
const predicates: SQL[][] = [];
vi.mock("../server/auth", () => ({ requireAuth: () => undefined }));
vi.mock("../server/db", () => {
  const chain = (): Record<string, unknown> => {
    const value = results.shift() ?? [];
    const q: Record<string, unknown> = {};
    const queryPredicates: SQL[] = [];
    predicates.push(queryPredicates);
    for (const step of ["from", "innerJoin", "orderBy", "$dynamic"]) q[step] = () => q;
    q.where = (condition: SQL) => {
      queryPredicates.push(condition);
      return q;
    };
    q.then = (resolve: (v: unknown) => unknown, reject: (r: unknown) => unknown) =>
      Promise.resolve(value).then(resolve, reject);
    return q;
  };
  return { db: { select: () => chain() } };
});

// Wave 13 (owner decision 3): the ledger balance comes from the balance engine
// (raw SQL this harness cannot run); this test pins the operational figures.
vi.mock("../server/services/factory/suppliers/balance/factorySupplierLedger", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../server/services/factory/suppliers/balance/factorySupplierLedger")>();
  return {
    ...actual,
    loadFactorySupplierLedgerViews: async () => new Map(),
    loadFactorySupplierLedgerLines: async () => [],
  };
});

import { registerSupplierBrokerVisualStatementRoutes } from "../server/routes/factory/suppliers/broker/visual-statement";
import type { Response } from "express";
import { captureRouteHandlers } from "./helpers/fakeRouteApp";
import { defined } from "@shared/defined";

function visualStatementHandler() {
  return defined(
    captureRouteHandlers(registerSupplierBrokerVisualStatementRoutes).get(
      "GET /api/factory/suppliers/:id/broker-visual-statement"
    ),
    "broker visual statement handler"
  );
}

describe("broker visual statement", () => {
  it("values goods and per-currency totals exactly", async () => {
    predicates.length = 0;
    results.length = 0;
    results.push(
      [{ id: 3, name: "Broker" }],
      [],
      [
        {
          id: 1,
          supplierId: 3,
          containerNumber: "C-1",
          actualReceivedKg: "1.3",
          ratePerKg: "0.35",
          currencyCode: "USD",
        },
      ],
      [
        { id: 1, supplierId: 3, amount: "0.10", currencyCode: "USD", amountUsd: "0.10", date: "2026-09-01" },
        { id: 2, supplierId: 3, amount: "0.20", currencyCode: "USD", amountUsd: "0.20", date: "2026-09-02" },
      ],
      [],
      []
    );
    const handler = visualStatementHandler();
    let body: {
      containers: Array<{ goodsAmount: number }>;
      creditByCurrency: Record<string, number>;
      paidByCurrency: Record<string, number>;
    } = { containers: [], creditByCurrency: {}, paidByCurrency: {} };
    const double: Pick<Response, "status" | "json"> = {
      status: () => res,
      json: (value: unknown) => {
        body = value as typeof body;
        return res;
      },
    };
    const res = double as Response;
    await handler({ params: { id: "3" }, query: {}, session: { currentCompanyId: 7 } }, res);

    expect(body.containers[0].goodsAmount).toBe(0.455);
    expect(body.creditByCurrency).toEqual({ USD: 0.455 });
    expect(body.paidByCurrency).toEqual({ USD: 0.3 });
  });

  it.each([{}, { from: "2026-09-01" }, { to: "2026-09-30" }, { from: "2026-09-01", to: "2026-09-30" }] as Array<{
    from?: string;
    to?: string;
  }>)("retains tenant and supplier scope with date bounds %j", async (query) => {
    predicates.length = 0;
    results.length = 0;
    results.push([{ id: 3, name: "Broker" }], [{ id: 4, name: "Linked" }], [], [], [], []);
    const handler = visualStatementHandler();
    let status = 200;
    const double: Pick<Response, "status" | "json"> = {
      status: (code: number) => {
        status = code;
        return res;
      },
      json: () => res,
    };
    const res = double as Response;
    await handler({ params: { id: "3" }, query, session: { currentCompanyId: 7 } }, res);
    expect(status).toBe(200);
    expect(predicates).toHaveLength(6);
    const dialect = new PgDialect();
    const dateQueries = predicates.slice(2);
    // A second where() replaces the first in Drizzle, so each query must use one predicate.
    for (const conditions of dateQueries) {
      expect(conditions).toHaveLength(1);
      const compiled = dialect.sqlToQuery(conditions[0]);
      expect(compiled.sql).toContain('"company_id"');
      expect(compiled.params).toContain(7);
      expect(compiled.sql).toMatch(/supplier_id"/);
      if (query.from) {
        expect(compiled.sql).toContain(">=");
        expect(compiled.params).toContain(query.from);
      } else expect(compiled.sql).not.toContain(">=");
      if (query.to) {
        expect(compiled.sql).toContain("<=");
        expect(compiled.params).toContain(query.to);
      } else expect(compiled.sql).not.toContain("<=");
    }
    const [containers, , , vouchers] = dateQueries.map(([condition]) => dialect.sqlToQuery(condition));
    expect(containers.sql).toContain('"deleted_at" is null');
    expect(vouchers.sql).toContain('"deleted_at" is null');
    expect(vouchers.sql).toContain('"optional"');
    expect(vouchers.sql).toContain("FACTORY-SFX-%");
  });
});
