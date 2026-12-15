/**
 * POST /api/purchase-orders/:id/sync-parent-voucher writes the PO voucher from
 * exact totals. The PO columns are numeric(20, 2), which hold amounts a binary
 * float cannot: an items total of 12345678901234567.89 was written as
 * 12345678901234568.00 by the float path. The intercompany branch hands the
 * same exact totals to syncIntercoParentVoucher.
 */
import { describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
vi.mock("../server/services/security/parentCompanyPostingScope", () => ({
  runWithVerifiedPoParentScope: async (_id: number, run: (parent: number | null) => Promise<unknown>) =>
    run(h.parentCompanyId),
}));

const h = vi.hoisted(() => ({
  writes: [] as Array<[string, string, Record<string, unknown>]>,
  parentCompanyId: null as number | null,
  enrolled: false,
}));
vi.mock("../server/auth", () => {
  const pass = (_q: unknown, _s: unknown, next: () => void) => next();
  return { requireAuth: pass, requireNonPOS: pass };
});
vi.mock("../server/storage", () => ({
  storage: {
    getParentCompanyId: async () => h.parentCompanyId,
    getPurchaseOrderByIdForCompany: async () => ({
      id: 11,
      companyId: 7,
      poNumber: "PO-11",
      containerId: null,
      voucherId: 50,
      itemsTotal: "12345678901234567.89",
      freight: "10.00",
      surcharge: "0",
      fumigation: "0",
      documentCharges: "0",
      discount: "0",
      otherCharges: "0",
      freightPaidBy: "parent",
      freightParentAccountId: 9,
    }),
  },
}));
// Phase 22 (C): the resync is an in-place edit of a posted voucher, run through
// the correction policy (closed-period refusal, before/after audit), which the
// phase 22 (C) suite covers against a database. Here it only wraps the edit.
vi.mock("../server/services/factory/factoryVoucherCorrection", () => ({
  editPostedFactoryVoucherTx: async (_tx: unknown, _input: unknown, edit: () => Promise<unknown>) => edit(),
  sendVoucherCorrectionRefusal: () => false,
}));
vi.mock("../server/db", async () => {
  const { getTableName } = await import("drizzle-orm");
  const chain = (value: unknown) => {
    const q: Record<string, unknown> = {};
    for (const step of ["where", "limit"]) q[step] = () => q;
    q.then = (resolve: (v: unknown) => unknown, reject: (r: unknown) => unknown) =>
      Promise.resolve(value).then(resolve, reject);
    return q;
  };
  const entries = [
    { id: 1, ledgerAccountId: 10, debitAmount: "1.00", creditAmount: "0" },
    { id: 2, ledgerAccountId: 20, debitAmount: "0", creditAmount: "1.00" },
  ];
  const record = (kind: string, table: never, values: Record<string, unknown>) => {
    h.writes.push([kind, getTableName(table), values]);
    return chain([]);
  };
  const db: Record<string, unknown> = {
    select: () => ({
      from: (table: never) => {
        const name = getTableName(table);
        // The subsidiary PO's INTERCO-PARENT voucher in the parent company.
        if (name === "vouchers") return chain(h.parentCompanyId ? [{ id: 90, totalAmount: "1.00" }] : []);
        if (name === "properties_purchasing_enrollments") return chain(h.enrolled ? [{ id: 7 }] : []);
        const q = chain(name === "voucher_entries" ? entries : []);
        (q as Record<string, unknown>).innerJoin = () => q;
        return q;
      },
    }),
    update: (table: never) => ({ set: (values: Record<string, unknown>) => record("update", table, values) }),
    insert: (table: never) => ({ values: (values: Record<string, unknown>) => record("insert", table, values) }),
    delete: () => chain([]),
  };
  db.transaction = async (fn: (tx: unknown) => unknown) => fn(db);
  return { db };
});

import { registerContainerFreightReadRoutes } from "../server/routes/containers/containerFreightReadRoutes";
import { appWithRoutes, routeHandler, type RequestDouble } from "./helpers/routeCapture";

/** The part of Express's response the sync route writes to. */
interface JsonResponse {
  status(code: number): JsonResponse;
  json(body: unknown): JsonResponse;
}

async function syncParentVoucher() {
  const handler = routeHandler(
    appWithRoutes(registerContainerFreightReadRoutes),
    "POST /api/purchase-orders/:id/sync-parent-voucher"
  );
  const recorded: { code?: number; body?: Record<string, unknown> } = {};
  const res: JsonResponse = {
    status: (code) => {
      recorded.code = code;
      return res;
    },
    json: (value) => {
      recorded.body = value as Record<string, unknown>;
      return res;
    },
  };
  const req: RequestDouble = { session: { currentCompanyId: 7 }, params: { id: "11" } };
  await handler(req as Request, res as Response, () => undefined);
  return recorded;
}

describe("purchase order freight sync", () => {
  it("holds same-company legacy repair after enrollment before touching vouchers", async () => {
    h.enrolled = true;
    h.parentCompanyId = 7;
    h.writes = [];
    try {
      const { code } = await syncParentVoucher();
      expect(code).toBe(409);
      expect(h.writes).toEqual([]);
    } finally {
      h.enrolled = false;
      h.parentCompanyId = null;
    }
  });
  it("writes the voucher from exact PO totals", async () => {
    const { body } = await syncParentVoucher();

    expect(body).toMatchObject({ updated: true, amount: "12345678901234577.89" });
    // Phase 22 (C): an edited line gets every amount column (usdLineAmounts, 6 dp
    // like the currency trigger stores them), still exact.
    expect(h.writes).toEqual(
      expect.arrayContaining([
        ["update", "voucher_entries", expect.objectContaining({ debitAmount: "12345678901234577.890000" })],
        ["update", "voucher_entries", expect.objectContaining({ creditAmount: "12345678901234567.890000" })],
        ["insert", "voucher_entries", expect.objectContaining({ creditAmount: "10.000000", ledgerAccountId: 9 })],
      ])
    );
  });

  it("syncs the parent company's interco voucher from exact totals", async () => {
    h.writes = [];
    h.parentCompanyId = 1;
    const { body } = await syncParentVoucher();

    expect(body).toMatchObject({ found: true, amount: "12345678901234577.89" });
    expect(h.writes).toEqual(
      expect.arrayContaining([
        ["update", "vouchers", { totalAmount: "12345678901234577.89" }],
        ["update", "voucher_entries", expect.objectContaining({ debitAmount: "12345678901234577.890000" })],
        ["update", "voucher_entries", expect.objectContaining({ creditAmount: "12345678901234567.890000" })],
      ])
    );
    h.parentCompanyId = null;
  });
});
