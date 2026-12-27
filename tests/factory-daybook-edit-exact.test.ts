/**
 * Daybook edit routes compute exactly:
 * - voiding a RECEIPT-REPAY voucher restores 10.004 + 1.001 = 11.005 to the
 *   advance as 11.01, the cent Postgres keeps (the float path wrote 11.00);
 * - a cost edit whose FX rate does not parse answers 400 instead of writing
 *   NaN as the entry's USD amount.
 */
import type { Table } from "drizzle-orm";
import { defined } from "@shared/defined";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Fixture rows per table name, and what recalculateContainerCosts answers. */
interface DaybookFixture {
  tables: Record<string, Array<Record<string, unknown>>>;
  recalc?: unknown;
}
/** A thenable drizzle query chain stub. */
interface QueryChain {
  where(): QueryChain;
  orderBy(): QueryChain;
  limit(): QueryChain;
  returning(): QueryChain;
  then(ok: (value: unknown) => unknown, bad: (reason: unknown) => unknown): Promise<unknown>;
}
interface DbStub {
  select: () => { from: (t: Table) => QueryChain };
  insert: (t: Table) => { values: (v: Record<string, unknown>) => QueryChain };
  update: (t: Table) => { set: (v: Record<string, unknown>) => QueryChain };
  delete: (t: Table) => { where: () => QueryChain };
  execute?: () => Promise<{ rows: unknown[] }>;
  transaction?: (fn: (tx: DbStub) => unknown) => Promise<unknown>;
}

const h = vi.hoisted(() => ({ d: null as DaybookFixture | null, writes: [] as unknown[] }));
vi.mock("../server/auth", () => ({ requireAuth: () => undefined }));
vi.mock("../server/services/factory/helpers/factoryRecordHelpers", () => ({
  writeDaybookEntry: async (_d: unknown, e: unknown) => void h.writes.push(["daybook", e]),
  recalculateContainerCosts: async () => defined(h.d, "h.d").recalc,
}));
// Phase 19 (A): the void retires the voucher through the retirement service
// (lines kept, audited); its own suite covers it against the database.
vi.mock("../server/services/accounting/voucher-retirement/voucherRetirement", () => ({
  retireVouchersTx: async (_tx: unknown, options: { voucherIds: number[] }) => {
    h.writes.push(["retire", options.voucherIds]);
    return [];
  },
  sessionRetirementActor: () => ({ userId: 1, username: "1" }),
}));
// #2401: an FX agent EUR payment voucher is cancelled with its wallet payout;
// the repayment voucher here is not one, so the ordinary void runs.
vi.mock("../server/services/factory/fxAgentSettlementCancellation", () => ({
  cancelFxAgentSettlementVoucherTx: async () => false,
}));
vi.mock("../server/db", async () => {
  const { getTableName } = await import("drizzle-orm");
  const chain = (value: () => unknown) => {
    const q: Partial<QueryChain> = {};
    for (const step of ["where", "orderBy", "limit"] as const) q[step] = () => q as QueryChain;
    q.returning = () => q as QueryChain;
    q.then = (ok: (value: unknown) => unknown, bad: (reason: unknown) => unknown) =>
      Promise.resolve().then(value).then(ok, bad);
    return q as QueryChain;
  };
  const strip = (v: Record<string, unknown>) => {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) if (!(x instanceof Date)) o[k] = x;
    return o;
  };
  const db: DbStub = {
    select: () => ({ from: (t: Table) => chain(() => defined(h.d, "h.d").tables[getTableName(t)] ?? []) }),
    insert: (t: Table) => ({
      values: (v: Record<string, unknown>) => {
        h.writes.push(["insert", getTableName(t), strip(v)]);
        return chain(() => [{ id: 99, ...v }]);
      },
    }),
    update: (t: Table) => ({
      set: (v: Record<string, unknown>) => {
        h.writes.push(["update", getTableName(t), strip(v)]);
        return chain(() => [{ id: 1, ...v }]);
      },
    }),
    delete: (t: Table) => ({
      // A delete returns the fixture rows of its table (the void deletes the
      // repayment and restores its advance from the returned row).
      where: () => {
        h.writes.push(["delete", getTableName(t)]);
        return chain(() => defined(h.d, "h.d").tables[getTableName(t)] ?? []);
      },
    }),
  };
  // Raw reads (the FX wallet voucher lock probes its tables first): no FX
  // wallet tables in this fixture, so the void is not wallet-locked.
  db.execute = async () => ({ rows: [] });
  db.transaction = async (fn: (tx: DbStub) => unknown) => fn(db);
  return { db };
});

import type { Response } from "express";
import { registerFactoryDaybookEditRoutes } from "../server/routes/factory/docs-users/daybookEditRoutes";
import { captureRouteHandlers, type RouteTestHandler } from "./helpers/fakeRouteApp";

const handlers = new Map<string, RouteTestHandler>();
// The terminal handler; guards and validateRequest come before it.
for (const [key, handler] of captureRouteHandlers(registerFactoryDaybookEditRoutes)) {
  handlers.set(key.replace(" ", ""), handler);
}
const session = { currentCompanyId: 7, userId: 1, currentRole: "admin" };
interface CollectingResponse extends Pick<Response, "statusCode" | "status" | "json"> {
  body?: unknown;
}
const response = () => {
  const res: CollectingResponse = {
    statusCode: 200,
    body: undefined,
    status(code: number) {
      res.statusCode = code;
      return res as Response;
    },
    json(value: unknown) {
      res.body = value;
      return res as Response;
    },
  };
  return res;
};

/** Bound values of a drizzle sql`` fragment, in order. */
function sqlParams(fragment: unknown): unknown[] {
  const chunks = (fragment as { queryChunks?: unknown[] })?.queryChunks ?? [];
  return chunks.flatMap((chunk) => {
    if (chunk && typeof chunk === "object" && "queryChunks" in chunk) return sqlParams(chunk);
    if (chunk && typeof chunk === "object" && "value" in chunk && !Array.isArray((chunk as { value: unknown }).value)) {
      return [(chunk as { value: unknown }).value];
    }
    return typeof chunk === "string" ? [chunk] : [];
  });
}

describe("daybook edits", () => {
  beforeEach(() => {
    h.writes = [];
  });

  it("restores an advance by the exact repayment when a repayment voucher is voided", async () => {
    h.d = {
      tables: {
        vouchers: [
          { id: 5, voucherType: "Receipt", voucherNumber: "RECEIPT-REPAY-6-1", currency: "USD", totalAmount: "1.00" },
        ],
        factory_advance_repayments: [{ id: 6, advanceId: 1, amount: "1.001" }],
        factory_worker_advances: [{ id: 1, amount: "50", remainingBalance: "10.004" }],
      },
    };
    const res = response();
    await defined(
      handlers.get("DELETE/api/factory/daybook/entry/:id/void"),
      "DELETE/api/factory/daybook/entry/:id/void handler"
    )({ params: { id: "-5" }, session, headers: {} }, res);
    expect(res.statusCode).toBe(200);
    const advanceUpdate = h.writes.find(
      (w) => Array.isArray(w) && w[0] === "update" && w[1] === "factory_worker_advances"
    ) as [string, string, Record<string, unknown>];
    // The balance is restored in SQL (remaining_balance + amount::numeric), so
    // the exact repayment amount, not a float sum, is what the update carries.
    expect(advanceUpdate[2]).toMatchObject({ fullyPaid: false });
    expect(sqlParams(advanceUpdate[2].remainingBalance)).toEqual(["1.001"]);
    expect(h.writes).toContainEqual(["delete", "factory_advance_repayments"]);
    expect(h.writes).toContainEqual(["retire", [5]]);
    expect(h.writes.some((w) => Array.isArray(w) && w[0] === "delete" && w[1] === "voucher_entries")).toBe(false);
  });

  it.each([
    ["Payment", "RENT-20261111-c65f33b24019919aa007"],
    ["Journal", "ADV-REC-20261111-c65f33b24019919aa007"],
  ])("refuses to void a rental %s independently", async (voucherType, voucherNumber) => {
    h.d = { tables: { vouchers: [{ id: 5, voucherType, voucherNumber }] } };
    const res = response();
    await defined(
      handlers.get("DELETE/api/factory/daybook/entry/:id/void"),
      "DELETE/api/factory/daybook/entry/:id/void handler"
    )({ params: { id: "-5" }, session, headers: {} }, res);
    expect(res.statusCode).toBe(409);
    expect(res.body).toMatchObject({ message: expect.stringContaining("Rentals > Payments") });
    expect(h.writes).toEqual([]);
  });

  it.each(["-5", "9"])("refuses rental Daybook date edits for row %s before writing", async (entryId) => {
    h.d = {
      tables: {
        vouchers: [{ id: 5, voucherType: "Payment", voucherNumber: "RENT-20261111-c65f33b24019919aa007" }],
        factory_daybook_entries: [{ id: 9, referenceTable: "vouchers", referenceId: 5 }],
      },
    };
    const res = response();
    await defined(handlers.get("PUT/api/factory/daybook/:entryId"), "PUT/api/factory/daybook/:entryId handler")(
      { params: { entryId }, session, headers: {}, body: { reason: "change date", txDate: "2026-11-12" } },
      res
    );
    expect(res.statusCode).toBe(409);
    expect(h.writes).toEqual([]);
  });

  it("rejects a cost edit whose FX rate does not parse", async () => {
    h.d = {
      recalc: { totalCost: 100, inclusiveCostPerKg: 1 },
      tables: {
        factory_daybook_entries: [
          { id: 7, txType: "FREIGHT", referenceId: 3, currencyCode: "XOF", fxRateToUsd: "0.0017", metaJson: "{}" },
        ],
        factory_containers: [
          { id: 3, containerNumber: "C3", currencyCode: "XOF", fxRateToUsd: "0.0017", fxRateConfirmed: true },
        ],
      },
    };
    const res = response();
    await defined(
      handlers.get("PATCH/api/factory/daybook/:entryId/cost-edit"),
      "PATCH/api/factory/daybook/:entryId/cost-edit handler"
    )(
      { params: { entryId: "7" }, session, headers: {}, body: { reason: "fix", newAmount: "10", newFxRate: "abc" } },
      res
    );
    expect(res.statusCode).toBe(400);
    expect(h.writes).toEqual([]);
  });
});
