import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { appWithRoutes, routeChains } from "./helpers/routeCapture";

interface ReadBuilder {
  from: Mock<() => ReadBuilder>;
  where: Mock<() => ReadBuilder>;
  orderBy: Mock<() => ReadBuilder>;
  for: Mock<() => Promise<unknown[]>>;
  then: (resolve: (value: unknown[]) => unknown, reject: (reason: unknown) => unknown) => Promise<unknown>;
}
interface WriteBuilder {
  values: Mock<() => Promise<unknown[]>>;
  set: Mock<() => WriteBuilder>;
  where: Mock<() => Promise<unknown[]> & { returning: () => Promise<unknown[]> }>;
}
interface DbDouble {
  execute: Mock<() => Promise<{ rows: unknown[] }>>;
  select: Mock<() => ReadBuilder>;
  insert: Mock<() => WriteBuilder>;
  delete: Mock<() => WriteBuilder>;
  update: Mock<() => WriteBuilder>;
  transaction: Mock<(fn: (tx: DbDouble) => Promise<unknown>) => Promise<unknown>>;
}
/** The slices of a request and response the mocked role guard touches. */
interface GuardRequest {
  user?: { role?: string };
}
interface GuardResponse {
  status(code: number): { json(body: unknown): unknown };
}

const h = vi.hoisted(() => {
  const selectResults: unknown[][] = [];
  const executeResults: { rows: unknown[] }[] = [];
  const makeRead = (result: unknown[]) => {
    const builder: ReadBuilder = {
      from: vi.fn(() => builder),
      where: vi.fn(() => builder),
      orderBy: vi.fn(() => builder),
      for: vi.fn(() => Promise.resolve(result)),
      then: (resolve: (value: unknown[]) => unknown, reject: (reason: unknown) => unknown) =>
        Promise.resolve(result).then(resolve, reject),
    };
    return builder;
  };
  const makeWrite = () => {
    const builder: WriteBuilder = {
      values: vi.fn(async () => []),
      set: vi.fn(() => builder),
      where: vi.fn(() => Object.assign(Promise.resolve([]), { returning: async () => [] })),
    };
    return builder;
  };
  const db: DbDouble = {
    execute: vi.fn(async () => executeResults.shift() ?? { rows: [] }),
    select: vi.fn(() => makeRead(selectResults.shift() ?? [])),
    insert: vi.fn(() => makeWrite()),
    delete: vi.fn(() => makeWrite()),
    update: vi.fn(() => makeWrite()),
    transaction: vi.fn(async (fn: (tx: DbDouble) => Promise<unknown>) => fn(db)),
  };
  return {
    db,
    selectResults,
    executeResults,
    order: {
      id: 91,
      companyId: 10,
      customerId: 8,
      invoiceNumber: "INV-000091",
      status: "FINALIZED",
      previousStatus: "LOADING",
      loadingStartedAt: new Date(),
      deletedAt: null,
      dispatchBatchId: null,
      proformaIdUsed: null,
      grandTotal: "100.00",
      totalQtyBales: 2,
      containerNumber: "CONT-01",
    },
    lockOrder: vi.fn(),
    physicalDispatch: vi.fn(),
    postedTrip: vi.fn(),
    recalc: vi.fn(),
    syncTotals: vi.fn(),
    priorityUndo: vi.fn(),
    freeze: vi.fn(),
    audit: vi.fn(),
  };
});

vi.mock("../server/auth", () => ({
  requireAuth: (_req: unknown, _res: unknown, next: () => void) => next(),
  requireRole:
    (...allowed: string[]) =>
    (req: GuardRequest, res: GuardResponse, next: () => void) =>
      req.user?.role !== undefined && allowed.includes(req.user.role)
        ? next()
        : res.status(403).json({ message: "Forbidden" }),
}));
vi.mock("../server/db", () => ({ db: h.db }));
vi.mock("../server/lib/logger", () => ({ logger: { error: vi.fn() } }));
// Keep the real exports (factory invoice posting extends HttpError) and pin only the message helper.
vi.mock("../server/lib/httpHandlers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../server/lib/httpHandlers")>()),
  getErrorMessage: (e: unknown) => (e instanceof Error ? e.message : String(e)),
}));
vi.mock("../server/services/factory/helpers/factoryRecordHelpers", () => ({ recalculateOrderTotals: h.recalc }));
vi.mock("../server/services/factory/customer-orders/shared/orderChargeLedger", () => ({
  lockCustomerOrderTx: h.lockOrder,
  syncOrderTotalsTx: h.syncTotals,
}));
vi.mock("../server/services/factory/dispatchTripFinancialGuards", () => ({
  hasAnyPhysicalDispatchTx: h.physicalDispatch,
  hasLiveFinancialTripTx: h.postedTrip,
}));
vi.mock("../server/services/factory/customer-orders/priority-auto-allocation/priorityAutoAllocation", () => ({
  reversePriorityAllocationForDeletedBaleTx: h.priorityUndo,
}));
vi.mock("../server/services/factory/customer-orders/priority-scan-queue/priorityScanQueue", () => ({
  PRIORITY_SCAN_LOCK_NAMESPACE: 7712345,
}));
vi.mock("../server/services/invoice-document/factoryInvoiceDocumentService", () => ({
  freezeCanonicalInvoiceDocument: h.freeze,
}));
vi.mock("../server/services/audit/auditService", () => ({ writeAuditEvent: h.audit }));

import { registerFinalizedLoadingReturnRoutes } from "../server/routes/factory/customer-orders/bale-scanning/finalized-returns";

const routes = routeChains(appWithRoutes(registerFinalizedLoadingReturnRoutes));

interface ApplyResponse {
  statusCode: number;
  body?: unknown;
  status(code: number): ApplyResponse;
  json(body: unknown): ApplyResponse;
}

async function apply(
  options: {
    role?: string;
    baleIds?: number[];
    reason?: string;
    confirmReturn?: boolean;
    expectedTotal?: string;
  } = {}
) {
  const req = {
    params: {},
    query: {},
    headers: { "accept-language": "en" },
    user: { role: options.role || "Admin" } as Request["user"],
    session: { factoryCompanyId: 10, userId: "17", username: "tester" } as Request["session"],
    body: {
      orderId: 91,
      baleIds: options.baleIds ?? [5],
      reason: options.reason ?? "Returned by customer",
      confirmReturn: options.confirmReturn ?? true,
      expectedTotal: options.expectedTotal ?? "100.00",
    },
  } as Request;
  const res: ApplyResponse = {
    statusCode: 200,
    body: null,
    status(status: number) {
      res.statusCode = status;
      return res;
    },
    json(body: unknown) {
      res.body = body;
      return res;
    },
  };
  for (const handler of routes.get("POST /api/factory/finalized-sale-returns/apply") ?? []) {
    let advanced = false;
    await handler(req, res as Response, () => {
      advanced = true;
    });
    if (!advanced) break;
  }
  return { status: res.statusCode, body: res.body };
}

describe("Admin-only finalized loading sale returns (not Factory POS)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.selectResults.length = 0;
    h.executeResults.length = 0;
    h.order.grandTotal = "100.00";
    h.lockOrder.mockResolvedValue({ ...h.order });
    h.physicalDispatch.mockResolvedValue(false);
    h.postedTrip.mockResolvedValue(false);
    h.recalc.mockResolvedValue(undefined);
    h.syncTotals.mockResolvedValue(undefined);
    h.priorityUndo.mockResolvedValue(undefined);
    h.freeze.mockResolvedValue({ invoiceNumber: "INV-000091" });
    h.audit.mockResolvedValue(undefined);
  });

  it("rejects users without Admin/Developer role before accessing financial data", async () => {
    expect((await apply({ role: "Manager" })).status).toBe(403);
    expect((await apply({ role: "Owner" })).status).toBe(403);
    expect(h.db.transaction).not.toHaveBeenCalled();
    expect(h.db.update).not.toHaveBeenCalled();
  });

  it("rejects duplicate bale ids, unconfirmed returns and invalid quantities", async () => {
    expect((await apply({ baleIds: [5, 5] })).status).toBe(400);
    expect((await apply({ baleIds: [] })).status).toBe(400);
    expect((await apply({ confirmReturn: false })).status).toBe(400);
    expect(h.db.transaction).not.toHaveBeenCalled();
  });

  it("blocks posted/physical dispatch orders without altering stock or accounting", async () => {
    h.physicalDispatch.mockResolvedValue(true);
    const response = await apply();
    expect(response.status).toBe(409);
    expect(h.db.delete).not.toHaveBeenCalled();
    expect(h.db.update).not.toHaveBeenCalled();
    expect(h.syncTotals).not.toHaveBeenCalled();
  });

  it("blocks if the displayed amount no longer matches the finalized invoice", async () => {
    const response = await apply({ expectedTotal: "95.00" });
    expect(response.status).toBe(409);
    expect(h.db.delete).not.toHaveBeenCalled();
    expect(h.db.update).not.toHaveBeenCalled();
  });

  it("refuses already settled customer receivables instead of overwriting a payment", async () => {
    h.selectResults.push([{ transactionType: "SALE", debitAmount: "100.00", balance: "80.00", creditAmount: "20.00" }]);
    const response = await apply();
    expect(response.status).toBe(409);
    expect(h.db.delete).not.toHaveBeenCalled();
    expect(h.db.update).not.toHaveBeenCalled();
  });

  it("returns a sold physical bale, recalculates receivable, records batch history and refreshes export", async () => {
    const saleRow = {
      id: 140,
      orderId: 91,
      baleId: 5,
      baleReference: "B-05",
      locationId: 4,
      articleCode: "WIP-01",
      baleName: "Wipers",
      weight: "50.000",
      priceUsed: "20.00",
      scannedBy: "tester",
    };
    const physical = {
      id: 5,
      companyId: 10,
      status: "SOLD",
      erpLocationId: 4,
      deletedAt: null,
      totalCost: "11.0000000",
    };
    h.selectResults.push(
      [{ transactionType: "SALE", debitAmount: "100.00", balance: "100.00", creditAmount: "0" }],
      [saleRow],
      [physical],
      [{ id: physical.id }], // the bale locked for its status move
      [{ ...h.order, grandTotal: "80.00", totalQtyBales: 1 }]
    );
    h.executeResults.push(
      { rows: [] }, // advisory lock
      { rows: [] }, // duplicate return history
      { rows: [] }, // bale linked to another order
      { rows: [] } // audit insert
    );
    const response = await apply();
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      invoiceNumber: "INV-000091",
      quantity: 1,
      originalTotal: "100.00",
      revisedTotal: "80.00",
      customerCredit: "20.00",
      snapshotUpdated: true,
    });
    expect(h.db.delete).toHaveBeenCalled();
    expect(h.db.update).toHaveBeenCalled();
    expect(h.db.insert).toHaveBeenCalledTimes(2);
    expect(h.recalc).toHaveBeenCalledOnce();
    expect(h.syncTotals).toHaveBeenCalledOnce();
    expect(h.priorityUndo).toHaveBeenCalledOnce();
    expect(h.audit).toHaveBeenCalledOnce();
    expect(h.freeze).toHaveBeenCalledWith(91, 10, true);
  });
});
